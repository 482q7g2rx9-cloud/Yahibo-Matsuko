fn main() {
    // 文字起こし（whisper.cpp の Metal）は、OS の版を確かめる関数（__isPlatformVersionAtLeast）を使う。
    // Rust のリンクでは clang の実行時ライブラリが付かないので、ここで足す
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        if let Ok(o) = std::process::Command::new("clang")
            .arg("--print-resource-dir")
            .output()
        {
            let dir = String::from_utf8_lossy(&o.stdout).trim().to_string();
            if !dir.is_empty() {
                println!("cargo:rustc-link-search=native={dir}/lib/darwin");
                println!("cargo:rustc-link-lib=static=clang_rt.osx");
            }
        }
    }
    tauri_build::build()
}
