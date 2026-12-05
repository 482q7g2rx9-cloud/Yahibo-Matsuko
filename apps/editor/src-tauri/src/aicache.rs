//! AI の解析（人物の切り抜き・顔・文字起こし）の結果を覚えておく（段階 6）。
//! 同じ素材（パス・大きさ・更新時刻）の同じ範囲を、同じモデル・設定で解析するときは、前の結果を使う。
//! 覚えておく場所はプロジェクトの cache/ai/<鍵>.json。途中でやめたものの続き（.part）も、同じ鍵で置く。

use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use tauri::AppHandle;

use crate::state::state;

/// 解析の決まりを変えたら上げる（前の結果を使わないように）
const VERSION: u32 = 1;

/// FNV-1a（64bit）。ファイルの名前に使う鍵
fn fnv(s: &str) -> u64 {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    for b in s.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x0100_0000_01b3);
    }
    h
}

/// 鍵：種類・素材（パス・大きさ・更新時刻）・範囲・モデル（SHA-256）・設定
pub fn key(kind: &str, path: &Path, from: f64, to: f64, model: &str, extra: &str) -> String {
    let md = std::fs::metadata(path).ok();
    let size = md.as_ref().map_or(0, |m| m.len());
    let mt = md
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map_or(0, |d| d.as_secs());
    let sha = crate::ai::model_info(model).1;
    let s = format!(
        "{VERSION}|{kind}|{}|{size}|{mt}|{from:.3}|{to:.3}|{model}|{sha}|{extra}",
        path.to_string_lossy()
    );
    format!("{kind}_{:016x}", fnv(&s))
}

/// 覚えておく場所（プロジェクトを開いていなければ None）
pub fn dir(app: &AppHandle) -> Option<PathBuf> {
    let d = state(app).current()?.cache("ai");
    std::fs::create_dir_all(&d).ok()?;
    Some(d)
}

/// 前の結果。files（cache/mask/ の中のファイル）が消えていれば使わない
pub fn get(app: &AppHandle, key: &str, files: &[&str]) -> Option<Value> {
    let d = dir(app)?;
    let v: Value =
        serde_json::from_slice(&std::fs::read(d.join(format!("{key}.json"))).ok()?).ok()?;
    let data = v.get("data")?.clone();
    let mask = state(app).current()?.cache("mask");
    for k in files {
        let f = data.get(*k).and_then(Value::as_str)?;
        if !mask.join(f).is_file() {
            return None;
        }
    }
    Some(data)
}

/// 結果を覚えておく
pub fn put(app: &AppHandle, key: &str, data: &Value) {
    if let Some(d) = dir(app) {
        let _ = std::fs::write(
            d.join(format!("{key}.json")),
            serde_json::to_vec(&json!({"data": data})).unwrap_or_default(),
        );
    }
}

/// 途中の結果（続きから始めるため）
pub fn part_path(app: &AppHandle, key: &str) -> Option<PathBuf> {
    Some(dir(app)?.join(format!("{key}.part.json")))
}
pub fn get_part(app: &AppHandle, key: &str) -> Option<Value> {
    serde_json::from_slice(&std::fs::read(part_path(app, key)?).ok()?).ok()
}
pub fn put_part(app: &AppHandle, key: &str, v: &Value) {
    if let Some(p) = part_path(app, key) {
        let tmp = p.with_extension("tmp");
        if std::fs::write(&tmp, serde_json::to_vec(v).unwrap_or_default()).is_ok() {
            let _ = std::fs::rename(&tmp, &p);
        }
    }
}
pub fn drop_part(app: &AppHandle, key: &str) {
    if let Some(p) = part_path(app, key) {
        let _ = std::fs::remove_file(p);
    }
}

/// 解析の記録（モデルの名前・id・設定・時刻）。結果の data.ai に入れ、プロジェクトに残る
pub fn record(model: &str, settings: Value) -> Value {
    let at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs());
    json!({"model": crate::ai::model_info(model).0, "id": model, "settings": settings, "at": at})
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn keys_differ_by_settings() {
        let p = Path::new("/nope/a.mp4");
        let a = key("seg", p, 0.0, 10.0, "hseg", "fps=30");
        assert_eq!(a, key("seg", p, 0.0, 10.0, "hseg", "fps=30"));
        assert_ne!(a, key("seg", p, 0.0, 10.0, "hseg", "fps=24"));
        assert_ne!(a, key("seg", p, 1.0, 10.0, "hseg", "fps=30"));
        assert!(a.starts_with("seg_") && a.len() == 20);
    }
}
