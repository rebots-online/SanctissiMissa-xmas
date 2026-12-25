fn main() {
    // ONNX Runtime's Mac library calls `__isPlatformVersionAtLeast`. Rust's own
    // copy is dropped by link-time optimisation, which only release builds use
    // (rust-lang/rust#164915), so let clang link its runtime as well.
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rustc-link-arg=-fapple-link-rtlib");
    }
    tauri_build::build()
}
