//! Shared public assets: verified immutable generations, common desktop root
//! and a persisted Android SAF document tree. No IDB on native shells.
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{fs, io::{Read, Seek, SeekFrom, Write}, path::{Path, PathBuf}};
use tauri::{AppHandle, Manager, Runtime, plugin::TauriPlugin};

const CHUNK: u64 = 256 * 1024;
#[cfg(target_os = "android")]
struct AndroidSharedAssets<R: Runtime>(tauri::plugin::PluginHandle<R>);

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("shared-assets")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            app.manage(AndroidSharedAssets(api.register_android_plugin("mba.robin.helloword", "SharedAssetsPlugin")?));
            #[cfg(not(target_os = "android"))]
            let _ = (app, api);
            Ok(())
        }).build()
}

fn field<'a>(req: &'a Value, key: &str) -> Result<&'a str,String> {
    req.get(key).and_then(Value::as_str).ok_or_else(|| format!("Missing {key}"))
}
fn number(req: &Value, key: &str) -> Result<u64,String> {
    req.get(key).and_then(Value::as_u64).ok_or_else(|| format!("Missing {key}"))
}
fn validate(req: &Value) -> Result<(&str,&str,&str),String> {
    let op = field(req,"op")?;
    let bucket = field(req,"bucket")?;
    let asset = field(req,"assetId")?;
    if !matches!(bucket,"kokoro-82m"|"zim"|"models") || !valid_asset(asset) {
        return Err("Invalid shared asset path".into());
    }
    if matches!(op,"begin"|"write"|"finish"|"read"|"unpublish"|"model-begin"|"model-write"|"model-finish") {
        let generation = field(req,"generation")?;
        if !valid_generation(generation) { return Err("Invalid shared asset generation".into()); }
    }
    if matches!(op, "write"|"model-write") {
        let bytes = req.get("bytes").and_then(Value::as_array).ok_or("Missing shared asset bytes")?;
        if bytes.len() as u64 > CHUNK || bytes.iter().any(|b| b.as_u64().map_or(true, |n| n > 255)) {
            return Err("Invalid shared asset write chunk".into());
        }
        number(req,"offset")?;
    }
    if matches!(op, "read"|"model-read") && number(req,"size")? > CHUNK { return Err("Shared asset read chunk too large".into()); }
    if op.starts_with("model-") { model_spec(req, bucket, asset)?; }
    Ok((op,bucket,asset))
}
fn valid_asset(s: &str) -> bool {
    !s.is_empty() && s.len() <= 128 && s.as_bytes()[0].is_ascii_alphanumeric() &&
        !s.contains("..") && s.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b,b'.'|b'_'|b'-'))
}
fn valid_generation(s: &str) -> bool {
    s.len()==49 && s.as_bytes()[16]==b'-' && s.as_bytes()[..16].iter().all(u8::is_ascii_digit) &&
        s.as_bytes()[17..].iter().all(|b| b.is_ascii_hexdigit())
}
fn sha256(path: &Path) -> Result<(String,u64),String> {
    let mut file=fs::File::open(path).map_err(err)?;
    let mut h=Sha256::new();
    let mut count=0u64;
    let mut buf=[0u8;64*1024];
    loop {
        let n=file.read(&mut buf).map_err(err)?;
        if n==0 {break}
        h.update(&buf[..n]); count+=n as u64;
    }
    Ok((format!("{:x}",h.finalize()),count))
}
fn err(e: impl std::fmt::Display) -> String {e.to_string()}
fn dir(app: &AppHandle, bucket: &str, asset: &str) -> Result<PathBuf,String> {
    let app_root=app.path().app_data_dir().map_err(err)?;
    #[cfg(mobile)]
    let root=app_root;
    #[cfg(not(mobile))]
    let root=app_root.parent().ok_or("No parent directory for org shared assets")?.join("mba.robin");
    Ok(root.join("shared-assets").join(bucket).join(asset))
}
fn latest_record(dir: &Path, bucket:&str, asset:&str) -> Result<Value,String> {
    let entries=match fs::read_dir(dir) {
        Ok(v)=>v,
        Err(e) if e.kind()==std::io::ErrorKind::NotFound=>return Ok(Value::Null),
        Err(e)=>return Err(err(e)),
    };
    let mut markers=entries.filter_map(Result::ok).filter_map(|e| {
        let name=e.file_name().into_string().ok()?;
        let generation=name.strip_suffix(".json")?;
        if valid_generation(generation) {Some((generation.to_string(),e.path()))} else {None}
    }).collect::<Vec<_>>();
    markers.sort_by(|a,b|b.0.cmp(&a.0));
    for (generation,marker) in markers {
        if let Ok(meta)=fs::read_to_string(marker).and_then(|s|serde_json::from_str::<Value>(&s).map_err(std::io::Error::other)) {
            if meta.get("unpublished").and_then(Value::as_bool)==Some(true) { return Ok(Value::Null); }
            if field(&meta,"bucket").ok()!=Some(bucket) || field(&meta,"assetId").ok()!=Some(asset) { continue }
            let path=dir.join(format!("{generation}.bin"));
            if let Ok((digest,count))=sha256(&path) {
                if field(&meta,"sha256").ok()==Some(digest.as_str()) && number(&meta,"byteLength").ok()==Some(count) {
                    return Ok(json!({"descriptor":meta,"generation":generation}));
                }
            }
        }
    }
    Ok(Value::Null)
}
fn commit_marker(dir: &Path, generation: &str, meta:&Value) -> Result<(),String> {
    let staging=dir.join(format!("{generation}.marker"));
    let mut file=fs::OpenOptions::new().write(true).create_new(true).open(&staging).map_err(err)?;
    file.write_all(meta.to_string().as_bytes()).map_err(err)?;
    file.sync_all().map_err(err)?;
    drop(file);
    fs::rename(staging,dir.join(format!("{generation}.json"))).map_err(err)
}
fn local(app:&AppHandle,req:&Value,op:&str,bucket:&str,asset:&str)->Result<Value,String> {
    if op.starts_with("model-") { return local_model(app, req, op, bucket, asset); }
    if matches!(op,"location"|"choose") && bucket == "models" && valid_model_digest(asset) {
        let root = model_roots(app)?;
        return Ok(json!({
            "mode":if cfg!(mobile) {"app-private-fallback"} else {"desktop-org-shared"},
            "path":root[0].join("models").join("sha256").join(asset).to_string_lossy()
        }));
    }
    let dir=dir(app,bucket,asset)?;
    match op {
        "location"|"choose"=>Ok(json!({
            "mode":if cfg!(mobile) {"app-private-fallback"} else {"desktop-org-shared"},
            "path":dir.to_string_lossy()
        })),
        "meta"=>Ok(json!({"record":latest_record(&dir,bucket,asset)?})),
        "begin"=>{
            fs::create_dir_all(&dir).map_err(err)?;
            fs::OpenOptions::new().write(true).create_new(true)
                .open(dir.join(format!("{}.part",field(req,"generation")?))).map_err(err)?;
            Ok(json!({}))
        },
        "write"=>{
            let offset=number(req,"offset")?;
            let bytes:Vec<u8>=serde_json::from_value(req["bytes"].clone()).map_err(err)?;
            let mut file=fs::OpenOptions::new().write(true)
                .open(dir.join(format!("{}.part",field(req,"generation")?))).map_err(err)?;
            if file.metadata().map_err(err)?.len()!=offset {return Err("Shared asset write must append at expected offset".into())}
            file.seek(SeekFrom::Start(offset)).map_err(err)?;
            file.write_all(&bytes).map_err(err)?;
            Ok(json!({}))
        },
        "finish"=>{
            let generation=field(req,"generation")?;
            let part=dir.join(format!("{generation}.part"));
            let mut descriptor=req["descriptor"].clone();
            if field(&descriptor,"bucket")?!=bucket || field(&descriptor,"assetId")?!=asset { return Err("Shared descriptor mismatch".into()); }
            let (digest,count)=sha256(&part)?;
            if count!=number(&descriptor,"byteLength")? || descriptor.get("sha256").and_then(Value::as_str).map_or(false,|s|s!=digest) {
                return Err("Shared asset integrity verification failed".into());
            }
            descriptor["sha256"]=json!(digest);
            fs::OpenOptions::new().write(true).open(&part).map_err(err)?.sync_all().map_err(err)?;
            fs::rename(part,dir.join(format!("{generation}.bin"))).map_err(err)?;
            commit_marker(&dir,generation,&descriptor)?;
            Ok(json!({"record":{"descriptor":descriptor,"generation":generation}}))
        },
        "read"=>{
            let mut file=fs::File::open(dir.join(format!("{}.bin",field(req,"generation")?))).map_err(err)?;
            file.seek(SeekFrom::Start(number(req,"offset")?)).map_err(err)?;
            let mut bytes=vec![0;number(req,"size")? as usize];
            file.read_exact(&mut bytes).map_err(err)?;
            Ok(json!({"bytes":bytes}))
        },
        "unpublish"=>{
            fs::create_dir_all(&dir).map_err(err)?;
            commit_marker(&dir,field(req,"generation")?,&json!({"unpublished":true}))?;
            Ok(json!({}))
        },
        _=>Err("Unknown shared asset operation".into()),
    }
}


// Organization-wide model registry. This is the same digest/marker/index layout
// used by EnZIME's model library, independent of the consumer or inference task.
struct ModelSpec<'a> {
    repo: &'a str,
    path: &'a str,
    sha: &'a str,
    bytes: u64,
    name: &'a str,
}

fn valid_model_digest(sha: &str) -> bool {
    sha.len() == 64 && sha.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn model_spec<'a>(request: &'a Value, bucket: &str, asset: &str) -> Result<ModelSpec<'a>, String> {
    let m = request.get("model").ok_or("Missing model manifest")?;
    let repo = field(m, "repo")?;
    let path = field(m, "path")?;
    let sha = field(m, "sha256")?;
    let bytes = number(m, "byteLength")?;
    let segments_ok = |s: &str| s.split('/').all(valid_asset);
    if bucket != "models" || asset != sha || !valid_model_digest(sha)
        || repo.split('/').count() != 2 || !segments_ok(repo)
        || !segments_ok(path) || bytes == 0 || bytes > 9_007_199_254_740_991
    {
        return Err("Invalid shared model manifest".into());
    }
    let name = path.rsplit('/').next().ok_or("Missing model filename")?;
    if name.eq_ignore_ascii_case("meta.json") || name.eq_ignore_ascii_case(".complete") {
        return Err("Reserved shared model filename".into());
    }
    Ok(ModelSpec { repo, path, sha, bytes, name })
}

fn model_roots(app: &AppHandle) -> Result<Vec<PathBuf>, String> {
    let app_dir = app.path().app_data_dir().map_err(err)?;
    #[cfg(mobile)]
    { Ok(vec![app_dir]) }
    #[cfg(not(mobile))]
    {
        let legacy = app_dir.parent().ok_or("No parent directory for org shared assets")?.join("mba.robin");
        #[cfg(target_os = "windows")]
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            let primary = PathBuf::from(local).join("mba.robin");
            if primary.is_absolute() && primary != legacy {
                return Ok(vec![primary, legacy]);
            }
        }
        Ok(vec![legacy])
    }
}

fn model_digest_dir(root: &Path, model: &ModelSpec<'_>) -> PathBuf {
    root.join("models").join("sha256").join(model.sha)
}

fn model_present(root: &Path, model: &ModelSpec<'_>, verify: bool) -> bool {
    let dir = model_digest_dir(root, model);
    if !dir.join(".complete").is_file() { return false; }
    let path = dir.join(model.name);
    let same_size = fs::metadata(&path).is_ok_and(|m| m.is_file() && m.len() == model.bytes);
    same_size && (!verify || sha256(&path).is_ok_and(|(hash, size)| hash == model.sha && size == model.bytes))
}

fn model_existing<'a>(roots: &'a [PathBuf], model: &ModelSpec<'_>, verify: bool) -> Option<&'a Path> {
    roots.iter().find(|root| model_present(root, model, verify)).map(PathBuf::as_path)
}

// Keep only the path selected by the most recent successful model-meta check;
// this avoids selecting a same-size corrupt primary file when the verified
// legacy-root copy was the one returned by the full hash check. Stored model
// bytes are immutable; the frontend independently verifies all read bytes.
fn model_read_routes() -> &'static std::sync::Mutex<std::collections::HashMap<(String, String), PathBuf>> {
    static ROUTES: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<(String, String), PathBuf>>> = std::sync::OnceLock::new();
    ROUTES.get_or_init(Default::default)
}

fn model_stage(root: &Path, model: &ModelSpec<'_>, generation: &str) -> PathBuf {
    root.join("models").join("staging").join(format!("sancti-{}-{}", model.sha, generation))
}

fn write_atomic(path: &Path, bytes: &[u8], generation: &str) -> Result<(), String> {
    let name = path.file_name().ok_or("Missing publication filename")?.to_string_lossy();
    let staged = path.with_file_name(format!("{name}.{generation}.part"));
    let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&staged).map_err(err)?;
    file.write_all(bytes).map_err(err)?;
    file.sync_all().map_err(err)?;
    drop(file);
    fs::rename(staged, path).map_err(err)
}

fn model_index(root: &Path, m: &ModelSpec<'_>, generation: &str) -> Result<(), String> {
    let folder = root.join("models").join("hf");
    fs::create_dir_all(&folder).map_err(err)?;
    let path = folder.join(format!("{}.json", m.repo.replace('/', "__")));
    let mut index = match fs::read_to_string(&path) {
        Ok(s) => serde_json::from_str::<Value>(&s).map_err(err)?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => json!({"repo": m.repo, "files": {}}),
        Err(e) => return Err(err(e)),
    };
    if index.get("repo").and_then(Value::as_str) != Some(m.repo) {
        return Err("Shared model index repository mismatch".into());
    }
    let files = index.get_mut("files").and_then(Value::as_object_mut).ok_or("Invalid shared model files index")?;
    files.insert(m.path.to_owned(), json!({"sha256": m.sha, "bytes": m.bytes}));
    write_atomic(&path, &serde_json::to_vec_pretty(&index).map_err(err)?, generation)
}

// A lock only guards publication. Network reads may have started concurrently in
// different products, but they never publish competing versions of verified bytes.
// EnZIME uses the same per-repository-path lock filename.
struct ModelPublishLock { path: PathBuf, token: String }
impl ModelPublishLock {
    fn acquire(root: &Path, model: &ModelSpec<'_>, generation: &str) -> Result<Self, String> {
        let key: String = format!("{}__{}", model.repo, model.path).chars()
            .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '.' { c } else { '_' })
            .collect();
        let dir = root.join("locks");
        fs::create_dir_all(&dir).map_err(err)?;
        let path = dir.join(format!("{key}.lock"));
        let token = format!("sancti-{}-{generation}", std::process::id());
        let mut file = fs::OpenOptions::new().write(true).create_new(true).open(&path)
            .map_err(|e| if e.kind() == std::io::ErrorKind::AlreadyExists {
                "shared_model_busy: another app is publishing this model file".to_string()
            } else { err(e) })?;
        if let Err(e) = file.write_all(token.as_bytes()) {
            return Err(err(e));
        }
        Ok(Self { path, token })
    }
}
impl Drop for ModelPublishLock {
    fn drop(&mut self) {
        if fs::read_to_string(&self.path).is_ok_and(|t| t == self.token) {
            let _ = fs::remove_file(&self.path);
        }
    }
}

fn local_model(app: &AppHandle, req: &Value, op: &str, bucket: &str, asset: &str) -> Result<Value, String> {
    let model = model_spec(req, bucket, asset)?;
    let roots = model_roots(app)?;
    let primary = &roots[0];
    let key = (model.sha.to_owned(), model.name.to_owned());
    match op {
        "model-meta" => {
            let found = model_existing(&roots, &model, true);
            let mut routes = model_read_routes().lock().map_err(err)?;
            if let Some(root) = found { routes.insert(key, root.to_path_buf()); }
            else { routes.remove(&key); }
            Ok(json!({"present": found.is_some()}))
        }
        "model-read" => {
            let preferred = model_read_routes().lock().map_err(err)?.get(&key).cloned();
            let root = preferred.as_deref().filter(|root| model_present(root, &model, false))
                .or_else(|| model_existing(&roots, &model, true))
                .ok_or("Verified shared model is missing")?;
            let offset = number(req, "offset")?;
            let size = number(req, "size")?;
            if offset.checked_add(size).map_or(true, |n| n > model.bytes) {
                return Err("Shared model read outside declared byte length".into());
            }
            // model-meta verifies entire artifact; frontend verifies assembled
            // bytes too. Avoid rehashing a whole model on every bounded read.
            let mut f = fs::File::open(model_digest_dir(root, &model).join(model.name)).map_err(err)?;
            f.seek(SeekFrom::Start(offset)).map_err(err)?;
            let mut bytes = vec![0; size as usize];
            f.read_exact(&mut bytes).map_err(err)?;
            Ok(json!({"bytes": bytes}))
        }
        "model-begin" => {
            if model_existing(&roots, &model, true).is_some() {
                return Ok(json!({"present": true}));
            }
            let generation = field(req, "generation")?;
            let dir = model_stage(primary, &model, generation);
            fs::create_dir_all(&dir).map_err(err)?;
            fs::OpenOptions::new().write(true).create_new(true).open(dir.join(model.name)).map_err(err)?;
            Ok(json!({"present": false}))
        }
        "model-write" => {
            let generation = field(req, "generation")?;
            let offset = number(req, "offset")?;
            let bytes: Vec<u8> = serde_json::from_value(req["bytes"].clone()).map_err(err)?;
            if offset.checked_add(bytes.len() as u64).map_or(true, |end| end > model.bytes) {
                return Err("Shared model write outside declared byte length".into());
            }
            let staged = model_stage(primary, &model, generation).join(model.name);
            let mut f = fs::OpenOptions::new().write(true).open(staged).map_err(err)?;
            if f.metadata().map_err(err)?.len() != offset { return Err("Shared model write offset mismatch".into()); }
            f.seek(SeekFrom::Start(offset)).map_err(err)?;
            f.write_all(&bytes).map_err(err)?;
            Ok(json!({}))
        }
        "model-finish" => {
            let generation = field(req, "generation")?;
            let staged = model_stage(primary, &model, generation).join(model.name);
            let (hash, len) = sha256(&staged)?;
            if hash != model.sha || len != model.bytes {
                return Err("Shared model integrity verification failed".into());
            }
            fs::OpenOptions::new().write(true).open(&staged).map_err(err)?.sync_all().map_err(err)?;
            if let Some(root) = model_existing(&roots, &model, true) {
                model_index(root, &model, generation)?;
                // The only removed file is our redundant, unpublished temporary
                // copy; never delete an existing published model or legacy asset.
                fs::remove_file(&staged).map_err(err)?;
                return Ok(json!({"present": true}));
            }
            let _lock = ModelPublishLock::acquire(primary, &model, generation)?;
            if let Some(root) = model_existing(&roots, &model, true) {
                model_index(root, &model, generation)?;
                fs::remove_file(&staged).map_err(err)?;
                return Ok(json!({"present": true}));
            }
            let dir = model_digest_dir(primary, &model);
            fs::create_dir_all(&dir).map_err(err)?;
            let target = dir.join(model.name);
            // Preserve a corrupt or unfinished prior generation rather than
            // dropping it. The digest folder is not marked complete until
            // verified bytes and provenance are in place.
            if dir.join(".complete").exists() {
                fs::rename(dir.join(".complete"), dir.join(format!(".complete.{generation}.previous"))).map_err(err)?;
            }
            if target.exists() {
                fs::rename(&target, dir.join(format!("{}.{}.previous", model.name, generation))).map_err(err)?;
            }
            fs::rename(&staged, &target).map_err(err)?;
            let meta = json!({
                "bytes": model.bytes, "fileName": model.name,
                "completeAt": std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_millis() as u64
            });
            write_atomic(&dir.join("meta.json"), &serde_json::to_vec_pretty(&meta).map_err(err)?, generation)?;
            write_atomic(&dir.join(".complete"), b"1", generation)?;
            model_index(primary, &model, generation)?;
            Ok(json!({"present": true}))
        }
        _ => Err("Unknown shared model operation".into()),
    }
}

#[tauri::command]
pub async fn shared_asset_command(app: AppHandle, request: Value) -> Result<Value,String> {
    let (op,bucket,asset)=validate(&request)?;
    #[cfg(target_os = "android")]
    {
        let handle=app.state::<AndroidSharedAssets<tauri::Wry>>();
        let result:Value=handle.0.run_mobile_plugin("operate",&request).map_err(err)?;
        if result.get("fallback").and_then(Value::as_bool)!=Some(true) { return Ok(result); }
    }
    local(&app,&request,op,bucket,asset)
}

