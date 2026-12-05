//! 人物の切り抜き（段階 3・デスクトップ版のみ）：素材のその部分を FFmpeg で 192×192 の RGB にして読み、
//! PP-HumanSeg で人物のマスクを作る。マスクはプロジェクトの cache/mask/<名前> に、フレームごとの白黒を並べて置く
//! （matsuko-core の seg。書き出しは FFmpeg の rawvideo で、プレビューは画面が同じファイルを読む）。
//! 進み具合と結果は "seg-job" で知らせる。

use std::collections::HashMap;
use std::io::{Read, Write};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use matsuko_core::seg::{prep, to_mask, SIZE};
use serde::Deserialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter};

use crate::state::state;
use crate::tools;

/// 一度に作る長さの上限（秒）
const MAX_SECONDS: f64 = 1200.0;
/// マスクのフレームレートの上限
const MAX_FPS: f64 = 30.0;

static RUNNING: OnceLock<Mutex<HashMap<String, Arc<AtomicBool>>>> = OnceLock::new();
fn running() -> &'static Mutex<HashMap<String, Arc<AtomicBool>>> {
    RUNNING.get_or_init(|| Mutex::new(HashMap::new()))
}

#[derive(Debug, Deserialize)]
pub struct SegReq {
    id: String,
    path: String,
    /// 作る範囲（素材の秒）
    from: f64,
    to: f64,
    fps: f64,
    /// マスクのファイルの名前（cache/mask/ の中）
    name: String,
}

fn emit(app: &AppHandle, id: &str, st: &str, p: f64, data: Value) {
    let _ = app.emit(
        "seg-job",
        json!({"id": id, "state": st, "p": p, "data": data}),
    );
}

fn safe_name(s: &str) -> bool {
    !s.is_empty()
        && s.len() < 100
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.')
        && !s.starts_with('.')
}

/// 作り始める。すぐに戻り、結果は "seg-job" で届く（data：{f, w, h, fps, t0, n}）
#[tauri::command]
pub fn seg_start(app: AppHandle, req: SegReq) -> Result<(), String> {
    let path = std::path::PathBuf::from(&req.path);
    if !path.is_file() {
        return Err("素材のファイルが見つかりません".into());
    }
    let st = state(&app);
    st.check(&path)?;
    if !safe_name(&req.name) {
        return Err("マスクの名前が正しくありません".into());
    }
    let open = st.current().ok_or("プロジェクトが開かれていません")?;
    let dir = open.cache("mask");
    std::fs::create_dir_all(&dir).map_err(|e| format!("フォルダーを作れませんでした：{e}"))?;
    let fps = req.fps.clamp(1.0, MAX_FPS);
    let a = req.from.max(0.0);
    let dur = (req.to - a).clamp(0.0, MAX_SECONDS);
    if dur < 1.0 / fps {
        return Err("切り抜く長さがありません".into());
    }
    let cancel = Arc::new(AtomicBool::new(false));
    running()
        .lock()
        .unwrap()
        .insert(req.id.clone(), cancel.clone());
    std::thread::spawn(move || {
        let out = dir.join(&req.name);
        let r = run(&app, &req, &path, &out, a, dur, fps, &cancel);
        running().lock().unwrap().remove(&req.id);
        match r {
            Ok(v) => emit(&app, &req.id, "done", 1.0, v),
            Err(e) => emit(&app, &req.id, "error", 0.0, json!({"message": e})),
        }
    });
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn run(
    app: &AppHandle,
    req: &SegReq,
    path: &std::path::Path,
    out: &std::path::Path,
    a: f64,
    dur: f64,
    fps: f64,
    cancel: &AtomicBool,
) -> Result<Value, String> {
    use ort::value::Tensor;
    let mut sess = crate::ai::session(app, "hseg")?;
    let total = (dur * fps).ceil().max(1.0) as usize;
    let mut c = Command::new(tools::tool_path("ffmpeg"));
    c.args(["-hide_banner", "-nostdin", "-v", "error"]);
    // 頭からなら -ss を付けない（画像に -ss を付けると、絵が出てこない）
    if a > 0.0 {
        c.args(["-ss", &format!("{a:.3}")]);
    }
    c.args(["-t", &format!("{dur:.3}"), "-i"])
        .arg(path)
        .args([
            "-an",
            "-vf",
            &format!("fps={fps:.6},scale={SIZE}:{SIZE}:flags=area,format=rgb24"),
            "-f",
            "rawvideo",
            "-",
        ])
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
    let part = out.with_extension("part");
    let mut wf = std::io::BufWriter::new(
        std::fs::File::create(&part).map_err(|e| format!("マスクを書けませんでした：{e}"))?,
    );
    let res = (|| -> Result<usize, String> {
        let mut prev: Option<Vec<u8>> = None;
        let mut f = vec![0u8; SIZE * SIZE * 3];
        let mut n = 0usize;
        let mut last = std::time::Instant::now();
        loop {
            if cancel.load(Ordering::Relaxed) {
                return Err("中止しました".into());
            }
            if rd.read_exact(&mut f).is_err() {
                break;
            }
            let t = Tensor::from_array(([1usize, 3, SIZE, SIZE], prep(&f)))
                .map_err(|e| e.to_string())?;
            let r = sess
                .run(ort::inputs!["x" => t])
                .map_err(|e| format!("切り抜きの計算に失敗しました：{e}"))?;
            let (_, o) = r[0]
                .try_extract_tensor::<f32>()
                .map_err(|e| e.to_string())?;
            let m = to_mask(o, prev.as_deref(), 0.7);
            wf.write_all(&m)
                .map_err(|e| format!("マスクを書けませんでした：{e}"))?;
            prev = Some(m);
            n += 1;
            if last.elapsed().as_millis() > 200 {
                last = std::time::Instant::now();
                emit(
                    app,
                    &req.id,
                    "progress",
                    (n as f64 / total as f64).min(0.99),
                    Value::Null,
                );
            }
        }
        Ok(n)
    })();
    let _ = child.kill();
    let _ = child.wait();
    let n = match res {
        Ok(n) => n,
        Err(e) => {
            drop(wf);
            let _ = std::fs::remove_file(&part);
            return Err(e);
        }
    };
    wf.flush()
        .map_err(|e| format!("マスクを書けませんでした：{e}"))?;
    drop(wf);
    if n == 0 {
        let _ = std::fs::remove_file(&part);
        return Err("素材を読めませんでした".into());
    }
    std::fs::rename(&part, out).map_err(|e| format!("マスクを置けませんでした：{e}"))?;
    Ok(json!({"f": req.name, "w": SIZE, "h": SIZE, "fps": fps, "t0": a, "n": n}))
}

/// 作るのをやめる
#[tauri::command]
pub fn seg_cancel(id: String) {
    if let Some(c) = running().lock().unwrap().get(&id) {
        c.store(true, Ordering::Relaxed);
    }
}
