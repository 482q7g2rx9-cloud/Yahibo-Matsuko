//! GPU（Vulkan）で文字起こしをする別のプログラム（Windows・Linux。アプリが呼ぶ）。
//! 使い方：matsuko-whisper <モデル> <言語> <ずらす秒> [モデルの id]。標準入力に 16kHz・モノラルの s16le の音。
//! 標準出力に 1 行ずつ JSON：進み具合 {"p": 0〜100}、最後に {"lines": [[秒, 秒, 文字], ...], "lang": ...}。
//! 失敗したら標準エラーに理由を書き、0 以外で終わる（アプリは CPU でやり直す）。

use std::io::{Read, Write};
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

fn main() {
    let a: Vec<String> = std::env::args().collect();
    if a.len() < 4 {
        eprintln!("usage: matsuko-whisper <model> <lang> <offset>");
        std::process::exit(2);
    }
    let off: f64 = a[3].parse().unwrap_or(0.0);
    let mut raw = vec![];
    if let Err(e) = std::io::stdin().read_to_end(&mut raw) {
        eprintln!("{e}");
        std::process::exit(1);
    }
    let pcm = matsuko_whisper::pcm_f32(&raw);
    drop(raw);
    matsuko_whisper::quiet();
    let id = a.get(4).map(|s| s.as_str()).unwrap_or("");
    let r = matsuko_whisper::transcribe(
        std::path::Path::new(&a[1]),
        id,
        true,
        &pcm,
        &a[2],
        off,
        |n| {
            let mut o = std::io::stdout().lock();
            let _ = writeln!(o, "{{\"p\":{n}}}");
            let _ = o.flush();
        },
        Arc::new(AtomicBool::new(false)),
    );
    match r {
        Ok((pieces, lang)) => {
            let lines = matsuko_whisper::lines(&pieces, &pcm, off);
            let v = serde_json::json!({"lines": matsuko_whisper::lines_json(&lines), "lang": lang});
            println!("{v}");
        }
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(1);
        }
    }
}
