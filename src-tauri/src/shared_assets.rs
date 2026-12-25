//! Shared public assets: verified immutable generations, common desktop root
//! and a persisted Android SAF document tree. No IDB on native shells.
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{fs, io::{Read, Seek, SeekFrom, Write}, path::{Path, PathBuf}};
use tauri::{AppHandle, Manager, Runtime, plugin::TauriPlugin};

const CHUNK: u64 = 256 * 1024;
/// L.47.11: the largest step of a streamed model write, per platform.
#[cfg(not(target_os = "android"))]
const RAW_STEP: usize = 4_194_304;
const BASE64_STEP: usize = 1_048_576;
const BASE64_STEP_CHARS: usize = 1_398_104;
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
    if matches!(op,"begin"|"write"|"finish"|"read"|"unpublish"|"model-begin"|"model-write"|"model-finish"|"model-copy") {
        let generation = field(req,"generation")?;
        if !valid_generation(generation) { return Err("Invalid shared asset generation".into()); }
    }
    if op == "model-write" && req.get("base64").is_some() {
        // L.47.11 (Android): one step of at most 1,048,576 bytes as standard base64.
        let text = req.get("base64").and_then(Value::as_str).ok_or("Invalid shared asset write chunk")?;
        if text.len() > BASE64_STEP_CHARS { return Err("Invalid shared asset write chunk".into()); }
        number(req,"offset")?;
    } else if matches!(op, "write"|"model-write") {
        let bytes = req.get("bytes").and_then(Value::as_array).ok_or("Missing shared asset bytes")?;
        if bytes.len() as u64 > CHUNK || bytes.iter().any(|b| b.as_u64().map_or(true, |n| n > 255)) {
            return Err("Invalid shared asset write chunk".into());
        }
        number(req,"offset")?;
    }
    if matches!(op, "read"|"model-read") && number(req,"size")? > CHUNK { return Err("Shared asset read chunk too large".into()); }
    if op.starts_with("model-") { model_spec(req, bucket, asset)?; }
    // L.49: the only scope is the application's own store, asked for by name.
    if req.get("scope").is_some_and(|scope| scope.as_str() != Some("private")) {
        return Err("Invalid shared asset scope".into());
    }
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
        return Ok(with_shared_root(json!({
            "mode":if cfg!(mobile) {"app-private-fallback"} else {"desktop-org-shared"},
            "path":root[0].join("models").join("sha256").join(asset).to_string_lossy()
        }), &root[0]));
    }
    let dir=dir(app,bucket,asset)?;
    match op {
        "location"|"choose"=>Ok(with_shared_root(json!({
            "mode":if cfg!(mobile) {"app-private-fallback"} else {"desktop-org-shared"},
            "path":dir.to_string_lossy()
        }), &model_roots(app)?[0])),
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

// L.49.8 S17 (desktop): the shared folder and whether a download could be saved in it.
// On mobile the root is the application's own store and nothing is added.
fn with_shared_root(mut reply: Value, root: &Path) -> Value {
    if cfg!(not(mobile)) {
        // Proven by writing: a download is first written under models/staging,
        // so a file is made there and taken away again. Only this probe is removed.
        let staging = root.join("models").join("staging");
        let probe = staging.join(format!(".sancti-write-probe-{}", std::process::id()));
        let writable = fs::create_dir_all(&staging).is_ok()
            // The root too: publication makes `locks` and digest folders directly under it.
            && fs::metadata(root).is_ok_and(|m| !m.permissions().readonly())
            && fs::OpenOptions::new().write(true).create(true).truncate(true).open(&probe).is_ok();
        let _ = fs::remove_file(&probe);
        reply["sharedRoot"] = json!(root.to_string_lossy());
        reply["writable"] = json!(writable);
    }
    reply
}

/// The result of the one verified lookup (L.49.6).
struct Located {
    /// The model file that carries the `.complete` marker and matches the pinned size and SHA-256.
    path: Option<PathBuf>,
    /// No verified copy was found and a marked-complete copy failed its check.
    damaged: bool,
}

// A same-size file beside a `.complete` marker; used only to keep reading a
// file that `locate_model` has already verified in full.
fn model_marked(root: &Path, model: &ModelSpec<'_>) -> bool {
    let dir = model_digest_dir(root, model);
    dir.join(".complete").is_file()
        && fs::metadata(dir.join(model.name)).is_ok_and(|m| m.is_file() && m.len() == model.bytes)
}

/// The only verified lookup (L.49.4 step 2, L.49.6): the roots in order, the
/// first file that sits beside a `.complete` marker and whose size and SHA-256
/// equal the pinned values. Names, `meta.json` and the `hf` index prove nothing.
fn locate_model(roots: &[PathBuf], model: &ModelSpec<'_>) -> Located {
    let mut damaged = false;
    for root in roots {
        let dir = model_digest_dir(root, model);
        if !dir.join(".complete").is_file() { continue; }
        let path = dir.join(model.name);
        let same_size = fs::metadata(&path).is_ok_and(|m| m.is_file() && m.len() == model.bytes);
        if same_size && sha256(&path).is_ok_and(|(hash, size)| hash == model.sha && size == model.bytes) {
            return Located { path: Some(path), damaged: false };
        }
        damaged = true;
    }
    Located { path: None, damaged }
}

// The root that holds a verified file: <root>/models/sha256/<sha>/<name>.
fn root_of(path: &Path) -> Option<&Path> { path.ancestors().nth(4) }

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

/// L.47.11: one step of a model file, appended to its staged file. The step must
/// begin where the file ends and may not pass the declared byte count.
fn append_step(path: &Path, declared: u64, offset: u64, bytes: &[u8]) -> Result<(), String> {
    if offset.checked_add(bytes.len() as u64).map_or(true, |end| end > declared) {
        return Err("Shared model write outside declared byte length".into());
    }
    let mut f = fs::OpenOptions::new().write(true).open(path).map_err(err)?;
    if f.metadata().map_err(err)?.len() != offset { return Err("Shared model write offset mismatch".into()); }
    f.seek(SeekFrom::Start(offset)).map_err(err)?;
    f.write_all(bytes).map_err(err)
}

// L.47.11 (desktop): the staged file and declared size of each download being
// written, by generation, from `model-begin` to `model-finish`.
#[cfg(not(target_os = "android"))]
fn write_sessions() -> &'static std::sync::Mutex<std::collections::HashMap<String, (PathBuf, u64)>> {
    static SESSIONS: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<String, (PathBuf, u64)>>> = std::sync::OnceLock::new();
    SESSIONS.get_or_init(Default::default)
}

/// L.47.11 (desktop): one step of a model file as a raw body of at most
/// 4,194,304 bytes; `x-sm-generation` names the download begun by
/// `model-begin` and `x-sm-offset` where the step begins.
#[tauri::command]
pub async fn shared_model_write(request: tauri::ipc::Request<'_>) -> Result<(), String> {
    #[cfg(target_os = "android")]
    { let _ = request; Err("Not used on Android".into()) }
    #[cfg(not(target_os = "android"))]
    {
        let bytes = match request.body() {
            tauri::ipc::InvokeBody::Raw(bytes) if !bytes.is_empty() && bytes.len() <= RAW_STEP => bytes.clone(),
            _ => return Err("Invalid shared model write chunk".into()),
        };
        let header = |name: &str| request.headers().get(name).and_then(|value| value.to_str().ok()).map(str::to_owned);
        let generation = header("x-sm-generation").filter(|g| valid_generation(g)).ok_or("Invalid shared asset generation")?;
        let offset = header("x-sm-offset").and_then(|text| text.parse::<u64>().ok()).ok_or("Missing offset")?;
        let (staged, declared) = write_sessions().lock().map_err(err)?.get(&generation).cloned()
            .ok_or("Unknown shared model write session")?;
        tauri::async_runtime::spawn_blocking(move || append_step(&staged, declared, offset, &bytes)).await.map_err(err)?
    }
}

/// The one verified lookup (L.49.6), for the native voice engine (L.47.3):
/// the path of the file that matches the pinned size and SHA-256, if any.
pub(crate) fn verified_model_path(app: &AppHandle, model: &Value) -> Result<Option<PathBuf>, String> {
    let sha = field(model, "sha256")?;
    let request = json!({"op": "model-meta", "bucket": "models", "assetId": sha, "model": model});
    let (_, bucket, asset) = validate(&request)?;
    let spec = model_spec(&request, bucket, asset)?;
    Ok(locate_model(&model_roots(app)?, &spec).path)
}

fn local_model(app: &AppHandle, req: &Value, op: &str, bucket: &str, asset: &str) -> Result<Value, String> {
    let model = model_spec(req, bucket, asset)?;
    let roots = model_roots(app)?;
    model_operation(&roots, &model, req, op, std::time::Duration::from_secs(2))
}

// A verified copy already exists (ours or a sibling app's): add the index line
// beside it and drop only our own unpublished staging file.
fn adopt_existing(found: &Path, model: &ModelSpec<'_>, generation: &str, staged: &Path) -> Result<Value, String> {
    let root = root_of(found).ok_or("Shared model path has no registry root")?;
    model_index(root, model, generation)?;
    // The only removed file is our redundant, unpublished temporary copy;
    // never delete an existing published model or legacy asset.
    fs::remove_file(staged).map_err(err)?;
    Ok(json!({"present": true}))
}

fn model_operation(roots: &[PathBuf], model: &ModelSpec<'_>, req: &Value, op: &str, lock_wait: std::time::Duration) -> Result<Value, String> {
    let primary = &roots[0];
    let key = (model.sha.to_owned(), model.name.to_owned());
    match op {
        "model-meta" => {
            let found = locate_model(roots, model);
            let mut routes = model_read_routes().lock().map_err(err)?;
            match found.path.as_deref().and_then(root_of) {
                Some(root) => { routes.insert(key, root.to_path_buf()); }
                None => { routes.remove(&key); }
            }
            Ok(json!({"present": found.path.is_some(), "damaged": found.damaged}))
        }
        "model-read" => {
            let preferred = model_read_routes().lock().map_err(err)?.get(&key).cloned();
            let file = match preferred.filter(|root| model_marked(root, model)) {
                Some(root) => model_digest_dir(&root, model).join(model.name),
                None => locate_model(roots, model).path.ok_or("Verified shared model is missing")?,
            };
            let offset = number(req, "offset")?;
            let size = number(req, "size")?;
            if offset.checked_add(size).map_or(true, |n| n > model.bytes) {
                return Err("Shared model read outside declared byte length".into());
            }
            // model-meta verifies entire artifact; frontend verifies assembled
            // bytes too. Avoid rehashing a whole model on every bounded read.
            let mut f = fs::File::open(file).map_err(err)?;
            f.seek(SeekFrom::Start(offset)).map_err(err)?;
            let mut bytes = vec![0; size as usize];
            f.read_exact(&mut bytes).map_err(err)?;
            Ok(json!({"bytes": bytes}))
        }
        "model-begin" => {
            if locate_model(roots, model).path.is_some() {
                return Ok(json!({"present": true}));
            }
            let generation = field(req, "generation")?;
            let dir = model_stage(primary, model, generation);
            fs::create_dir_all(&dir).map_err(err)?;
            let staged = dir.join(model.name);
            fs::OpenOptions::new().write(true).create_new(true).open(&staged).map_err(err)?;
            #[cfg(not(target_os = "android"))]
            write_sessions().lock().map_err(err)?.insert(generation.to_owned(), (staged, model.bytes));
            Ok(json!({"present": false}))
        }
        "model-write" => {
            let generation = field(req, "generation")?;
            let offset = number(req, "offset")?;
            let bytes: Vec<u8> = match req.get("base64").and_then(Value::as_str) {
                Some(text) => {
                    use base64::Engine;
                    let bytes = base64::engine::general_purpose::STANDARD.decode(text).map_err(|_| "Invalid shared asset write chunk")?;
                    if bytes.len() > BASE64_STEP { return Err("Invalid shared asset write chunk".into()); }
                    bytes
                }
                None => serde_json::from_value(req["bytes"].clone()).map_err(err)?,
            };
            append_step(&model_stage(primary, model, generation).join(model.name), model.bytes, offset, &bytes)?;
            Ok(json!({}))
        }
        "model-finish" => {
            let generation = field(req, "generation")?;
            #[cfg(not(target_os = "android"))]
            write_sessions().lock().map_err(err)?.remove(generation);
            let staged = model_stage(primary, model, generation).join(model.name);
            let (hash, len) = sha256(&staged)?;
            if hash != model.sha || len != model.bytes {
                // L.47.11: a file that fails the check is discarded. Only this
                // download's own staged directory goes; nothing published is touched.
                let _ = fs::remove_dir_all(model_stage(primary, model, generation));
                return Err("Shared model integrity verification failed".into());
            }
            fs::OpenOptions::new().write(true).open(&staged).map_err(err)?.sync_all().map_err(err)?;
            if let Some(found) = locate_model(roots, model).path {
                return adopt_existing(&found, model, generation, &staged);
            }
            // L.49.9: only publication is guarded. When another app holds the
            // lock, wait two seconds, look again for its verified copy and use
            // it; after thirty waits the lock is reported as stuck.
            let mut waits = 0;
            let _lock = loop {
                match ModelPublishLock::acquire(primary, model, generation) {
                    Ok(lock) => break lock,
                    Err(e) if e.starts_with("shared_model_busy") => {
                        if waits == 30 {
                            return Err("shared_model_lock_stuck: another app has held the publication lock for a minute".into());
                        }
                        waits += 1;
                        std::thread::sleep(lock_wait);
                        if let Some(found) = locate_model(roots, model).path {
                            return adopt_existing(&found, model, generation, &staged);
                        }
                    }
                    Err(e) => return Err(e),
                }
            };
            if let Some(found) = locate_model(roots, model).path {
                return adopt_existing(&found, model, generation, &staged);
            }
            let dir = model_digest_dir(primary, model);
            fs::create_dir_all(&dir).map_err(err)?;
            let target = dir.join(model.name);
            // L.49.6: a damaged or unfinished prior copy is replaced, never
            // deleted: it is renamed aside, and the digest folder is not marked
            // complete until verified bytes and provenance are in place.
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
            model_index(primary, model, generation)?;
            Ok(json!({"present": true}))
        }
        _ => Err("Unknown shared model operation".into()),
    }
}

// L.49.4 step 2(c): the application's own store. Desktop has none, so a
// private lookup finds nothing there and a private write is refused.
#[cfg(not(mobile))]
fn no_private_store(op: &str) -> Result<Value, String> {
    match op {
        "model-meta" => Ok(json!({"present": false, "damaged": false})),
        "meta" => Ok(json!({"record": null})),
        _ => Err("No app-private store on this platform".into()),
    }
}

/// L.63.1: the request the Android plugin gets for `model-copy`: its `path` is
/// the verified copy in the application's own store, whatever the page sent.
#[cfg(any(target_os = "android", test))]
fn with_private_copy(roots: &[PathBuf], mut request: Value) -> Result<Value, String> {
    let (_, bucket, asset) = validate(&request)?;
    let spec = model_spec(&request, bucket, asset)?;
    let found = locate_model(roots, &spec).path.ok_or("Verified private model is missing")?;
    request["path"] = json!(found.to_str().ok_or("Invalid private model path")?);
    Ok(request)
}

#[tauri::command]
pub async fn shared_asset_command(app: AppHandle, request: Value) -> Result<Value,String> {
    let (op,_,_)=validate(&request)?;
    #[cfg(not(mobile))]
    if request.get("scope").is_some() || op == "model-copy" { return no_private_store(op); }
    // L.63.2: the hashing and the wait for the copy are both long, so neither holds a runtime
    // thread. The plugin's answer, the loss of the folder included, is returned unchanged.
    #[cfg(target_os = "android")]
    if op == "model-copy" {
        return tauri::async_runtime::spawn_blocking(move || {
            let request = with_private_copy(&model_roots(&app)?, request)?;
            app.state::<AndroidSharedAssets<tauri::Wry>>().0.run_mobile_plugin::<Value>("operate", &request).map_err(err)
        }).await.map_err(err)?;
    }
    // Android: the plugin answers from the chosen folder. `fallback` hands the
    // request to the application's own store; `lost` (L.49.4) means a chosen
    // folder can no longer be used, and any other reply is returned unchanged.
    #[allow(unused_mut)]
    let mut lost=false;
    #[cfg(target_os = "android")]
    {
        let handle=app.state::<AndroidSharedAssets<tauri::Wry>>();
        let result:Value=handle.0.run_mobile_plugin("operate",&request).map_err(err)?;
        if result.get("fallback").and_then(Value::as_bool)!=Some(true) { return Ok(result); }
        lost=result.get("lost").and_then(Value::as_bool)==Some(true);
    }
    let located=op=="location";
    // Hashing a model and the two-second lock waits of L.49.9 must not hold a runtime thread.
    let mut reply=tauri::async_runtime::spawn_blocking(move || {
        let (op,bucket,asset)=validate(&request)?;
        local(&app,&request,op,bucket,asset)
    }).await.map_err(err)??;
    if lost && located { reply["lost"]=json!(true); }
    Ok(reply)
}


#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    const GENERATION: &str = "0000001766592000-0123456789abcdef0123456789abcdef";
    const OTHER_GENERATION: &str = "0000001766592001-fedcba9876543210fedcba9876543210";
    const BYTES: &[u8] = b"the pinned model bytes";

    fn scratch(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("sancti-l49-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }
    fn digest(bytes: &[u8]) -> String { format!("{:x}", Sha256::digest(bytes)) }
    fn request(sha: &str, extra: Value) -> Value {
        let mut req = json!({
            "bucket": "models", "assetId": sha, "generation": GENERATION,
            "model": {"repo": "owner/repo", "path": "onnx/model.bin", "sha256": sha, "byteLength": BYTES.len()}
        });
        for (key, value) in extra.as_object().unwrap() { req[key] = value.clone(); }
        req
    }
    fn place(root: &Path, sha: &str, bytes: &[u8], complete: bool) {
        let dir = root.join("models").join("sha256").join(sha);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("model.bin"), bytes).unwrap();
        if complete { fs::write(dir.join(".complete"), b"1").unwrap(); }
    }
    fn run(roots: &[PathBuf], req: &Value, op: &str) -> Result<Value, String> {
        let model = model_spec(req, "models", req["assetId"].as_str().unwrap())?;
        model_operation(roots, &model, req, op, Duration::from_millis(1))
    }
    fn publish(roots: &[PathBuf], sha: &str) -> Result<Value, String> {
        let req = request(sha, json!({"offset": 0, "bytes": BYTES}));
        run(roots, &req, "model-begin")?;
        run(roots, &req, "model-write")?;
        run(roots, &req, "model-finish")
    }

    #[test]
    fn a_copy_is_used_only_with_its_marker_size_and_digest() {
        let sha = digest(BYTES);
        let req = request(&sha, json!({}));
        let model = model_spec(&req, "models", &sha).unwrap();

        // No marker: a download still running in another app, or one that died. Not found, not damaged.
        let unfinished = scratch("unfinished");
        place(&unfinished, &sha, BYTES, false);
        let found = locate_model(&[unfinished.clone()], &model);
        assert!(found.path.is_none() && !found.damaged);

        // Marked complete but truncated, and marked complete with the right size and the wrong content.
        let truncated = scratch("truncated");
        place(&truncated, &sha, &BYTES[..4], true);
        let found = locate_model(&[truncated.clone()], &model);
        assert!(found.path.is_none() && found.damaged);
        let altered = scratch("altered");
        place(&altered, &sha, &vec![b'A'; BYTES.len()], true);
        let found = locate_model(&[altered.clone()], &model);
        assert!(found.path.is_none() && found.damaged);

        // A verified copy in a later root is used, and the damaged one before it is not reported.
        let good = scratch("good");
        place(&good, &sha, BYTES, true);
        let found = locate_model(&[altered.clone(), good.clone()], &model);
        assert_eq!(found.path.as_deref(), Some(good.join("models").join("sha256").join(&sha).join("model.bin").as_path()));
        assert!(!found.damaged);
        assert_eq!(root_of(found.path.as_deref().unwrap()), Some(good.as_path()));

        assert_eq!(run(&[truncated.clone()], &req, "model-meta").unwrap(), json!({"present": false, "damaged": true}));
        assert_eq!(run(&[unfinished.clone()], &req, "model-meta").unwrap(), json!({"present": false, "damaged": false}));
        assert_eq!(run(&[altered.clone(), good.clone()], &req, "model-meta").unwrap(), json!({"present": true, "damaged": false}));
        for dir in [unfinished, truncated, altered, good] { let _ = fs::remove_dir_all(dir); }
    }

    #[test]
    fn a_download_is_published_with_the_marker_last_and_read_back() {
        let sha = digest(BYTES);
        let root = scratch("publish");
        let roots = [root.clone()];
        assert_eq!(publish(&roots, &sha).unwrap(), json!({"present": true}));
        let dir = root.join("models").join("sha256").join(&sha);
        assert_eq!(fs::read(dir.join("model.bin")).unwrap(), BYTES);
        assert!(dir.join("meta.json").is_file() && dir.join(".complete").is_file());
        let index: Value = serde_json::from_slice(&fs::read(root.join("models").join("hf").join("owner__repo.json")).unwrap()).unwrap();
        assert_eq!(index["files"]["onnx/model.bin"]["sha256"], json!(sha));
        assert!(!root.join("locks").join("owner_repo__onnx_model.bin.lock").exists(), "the lock is released");

        let req = request(&sha, json!({"offset": 4, "size": 6}));
        assert_eq!(run(&roots, &req, "model-meta").unwrap(), json!({"present": true, "damaged": false}));
        assert_eq!(run(&roots, &req, "model-read").unwrap(), json!({"bytes": &BYTES[4..10]}));
        // A second app that starts the same download is told the file is already there.
        assert_eq!(run(&roots, &request(&sha, json!({"generation": OTHER_GENERATION})), "model-begin").unwrap(), json!({"present": true}));

        // Bytes that are not the pinned ones are never published.
        let wrong = digest(b"some other model, same length.");
        let req = request(&wrong, json!({"offset": 0, "bytes": BYTES}));
        run(&roots, &req, "model-begin").unwrap();
        run(&roots, &req, "model-write").unwrap();
        assert_eq!(run(&roots, &req, "model-finish").unwrap_err(), "Shared model integrity verification failed");
        assert!(!root.join("models").join("sha256").join(&wrong).exists());
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn a_file_written_in_steps_is_published_only_when_it_is_the_pinned_one() {
        let sha = digest(BYTES);
        let steps = [&BYTES[..5], &BYTES[5..6], &BYTES[6..]];
        for (name, altered) in [("steps", false), ("steps-altered", true)] {
            let root = scratch(name);
            let roots = [root.clone()];
            let req = request(&sha, json!({}));
            let model = model_spec(&req, "models", &sha).unwrap();
            run(&roots, &req, "model-begin").unwrap();
            let staged = model_stage(&root, &model, GENERATION).join("model.bin");
            let mut offset = 0u64;
            for (index, step) in steps.iter().enumerate() {
                let mut bytes = step.to_vec();
                if altered && index == 1 { bytes[0] ^= 1; }
                append_step(&staged, BYTES.len() as u64, offset, &bytes).unwrap();
                offset += bytes.len() as u64;
            }
            // A step that does not begin where the file ends, and one past the declared size.
            assert_eq!(append_step(&staged, BYTES.len() as u64, 3, b"x").unwrap_err(), "Shared model write offset mismatch");
            assert_eq!(append_step(&staged, BYTES.len() as u64, offset, b"x").unwrap_err(), "Shared model write outside declared byte length");
            let finished = run(&roots, &req, "model-finish");
            if altered {
                assert_eq!(finished.unwrap_err(), "Shared model integrity verification failed");
                assert!(!root.join("models").join("sha256").join(&sha).exists());
                assert!(!model_stage(&root, &model, GENERATION).exists(), "the failed download is discarded");
            } else {
                assert_eq!(finished.unwrap(), json!({"present": true}));
                assert_eq!(fs::read(root.join("models").join("sha256").join(&sha).join("model.bin")).unwrap(), BYTES);
            }
            let _ = fs::remove_dir_all(root);
        }
        // The Android form of a step: standard base64, at most 1,048,576 bytes decoded.
        use base64::Engine;
        let root = scratch("steps-base64");
        let roots = [root.clone()];
        run(&roots, &request(&sha, json!({})), "model-begin").unwrap();
        let text = base64::engine::general_purpose::STANDARD.encode(BYTES);
        let req = request(&sha, json!({"op": "model-write", "offset": 0, "base64": text}));
        assert!(validate(&req).is_ok());
        run(&roots, &req, "model-write").unwrap();
        assert_eq!(run(&roots, &req, "model-finish").unwrap(), json!({"present": true}));
        let long = request(&sha, json!({"op": "model-write", "offset": 0, "base64": "A".repeat(BASE64_STEP_CHARS + 4)}));
        assert_eq!(validate(&long).unwrap_err(), "Invalid shared asset write chunk");
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn a_damaged_copy_is_replaced_and_nothing_is_deleted() {
        let sha = digest(BYTES);
        let root = scratch("replace");
        place(&root, &sha, &BYTES[..4], true);
        assert_eq!(publish(&[root.clone()], &sha).unwrap(), json!({"present": true}));
        let dir = root.join("models").join("sha256").join(&sha);
        assert_eq!(fs::read(dir.join("model.bin")).unwrap(), BYTES);
        assert_eq!(fs::read(dir.join(format!("model.bin.{GENERATION}.previous"))).unwrap(), &BYTES[..4]);
        assert!(dir.join(format!(".complete.{GENERATION}.previous")).is_file());
        assert_eq!(run(&[root.clone()], &request(&sha, json!({})), "model-meta").unwrap(), json!({"present": true, "damaged": false}));
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn a_held_lock_is_waited_for_then_reported_and_another_apps_copy_is_adopted() {
        let sha = digest(BYTES);
        let req = request(&sha, json!({"offset": 0, "bytes": BYTES}));
        let lock = |root: &Path| {
            fs::create_dir_all(root.join("locks")).unwrap();
            let path = root.join("locks").join("owner_repo__onnx_model.bin.lock");
            fs::write(&path, b"enzime-1-other").unwrap();
            path
        };

        // Another app holds the lock and never finishes: thirty waits, then the stuck report. Its lock is left alone.
        let stuck = scratch("stuck");
        let held = lock(&stuck);
        run(&[stuck.clone()], &req, "model-begin").unwrap();
        run(&[stuck.clone()], &req, "model-write").unwrap();
        assert_eq!(run(&[stuck.clone()], &req, "model-finish").unwrap_err(),
            "shared_model_lock_stuck: another app has held the publication lock for a minute");
        assert_eq!(fs::read(&held).unwrap(), b"enzime-1-other");
        assert!(!stuck.join("models").join("sha256").join(&sha).join(".complete").exists());

        // Another app holds the lock and publishes while we wait: its verified copy is used, ours is dropped.
        let shared = scratch("adopt");
        let held = lock(&shared);
        run(&[shared.clone()], &req, "model-begin").unwrap();
        run(&[shared.clone()], &req, "model-write").unwrap();
        let (their_root, their_sha) = (shared.clone(), sha.clone());
        let other = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(20));
            place(&their_root, &their_sha, BYTES, true);
        });
        let model = model_spec(&req, "models", &sha).unwrap();
        let reply = model_operation(&[shared.clone()], &model, &req, "model-finish", Duration::from_millis(15));
        other.join().unwrap();
        assert_eq!(reply.unwrap(), json!({"present": true}));
        assert!(!model_stage(&shared, &model, GENERATION).join("model.bin").exists(), "our unpublished copy is dropped");
        assert_eq!(fs::read(&held).unwrap(), b"enzime-1-other");
        for dir in [stuck, shared] { let _ = fs::remove_dir_all(dir); }
    }

    #[test]
    fn a_kept_voice_is_copied_from_the_verified_private_file_and_from_no_path_the_page_names() {
        let sha = digest(BYTES);
        let asked = request(&sha, json!({"op": "model-copy", "path": "/etc/passwd"}));
        let good = scratch("copy");
        place(&good, &sha, BYTES, true);
        let sent = with_private_copy(&[good.clone()], asked.clone()).unwrap();
        assert_eq!(sent["path"], json!(good.join("models").join("sha256").join(&sha).join("model.bin").to_str().unwrap()));
        assert_eq!(sent["generation"], json!(GENERATION));

        // The right size with other content, a copy without its marker, and none at all.
        let altered = scratch("copy-altered");
        place(&altered, &sha, &vec![b'A'; BYTES.len()], true);
        let unfinished = scratch("copy-unfinished");
        place(&unfinished, &sha, BYTES, false);
        let empty = scratch("copy-empty");
        for root in [&altered, &unfinished, &empty] {
            assert_eq!(with_private_copy(&[root.clone()], asked.clone()).unwrap_err(), "Verified private model is missing");
        }

        let mut bare = asked;
        bare.as_object_mut().unwrap().remove("generation");
        assert_eq!(validate(&bare).unwrap_err(), "Missing generation");
        #[cfg(not(mobile))]
        assert_eq!(no_private_store("model-copy").unwrap_err(), "No app-private store on this platform");
        for dir in [good, altered, unfinished, empty] { let _ = fs::remove_dir_all(dir); }
    }

    #[test]
    fn the_only_scope_is_private_and_desktop_has_no_private_store() {
        let sha = digest(BYTES);
        let mut req = request(&sha, json!({"op": "model-meta", "scope": "private"}));
        assert!(validate(&req).is_ok());
        req["scope"] = json!("shared");
        assert_eq!(validate(&req).unwrap_err(), "Invalid shared asset scope");
        req["scope"] = json!(true);
        assert_eq!(validate(&req).unwrap_err(), "Invalid shared asset scope");
        #[cfg(not(mobile))]
        {
            assert_eq!(no_private_store("model-meta").unwrap(), json!({"present": false, "damaged": false}));
            assert_eq!(no_private_store("meta").unwrap(), json!({"record": null}));
            assert_eq!(no_private_store("model-begin").unwrap_err(), "No app-private store on this platform");
            let root = scratch("root");
            let reply = with_shared_root(json!({"mode": "desktop-org-shared"}), &root);
            assert_eq!(reply["sharedRoot"], json!(root.to_string_lossy()));
            assert_eq!(reply["writable"], json!(true));
            assert!(fs::read_dir(root.join("models").join("staging")).unwrap().next().is_none(), "the probe is removed");
            // A staging path that cannot hold a file is reported, although the root itself is writable.
            let blocked = scratch("blocked");
            fs::create_dir_all(blocked.join("models")).unwrap();
            fs::write(blocked.join("models").join("staging"), b"not a folder").unwrap();
            assert_eq!(with_shared_root(json!({}), &blocked)["writable"], json!(false));
            let _ = fs::remove_dir_all(blocked);
            // A read-only root is reported although its existing staging folder still takes files.
            let frozen = scratch("frozen");
            fs::create_dir_all(frozen.join("models").join("staging")).unwrap();
            let mut mode = fs::metadata(&frozen).unwrap().permissions();
            mode.set_readonly(true);
            fs::set_permissions(&frozen, mode.clone()).unwrap();
            assert_eq!(with_shared_root(json!({}), &frozen)["writable"], json!(false));
            #[allow(clippy::permissions_set_readonly_false)]
            mode.set_readonly(false);
            fs::set_permissions(&frozen, mode).unwrap();
            let _ = fs::remove_dir_all(frozen);
            let _ = fs::remove_dir_all(root);
        }
    }
}
