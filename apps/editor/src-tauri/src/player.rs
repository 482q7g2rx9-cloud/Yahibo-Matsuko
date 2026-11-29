//! 素材の再生ウィンドウ（メディアページ）。アプリの外に出せる別のウィンドウで、動画・音声を再生する。
//! 中身は dist/player.html（public/player.html）。同じウィンドウを使い回し、素材を替えるときは読み込み直す。

use serde_json::json;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

const LABEL: &str = "player";

/// 画面が渡す URL は、素材を配る仕組み（asset:・内蔵サーバー）のものだけにする
fn allowed(url: &str) -> bool {
    url.starts_with("asset://")
        || url.starts_with("http://asset.localhost/")
        || url.starts_with("https://asset.localhost/")
        || url.starts_with("http://127.0.0.1:")
}

/// 再生ウィンドウを開く（開いていれば、その素材に切り替えて前に出す）
#[tauri::command]
pub async fn player_open(
    app: AppHandle,
    url: String,
    name: String,
    audio: bool,
) -> Result<(), String> {
    if !allowed(&url) {
        return Err("この素材は再生できません".into());
    }
    let data = json!({ "url": url, "name": name, "audio": audio }).to_string();
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.set_title(&name);
        w.eval(format!("window.playerLoad({data})"))
            .map_err(|e| e.to_string())?;
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return Ok(());
    }
    let (w, h) = if audio {
        (460.0, 150.0)
    } else {
        (854.0, 480.0)
    };
    WebviewWindowBuilder::new(&app, LABEL, WebviewUrl::App("player.html".into()))
        .title(&name)
        .inner_size(w, h)
        .min_inner_size(320.0, 120.0)
        .initialization_script(format!("window.__PLAYER={data};"))
        .build()
        .map_err(|e| format!("再生ウィンドウを開けませんでした：{e}"))?;
    Ok(())
}

/// 開いている再生ウィンドウの再生／一時停止
#[tauri::command]
pub fn player_toggle(app: AppHandle) -> bool {
    match app.get_webview_window(LABEL) {
        Some(w) => w.eval("window.playerToggle()").is_ok(),
        None => false,
    }
}
