//! The native voice engine (L.47.2 to L.47.4): ONNX Runtime makes the sound for
//! one piece from the token ids and the style row the page's text step produced.
//! Desktop runs the `ort` crate here; Android forwards to `KokoroNativePlugin`,
//! which runs the ONNX Runtime Android library.
use serde_json::{json, Value};
use tauri::{plugin::TauriPlugin, AppHandle, Manager, Runtime};

const MISSING: &str = "The voice file is missing or damaged.";
const INVALID_REQUEST: &str = "Invalid voice request";
#[cfg(not(target_os = "android"))]
const INVALID_WAVEFORM: &str = "Invalid Kokoro waveform";

/// L.47.4: `T = min(4, max(1, n))`, `n` the logical processors the system reports.
pub fn threads() -> usize {
    std::thread::available_parallelism().map_or(1, |n| n.get()).clamp(1, 4)
}

/// L.47.3: 24 kHz mono signed 16-bit little-endian, `round(clamp(x, -1, 1) * 32767)`.
#[cfg_attr(target_os = "android", allow(dead_code))]
fn pcm16(samples: &[f32]) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(samples.len() * 2);
    for x in samples {
        bytes.extend_from_slice(&((x.clamp(-1.0, 1.0) * 32767.0).round() as i16).to_le_bytes());
    }
    bytes
}

/// `ids`: 1 to 512 integers; `style`: exactly 256 numbers.
fn parse_request(request: &Value) -> Result<(Vec<i64>, Vec<f32>), String> {
    let ids = request.get("ids").and_then(Value::as_array).ok_or(INVALID_REQUEST)?;
    let style = request.get("style").and_then(Value::as_array).ok_or(INVALID_REQUEST)?;
    if ids.is_empty() || ids.len() > 512 || style.len() != 256 {
        return Err(INVALID_REQUEST.into());
    }
    let ids = ids.iter().map(Value::as_i64).collect::<Option<Vec<i64>>>().ok_or(INVALID_REQUEST)?;
    let style = style.iter().map(|v| v.as_f64().map(|x| x as f32)).collect::<Option<Vec<f32>>>().ok_or(INVALID_REQUEST)?;
    Ok((ids, style))
}

fn err(e: impl std::fmt::Display) -> String { e.to_string() }

#[cfg(not(target_os = "android"))]
mod desktop {
    use super::*;
    use ort::{session::Session, value::Tensor};
    use std::sync::Mutex;

    pub struct Loaded {
        sha: String,
        // Declared before the environment so that it is dropped first.
        session: Session,
        _environment: ort::environment::Environment,
        threads: usize,
    }
    /// One session at most. The mutex is held for a whole request, so requests
    /// are served one at a time in the order they arrive.
    #[derive(Default)]
    pub struct NativeKokoro(pub Mutex<Option<Loaded>>);

    fn start(e: impl std::fmt::Display) -> String { format!("The voice engine could not start: {e}") }

    fn open(path: &std::path::Path, threads: usize) -> Result<(Session, ort::environment::Environment), String> {
        let environment = ort::init().build().map_err(start)?;
        let session = Session::builder(&environment).map_err(start)?
            .with_intra_threads(threads).map_err(start)?
            .with_inter_threads(1).map_err(start)?
            .commit_from_file(path).map_err(start)?;
        Ok((session, environment))
    }

    pub fn control(app: &AppHandle, request: &Value) -> Result<Value, String> {
        let state = app.state::<NativeKokoro>();
        let mut loaded = state.0.lock().map_err(err)?;
        match request.get("op").and_then(Value::as_str) {
            Some("unload") => { *loaded = None; Ok(json!({})) }
            Some("load") => {
                let model = request.get("model").ok_or(INVALID_REQUEST)?;
                let sha = model.get("sha256").and_then(Value::as_str).ok_or(INVALID_REQUEST)?;
                if let Some(current) = loaded.as_ref().filter(|current| current.sha == sha) {
                    return Ok(json!({"threads": current.threads, "loadMs": 0}));
                }
                *loaded = None;
                let path = crate::shared_assets::verified_model_path(app, model)?.ok_or(MISSING)?;
                let threads = threads();
                let began = std::time::Instant::now();
                let (session, environment) = open(&path, threads)?;
                *loaded = Some(Loaded { sha: sha.to_owned(), session, _environment: environment, threads });
                Ok(json!({"threads": threads, "loadMs": began.elapsed().as_millis() as u64}))
            }
            _ => Err("Unknown voice engine operation".into()),
        }
    }

    pub fn synthesize(app: &AppHandle, ids: Vec<i64>, style: Vec<f32>) -> Result<Vec<u8>, String> {
        let state = app.state::<NativeKokoro>();
        let mut loaded = state.0.lock().map_err(err)?;
        let loaded = loaded.as_mut().ok_or("The voice engine could not start: no voice file is loaded")?;
        let count = ids.len() as i64;
        let outputs = loaded.session.run(ort::inputs![
            "input_ids" => Tensor::from_array((vec![1i64, count], ids)).map_err(err)?,
            "style" => Tensor::from_array((vec![1i64, 256], style)).map_err(err)?,
            "speed" => Tensor::from_array((vec![1i64], vec![1.0f32])).map_err(err)?,
        ]).map_err(err)?;
        let (_, waveform) = outputs["waveform"].try_extract_tensor::<f32>().map_err(err)?;
        if waveform.is_empty() { return Err(INVALID_WAVEFORM.into()); }
        Ok(pcm16(waveform))
    }
}

#[cfg(target_os = "android")]
struct AndroidKokoro<R: Runtime>(tauri::plugin::PluginHandle<R>);

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("kokoro-native")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            app.manage(AndroidKokoro(api.register_android_plugin("mba.robin.helloword", "KokoroNativePlugin")?));
            #[cfg(not(target_os = "android"))]
            {
                let _ = api;
                app.manage(desktop::NativeKokoro::default());
            }
            Ok(())
        }).build()
}

/// `{"op":"load","model":{repo,path,sha256,byteLength}}` replies `{"threads":T,"loadMs":n}`;
/// `{"op":"unload"}` replies `{}`.
#[tauri::command]
pub async fn kokoro_native_control(app: AppHandle, request: Value) -> Result<Value, String> {
    #[cfg(not(target_os = "android"))]
    {
        // Verifying and loading a model file must not hold a runtime thread.
        tauri::async_runtime::spawn_blocking(move || desktop::control(&app, &request)).await.map_err(err)?
    }
    #[cfg(target_os = "android")]
    {
        let op = request.get("op").and_then(Value::as_str).unwrap_or_default().to_owned();
        if !matches!(op.as_str(), "load" | "unload") { return Err("Unknown voice engine operation".into()); }
        let reply: Value = app.state::<AndroidKokoro<tauri::Wry>>().0.run_mobile_plugin("control", &request).map_err(err)?;
        if op != "load" || reply.get("fallback").and_then(Value::as_bool) != Some(true) { return Ok(reply); }
        // Not in the chosen shared folder: the application's own store, by path.
        let model = request.get("model").cloned().ok_or(INVALID_REQUEST)?;
        let lookup = app.clone();
        let path = tauri::async_runtime::spawn_blocking(move || crate::shared_assets::verified_model_path(&lookup, &model))
            .await.map_err(err)??.ok_or(MISSING)?;
        let mut again = request;
        again["path"] = json!(path.to_string_lossy());
        app.state::<AndroidKokoro<tauri::Wry>>().0.run_mobile_plugin("control", &again).map_err(err)
    }
}

/// `{"ids":[…],"style":[256 floats],"speed":1}` replies the raw samples of one piece.
#[tauri::command]
pub async fn kokoro_native_synthesize(app: AppHandle, request: Value) -> Result<tauri::ipc::Response, String> {
    let (ids, style) = parse_request(&request)?;
    #[cfg(not(target_os = "android"))]
    {
        let bytes = tauri::async_runtime::spawn_blocking(move || desktop::synthesize(&app, ids, style)).await.map_err(err)??;
        Ok(tauri::ipc::Response::new(bytes))
    }
    #[cfg(target_os = "android")]
    {
        use base64::Engine;
        let reply: Value = app.state::<AndroidKokoro<tauri::Wry>>().0
            .run_mobile_plugin("synthesize", json!({"ids": ids, "style": style})).map_err(err)?;
        let pcm = reply.get("pcm").and_then(Value::as_str).ok_or("Invalid Kokoro waveform")?;
        let bytes = base64::engine::general_purpose::STANDARD.decode(pcm).map_err(err)?;
        if bytes.is_empty() { return Err("Invalid Kokoro waveform".into()); }
        Ok(tauri::ipc::Response::new(bytes))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn samples_become_16_bit_little_endian() {
        let expected: Vec<u8> = [0i16, 32767, -32767, 32767, 16384].iter().flat_map(|n| n.to_le_bytes()).collect();
        assert_eq!(pcm16(&[0.0, 1.0, -1.0, 2.0, 0.5]), expected);
    }

    #[test]
    fn a_request_outside_the_contract_is_refused() {
        let style = |n: usize| vec![0.5f32; n];
        let ok = json!({"ids": [0, 5, 0], "style": style(256), "speed": 1});
        let (ids, row) = parse_request(&ok).unwrap();
        assert_eq!(ids, vec![0, 5, 0]);
        assert_eq!(row.len(), 256);
        for bad in [
            json!({"ids": [], "style": style(256)}),
            json!({"ids": vec![1; 513], "style": style(256)}),
            json!({"ids": [1], "style": style(255)}),
            json!({"ids": [1.5], "style": style(256)}),
            json!({"style": style(256)}),
        ] {
            assert_eq!(parse_request(&bad).unwrap_err(), "Invalid voice request");
        }
        assert!((1..=4).contains(&threads()));
    }
}
