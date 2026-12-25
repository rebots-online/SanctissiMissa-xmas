//! SanctissiMissa — Tauri shell.
//!
//! The native side is deliberately minimal: it hands the embedded corpus
//! database to the frontend, where the SAME sql.js query layer used by the
//! web build runs (collinear debug/production rule — no divergent adapters).

/// The graph+vector corpus, baked into the binary at compile time.
/// `include_bytes!` keeps resource handling identical across desktop and
/// Android (no platform-specific resource path resolution).
static MISSAL_DB: &[u8] = include_bytes!("../../assets/missal.db");

/// Largest piece handed to the page at once. Android copies every response
/// into one Java array, so the whole corpus must never travel in one (L.46.2).
const CORPUS_CHUNK_MAX: u32 = 4_194_304;

fn corpus_chunk(offset: u64, length: u32) -> Result<&'static [u8], String> {
    const OUT_OF_RANGE: &str = "corpus chunk out of range";
    let end = offset.checked_add(u64::from(length)).ok_or(OUT_OF_RANGE)?;
    if length == 0 || length > CORPUS_CHUNK_MAX || end > corpus_length() {
        return Err(OUT_OF_RANGE.into());
    }
    Ok(&MISSAL_DB[offset as usize..end as usize])
}

#[tauri::command]
fn corpus_length() -> u64 {
    MISSAL_DB.len() as u64
}

#[tauri::command]
fn load_corpus_chunk(offset: u64, length: u32) -> Result<tauri::ipc::Response, String> {
    corpus_chunk(offset, length).map(|bytes| tauri::ipc::Response::new(bytes.to_vec()))
}

/// Resolve the sidecar storage directory for the org storage namespace
/// (decision 22, `DOCS/STORAGE-NAMESPACE.md`). The caller's `scope_dir`
/// names the root — `mba.robin` (org-common) or the app namespace. Desktop
/// joins it as a sibling of the app data dir; mobile is sandboxed and always
/// stays app-private.
fn sidecar_scope_dir(
    app: &tauri::AppHandle,
    scope_dir: Option<&str>,
) -> Result<std::path::PathBuf, String> {
    use tauri::Manager;
    let app_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    Ok(match scope_dir {
        Some(dir) if !dir.is_empty() && dir != app.config().identifier && !cfg!(mobile) => {
            app_dir
                .parent()
                .map(|parent| parent.join(dir))
                .unwrap_or(app_dir)
        }
        _ => app_dir,
    })
}

/// Sidecar bytes for the frontend's sql.js SidecarDb; `None` if none saved
/// yet. Reads the namespaced root first, then falls back to the legacy
/// pre-namespace path directly in the app data dir.
#[tauri::command]
fn load_sidecar(app: tauri::AppHandle, scope_dir: Option<String>) -> Option<Vec<u8>> {
    let scoped = sidecar_scope_dir(&app, scope_dir.as_deref())
        .ok()?
        .join("sidecar.db");
    match std::fs::read(scoped) {
        Ok(bytes) => Some(bytes),
        Err(_) => {
            let legacy = sidecar_scope_dir(&app, None).ok()?.join("sidecar.db");
            std::fs::read(legacy).ok()
        }
    }
}

/// Persist the exported sidecar bytes under the resolved storage root
/// (created if absent).
#[tauri::command]
fn save_sidecar(
    app: tauri::AppHandle,
    bytes: Vec<u8>,
    scope_dir: Option<String>,
) -> Result<(), String> {
    let dir = sidecar_scope_dir(&app, scope_dir.as_deref())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    std::fs::write(dir.join("sidecar.db"), bytes).map_err(|e| e.to_string())
}

mod commerce;
mod inference;
mod kokoro_native;
mod model_store;
mod page_watch;
mod shared_assets;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(commerce::init())
        .plugin(shared_assets::init())
        .plugin(kokoro_native::init())
        .manage(page_watch::PageWatch::default())
        .setup(page_watch::watch)
        .invoke_handler(tauri::generate_handler![
            corpus_length,
            load_corpus_chunk,
            load_sidecar,
            save_sidecar,
            shared_assets::shared_asset_command,
            shared_assets::shared_model_write,
            kokoro_native::kokoro_native_control,
            kokoro_native::kokoro_native_synthesize,
            commerce::commerce_configure,
            commerce::commerce_offers,
            commerce::commerce_purchase,
            commerce::commerce_restore,
            model_store::model_lookup,
            model_store::model_discover,
            model_store::model_remember_source,
            model_store::model_begin,
            model_store::model_chunk,
            model_store::model_finish,
            model_store::model_remove,
            model_store::model_remove_staging,
            model_store::model_lock,
            model_store::model_unlock,
            inference::inference_probe,
            inference::inference_load,
            inference::inference_generate,
            inference::inference_cancel,
            inference::inference_unload,
            inference::inference_tokenize,
            page_watch::page_restart_notice
        ])
        .run(tauri::generate_context!())
        .expect("error while running SanctissiMissa");
}

#[cfg(test)]
mod corpus_tests {
    use super::*;
    use sha2::{Digest, Sha256};

    fn asset() -> Vec<u8> {
        std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../assets/missal.db")).unwrap()
    }

    #[test]
    fn length_is_the_asset_size() {
        assert_eq!(corpus_length(), asset().len() as u64);
    }

    #[test]
    fn pieces_in_order_are_the_asset() {
        let mut joined = Sha256::new();
        let mut offset = 0;
        while offset < corpus_length() {
            let length = u64::from(CORPUS_CHUNK_MAX).min(corpus_length() - offset);
            let piece = corpus_chunk(offset, length as u32).unwrap();
            assert_eq!(piece.len() as u64, length);
            joined.update(piece);
            offset += length;
        }
        assert_eq!(joined.finalize(), Sha256::digest(asset()));
    }

    #[test]
    fn ranges_outside_the_contract_are_refused() {
        for (offset, length) in [
            (0, 0),
            (0, CORPUS_CHUNK_MAX + 1),
            (corpus_length() - 9, 10),
            (u64::MAX, 1),
        ] {
            assert_eq!(corpus_chunk(offset, length).unwrap_err(), "corpus chunk out of range");
        }
    }
}
