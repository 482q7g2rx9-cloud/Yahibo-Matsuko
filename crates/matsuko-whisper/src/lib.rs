//! 文字起こし（whisper.cpp）：アプリ（CPU・macOS は Metal）と、GPU（Vulkan）用の別のプログラム（bin）とで使う。
//! Windows・Linux の Vulkan は、Vulkan のない PC でもアプリが起動できるよう、別のプログラムにしてある。

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

pub use matsuko_core::asr::{group, pcm_f32, Line, Piece};
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

/// whisper.cpp のログを止める（MATSUKO_WHISPER_LOG があるときは出す）
pub fn quiet() {
    if std::env::var_os("MATSUKO_WHISPER_LOG").is_some() {
        return;
    }
    whisper_rs::install_logging_hooks();
}

/// モデルを読む（Windows で名前に日本語を含む場所でも読めるよう、ファイルはこちらで読んで渡す）
pub fn load(model: &std::path::Path, gpu: bool) -> Result<WhisperContext, String> {
    let p = std::fs::read(model).map_err(|e| format!("モデルを読めませんでした：{e}"))?;
    let mut cp = WhisperContextParameters::default();
    cp.use_gpu(gpu);
    match WhisperContext::new_from_buffer_with_params(&p, cp) {
        Ok(c) => Ok(c),
        /* GPU で読めなければ CPU で */
        Err(_) if gpu => {
            let mut cp = WhisperContextParameters::default();
            cp.use_gpu(false);
            WhisperContext::new_from_buffer_with_params(&p, cp)
                .map_err(|e| format!("モデルを読めませんでした：{e}"))
        }
        Err(e) => Err(format!("モデルを読めませんでした：{e}")),
    }
}

/// 16kHz・モノラルの音を文字にする：時刻つきの断片（a 秒ずらす）と、言語
pub fn transcribe(
    model: &std::path::Path,
    gpu: bool,
    pcm: &[f32],
    lang: &str,
    a: f64,
    progress: impl FnMut(i32) + 'static,
    cancel: Arc<AtomicBool>,
) -> Result<(Vec<Piece>, String), String> {
    let ctx = load(model, gpu)?;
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
    /* 中止：whisper-rs の set_abort_callback_safe は、渡した関数を正しく呼ばない（0.16.0）ので、自前で渡す。
    cancel（Arc）は、この関数の終わりまで生きている */
    unsafe extern "C" fn abort(data: *mut std::ffi::c_void) -> bool {
        (*(data as *const AtomicBool)).load(Ordering::Relaxed)
    }
    unsafe {
        p.set_abort_callback(Some(abort));
        p.set_abort_callback_user_data(Arc::as_ptr(&cancel) as *mut std::ffi::c_void);
    }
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

/// まとめた行を JSON にする：[[秒, 秒, 文字], ...]
pub fn lines_json(lines: &[Line]) -> serde_json::Value {
    serde_json::Value::Array(
        lines
            .iter()
            .map(|l| {
                serde_json::json!([
                    (l.t0 * 1000.0).round() / 1000.0,
                    (l.t1 * 1000.0).round() / 1000.0,
                    l.text
                ])
            })
            .collect(),
    )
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
        quiet();
        let m = std::path::PathBuf::from(m);
        let pcm = pcm_f32(&std::fs::read(w).unwrap());
        let (pieces, lang) = transcribe(
            &m,
            false,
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
        let r = transcribe(
            &m,
            false,
            &pcm,
            "en",
            0.0,
            |_| {},
            Arc::new(AtomicBool::new(true)),
        );
        assert!(r.is_err());
    }
}
