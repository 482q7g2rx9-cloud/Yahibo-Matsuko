//! 文字起こし（段階 5・デスクトップ版のみ）：素材のその部分の音を FFmpeg で 16kHz・モノラルにして、
//! whisper.cpp（whisper-rs）で文字にする。Whisper のトークンを、テロップに向く長さにまとめる（matsuko-core の asr）。
//! 進み具合と結果は "asr-job" で知らせる（data：{lines: [[素材の秒, 秒, 文字], ...], lang}）。

use std::collections::HashMap;
use std::io::Read;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use matsuko_core::asr::{group, pcm_f32, Piece};
use serde::Deserialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

use crate::state::state;
use crate::tools;

/// 一度に文字にする長さの上限（秒）
const MAX_SECONDS: f64 = 4.0 * 3600.0;
const MODELS: &[&str] = &["w_tiny", "w_base", "w_small", "w_medium", "w_turbo"];

static RUNNING: OnceLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = OnceLock::new();
fn running() -> &'static Mutex<HashMap<String, Arc<AtomicBool>>> {
    RUNNING.get_or_init(|| Mutex::new(HashMap::new()))
}

#[derive(Debug, Deserialize)]
pub struct AsrReq {
    id: String,
    path: String,
    /// 文字にする範囲（素材の秒）
    from: f64,
    to: f64,
    /// モデル（w_tiny など）
    model: String,
    /// auto・ja・en など
    lang: String,
}

fn emit(app: &AppHandle, id: &str, st: &str, p: f64, data: Value) {
    let _ = app.emit(
        "asr-job",
        json!({"id": id, "state": st, "p": p, "data": data}),
    );
}

/// 始める。すぐに戻り、結果は "asr-job" で届く
#[tauri::command]
pub fn asr_start(app: AppHandle, req: AsrReq) -> Result<(), String> {
    let path = std::path::PathBuf::from(&req.path);
    if !path.is_file() {
        return Err("素材のファイルが見つかりません".into());
    }
    state(&app).check(&path)?;
    if !MODELS.contains(&req.model.as_str()) {
        return Err("モデルが正しくありません".into());
    }
    let model = crate::ai::model_path(&app, &req.model);
    if !model.is_file() {
        return Err("文字起こしのモデルが未インストールです".into());
    }
    if !(req.lang == "auto"
        || (req.lang.len() <= 3 && req.lang.chars().all(|c| c.is_ascii_lowercase())))
    {
        return Err("言語が正しくありません".into());
    }
    let a = req.from.max(0.0);
    let dur = (req.to - a).clamp(0.0, MAX_SECONDS);
    if dur < 0.2 {
        return Err("文字にする長さがありません".into());
    }
    let cancel = Arc::new(AtomicBool::new(false));
    running()
        .lock()
        .unwrap()
        .insert(req.id.clone(), cancel.clone());
    std::thread::spawn(move || {
        let r = run(&app, &req, &path, &model, a, dur, cancel.clone());
        running().lock().unwrap().remove(&req.id);
        match r {
            Ok(v) => emit(&app, &req.id, "done", 1.0, v),
            Err(e) => emit(&app, &req.id, "error", 0.0, json!({"message": e})),
        }
    });
    Ok(())
}

/// 音を 16kHz・モノラルの 16bit で読む
fn read_audio(
    path: &std::path::Path,
    a: f64,
    dur: f64,
    cancel: &AtomicBool,
) -> Result<Vec<u8>, String> {
    let mut c = Command::new(tools::tool_path("ffmpeg"));
    c.args(["-hide_banner", "-nostdin", "-v", "error"]);
    if a > 0.0 {
        c.args(["-ss", &format!("{a:.3}")]);
    }
    c.args(["-t", &format!("{dur:.3}"), "-i"])
        .arg(path)
        .args(["-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    let mut child = c
        .spawn()
        .map_err(|e| format!("FFmpeg を起動できませんでした：{e}"))?;
    let mut rd = child.stdout.take().ok_or("FFmpeg の出力を読めません")?;
    let mut raw = vec![];
    let mut buf = vec![0u8; 1 << 16];
    loop {
        if cancel.load(Ordering::Relaxed) {
            let _ = child.kill();
            let _ = child.wait();
            return Err("中止しました".into());
        }
        match rd.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => raw.extend_from_slice(&buf[..n]),
            Err(e) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(format!("音を読めませんでした：{e}"));
            }
        }
    }
    let _ = child.wait();
    Ok(raw)
}

/// モデルを読む（Windows で名前に日本語を含む場所でも読めるよう、ファイルはこちらで読んで渡す）
fn load(model: &std::path::Path) -> Result<WhisperContext, String> {
    let p = std::fs::read(model).map_err(|e| format!("モデルを読めませんでした：{e}"))?;
    let mut cp = WhisperContextParameters::default();
    cp.use_gpu(cfg!(target_os = "macos"));
    match WhisperContext::new_from_buffer_with_params(&p, cp) {
        Ok(c) => Ok(c),
        /* GPU で読めなければ CPU で */
        Err(_) if cfg!(target_os = "macos") => {
            let mut cp = WhisperContextParameters::default();
            cp.use_gpu(false);
            WhisperContext::new_from_buffer_with_params(&p, cp)
                .map_err(|e| format!("モデルを読めませんでした：{e}"))
        }
        Err(e) => Err(format!("モデルを読めませんでした：{e}")),
    }
}

fn run(
    app: &AppHandle,
    req: &AsrReq,
    path: &std::path::Path,
    model: &std::path::Path,
    a: f64,
    dur: f64,
    cancel: Arc<AtomicBool>,
) -> Result<Value, String> {
    whisper_rs::install_logging_hooks();
    emit(app, &req.id, "progress", 0.01, Value::Null);
    let raw = read_audio(path, a, dur, &cancel)?;
    let pcm = pcm_f32(&raw);
    drop(raw);
    if pcm.len() < 1600 {
        return Err("音がありません".into());
    }
    let (app2, id2) = (app.clone(), req.id.clone());
    let (pieces, lang) = transcribe(
        model,
        &pcm,
        &req.lang,
        a,
        move |n| {
            emit(
                &app2,
                &id2,
                "progress",
                (n as f64 / 100.0).clamp(0.02, 0.99),
                Value::Null,
            );
        },
        cancel,
    )?;
    let lines: Vec<Value> = group(&pieces)
        .into_iter()
        .map(|l| {
            json!([
                (l.t0 * 1000.0).round() / 1000.0,
                (l.t1 * 1000.0).round() / 1000.0,
                l.text
            ])
        })
        .collect();
    Ok(json!({"lines": lines, "lang": lang}))
}

/// 16kHz・モノラルの音を文字にする：時刻つきの断片（a 秒ずらす）と、言語
fn transcribe(
    model: &std::path::Path,
    pcm: &[f32],
    lang: &str,
    a: f64,
    progress: impl FnMut(i32) + 'static,
    cancel: Arc<AtomicBool>,
) -> Result<(Vec<Piece>, String), String> {
    let ctx = load(model)?;
    let mut st = ctx
        .create_state()
        .map_err(|e| format!("文字起こしを始められませんでした：{e}"))?;
    let mut p = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    let threads = std::thread::available_parallelism()
        .map(|n| n.get())
        .unwrap_or(2);
    p.set_n_threads(threads.saturating_sub(1).clamp(1, 8) as i32);
    p.set_language(Some(lang));
    p.set_translate(false);
    p.set_token_timestamps(true);
    p.set_print_special(false);
    p.set_print_progress(false);
    p.set_print_realtime(false);
    p.set_print_timestamps(false);
    if lang == "ja" {
        /* 句読点を付けやすくする */
        p.set_initial_prompt("こんにちは。今日は、いい天気ですね。");
    }
    p.set_progress_callback_safe(progress);
    let c2 = cancel.clone();
    p.set_abort_callback_safe(move || c2.load(Ordering::Relaxed));
    let r = st.full(p, pcm);
    if cancel.load(Ordering::Relaxed) {
        return Err("中止しました".into());
    }
    r.map_err(|e| format!("文字起こしに失敗しました：{e}"))?;
    let eot = ctx.token_eot();
    let mut pieces = vec![];
    for i in 0..st.full_n_segments() {
        let Some(seg) = st.get_segment(i) else {
            continue;
        };
        for k in 0..seg.n_tokens() {
            let Some(tok) = seg.get_token(k) else {
                continue;
            };
            if tok.token_id() >= eot {
                continue;
            }
            let d = tok.token_data();
            let Ok(b) = tok.to_bytes() else { continue };
            pieces.push(Piece {
                t0: a + d.t0 as f64 / 100.0,
                t1: a + d.t1 as f64 / 100.0,
                bytes: b.to_vec(),
            });
        }
    }
    let lang = whisper_rs::get_lang_str(st.full_lang_id_from_state()).unwrap_or("");
    Ok((pieces, lang.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// MATSUKO_WHISPER（ggml のモデル）と MATSUKO_TEST_PCM（16kHz・モノラルの s16le）があるときだけ
    #[test]
    fn whisper_transcribes_jfk() {
        let (Ok(m), Ok(w)) = (
            std::env::var("MATSUKO_WHISPER"),
            std::env::var("MATSUKO_TEST_PCM"),
        ) else {
            eprintln!("skip: MATSUKO_WHISPER / MATSUKO_TEST_PCM");
            return;
        };
        whisper_rs::install_logging_hooks();
        let m = std::path::PathBuf::from(m);
        let pcm = pcm_f32(&std::fs::read(w).unwrap());
        let (pieces, lang) = transcribe(
            &m,
            &pcm,
            "auto",
            10.0,
            |_| {},
            Arc::new(AtomicBool::new(false)),
        )
        .unwrap();
        assert_eq!(lang, "en");
        let lines = group(&pieces);
        let all: Vec<String> = lines.iter().map(|l| l.text.clone()).collect();
        eprintln!("{lines:?}");
        assert!(all.join(" ").contains("country"), "{all:?}");
        assert!(lines.len() >= 2);
        assert!(lines[0].t0 >= 10.0 && lines.last().unwrap().t1 <= 22.0);
        /* 中止できる */
        let r = transcribe(&m, &pcm, "en", 0.0, |_| {}, Arc::new(AtomicBool::new(true)));
        assert!(r.is_err());
    }
}

/// やめる
#[tauri::command]
pub fn asr_cancel(id: String) {
    if let Some(c) = running().lock().unwrap().get(&id) {
        c.store(true, Ordering::Relaxed);
    }
}
