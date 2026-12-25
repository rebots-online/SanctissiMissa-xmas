package mba.robin.helloword

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.DocumentsContract
import androidx.activity.result.ActivityResult
import app.tauri.annotation.ActivityCallback
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Executors

@InvokeArg
class SharedAssetsArgs {
    var op: String = ""
    var bucket: String = ""
    var assetId: String = ""
    var generation: String = ""
    var offset: Long = 0
    var size: Int = 0
    var bytes: List<Int> = emptyList()
    /** DOCS/ARCHITECTURE.md L.47.11: one step of a model file, at most 1,048,576 bytes, as standard base64. */
    var base64: String = ""
    var descriptor: Map<String, Any> = emptyMap()
    var model: Map<String, Any> = emptyMap()
    /** DOCS/ARCHITECTURE.md L.49: empty, or "private" for the application's own store. */
    var scope: String = ""
    /** DOCS/ARCHITECTURE.md L.63: the verified file in the application's own store; set by Rust, never by the page. */
    var path: String = ""
}

/** Public mba.robin data is shared only through a genuine persisted SAF grant. */
@TauriPlugin
class SharedAssetsPlugin(private val activity: Activity) : Plugin(activity) {
    private val resolver = activity.contentResolver
    private val preferences = activity.getSharedPreferences("mba.robin.shared-assets", Activity.MODE_PRIVATE)
    private val executor = Executors.newSingleThreadExecutor()
    /** L.63.2: held while model folders are made, a finished copy is looked for, a file is published or the index is written. */
    private val publishLock = Any()
    /** L.63.2: the requests waiting for each running copy, by folder and SHA-256. */
    private val copies = HashMap<String, MutableList<Invoke>>()
    /** L.63.4: one fixed name, so that the next try finds what a stopped app left behind. */
    private val copyPart = "mba.robin.helloword.copy.part"
    private val columns = arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME)
    private val directoryMime = DocumentsContract.Document.MIME_TYPE_DIR
    private val grantFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION

    companion object {
        @Volatile private var instance: SharedAssetsPlugin? = null

        /**
         * L.47.3: the model file in the chosen shared folder, opened for reading, after
         * the one verified lookup of L.49.6 (marker, pinned size and SHA-256). Null when
         * no usable folder is saved or the folder holds no verified copy.
         */
        @Suppress("UNUSED_PARAMETER")
        fun openVerifiedModel(activity: Activity, model: Map<String, Any>): ParcelFileDescriptor? =
            instance?.openVerified(model)
    }

    init { instance = this }

    private fun openVerified(model: Map<String, Any>): ParcelFileDescriptor? {
        val tree = savedTree() ?: return null
        if (!usable(tree)) return null
        val args = SharedAssetsArgs()
        args.op = "model-meta"
        args.bucket = "models"
        args.assetId = model["sha256"] as? String ?: return null
        args.model = model
        val spec = modelSpec(args)
        val file = locateModel(tree, modelDirectory(tree, spec, false), spec, true).file ?: return null
        return resolver.openFileDescriptor(file, "r")
    }

    /** The folder the listener once chose, whether or not it can still be used. */
    private fun savedTree(): Uri? = preferences.getString("tree-uri", null)?.let { Uri.parse(it) }

    // L.49.4: a saved folder is usable while the app still holds its kept read
    // and write permission and its root still answers with the name mba.robin.
    // Any failure while asking counts as not usable.
    private fun usable(tree: Uri): Boolean = try {
        resolver.persistedUriPermissions.any { it.uri == tree && it.isReadPermission && it.isWritePermission } &&
            name(root(tree))?.equals("mba.robin", ignoreCase = true) == true
    } catch (_: Exception) { false }

    // A folder was chosen once and can no longer be used. `location` is still
    // answered by the application's own store, with the loss reported beside it;
    // every other operation reads and writes nothing anywhere.
    private fun lostReply(args: SharedAssetsArgs): JSObject {
        val response = JSObject()
        response.put("lost", true)
        if (args.op == "location") response.put("fallback", true)
        return response
    }

    private fun root(tree: Uri): Uri =
        DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))

    private fun name(document: Uri): String? =
        resolver.query(document, arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME), null, null, null)?.use {
            if (it.moveToFirst()) it.getString(0) else null
        }

    private fun children(tree: Uri, parent: Uri): List<Pair<String, Uri>> {
        val childUri = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getDocumentId(parent))
        val result = mutableListOf<Pair<String, Uri>>()
        resolver.query(childUri, columns, null, null, null)?.use { cursor ->
            while (cursor.moveToNext()) {
                result.add(cursor.getString(1) to DocumentsContract.buildDocumentUriUsingTree(tree, cursor.getString(0)))
            }
        } ?: throw IllegalStateException("Cannot list selected shared folder")
        return result
    }

    private fun child(tree: Uri, parent: Uri, childName: String): Uri? =
        children(tree, parent).firstOrNull { it.first == childName }?.second

    private fun create(parent: Uri, mime: String, childName: String): Uri {
        val uri = DocumentsContract.createDocument(resolver, parent, mime, childName)
            ?: throw IllegalStateException("Cannot create " + childName)
        require(name(uri) == childName) { "Shared folder provider changed the requested filename" }
        return uri
    }

    private fun folder(tree: Uri, parent: Uri, childName: String, make: Boolean): Uri? =
        child(tree, parent, childName) ?: if (make) create(parent, directoryMime, childName) else null

    private fun directory(tree: Uri, args: SharedAssetsArgs, make: Boolean): Uri? {
        val plane = folder(tree, root(tree), "shared-assets", make) ?: return null
        val bucket = folder(tree, plane, args.bucket, make) ?: return null
        return folder(tree, bucket, args.assetId, make)
    }

    private fun requireChild(tree: Uri, parent: Uri, file: String): Uri =
        child(tree, parent, file) ?: throw IllegalStateException("Shared asset generation unavailable")

    private fun digest(uri: Uri): Pair<String, Long> {
        val hash = MessageDigest.getInstance("SHA-256")
        var count = 0L
        val buffer = ByteArray(64 * 1024)
        resolver.openInputStream(uri)?.use { stream ->
            while (true) {
                val n = stream.read(buffer)
                if (n < 0) break
                hash.update(buffer, 0, n)
                count += n
            }
        } ?: throw IllegalStateException("Cannot open shared asset")
        return hash.digest().joinToString("") { "%02x".format(it.toInt() and 255) } to count
    }

    private fun rename(uri: Uri, target: String): Uri {
        val renamed = DocumentsContract.renameDocument(resolver, uri, target)
            ?: throw IllegalStateException("Shared provider does not support atomic publication")
        require(name(renamed) == target) { "Shared provider renamed file unexpectedly" }
        return renamed
    }

    private fun marker(tree: Uri, dir: Uri, generation: String, meta: JSONObject) {
        require(child(tree, dir, generation + ".json") == null) { "Duplicate generation" }
        val staged = create(dir, "application/octet-stream", generation + ".marker")
        val fd = resolver.openFileDescriptor(staged, "rw") ?: error("Cannot open publication marker")
        ParcelFileDescriptor.AutoCloseOutputStream(fd).use {
            it.write(meta.toString().toByteArray(Charsets.UTF_8))
            it.fd.sync()
        }
        rename(staged, generation + ".json")
    }

    private val generationPattern = Regex("^[0-9]{16}-[0-9a-fA-F]{32}$")
    private fun record(tree: Uri, dir: Uri, args: SharedAssetsArgs): JSONObject? {
        val markers = children(tree, dir).filter {
            it.first.endsWith(".json") && generationPattern.matches(it.first.removeSuffix(".json"))
        }.sortedByDescending { it.first }
        for ((filename, markerUri) in markers) {
            val generation = filename.removeSuffix(".json")
            try {
                val markerText = resolver.openInputStream(markerUri)?.bufferedReader()?.use { it.readText() } ?: continue
                val meta = JSONObject(markerText)
                if (meta.optBoolean("unpublished")) return null
                if (meta.optString("bucket") != args.bucket || meta.optString("assetId") != args.assetId) continue
                val dataUri = child(tree, dir, generation + ".bin") ?: continue
                val (actual, count) = digest(dataUri)
                if (actual == meta.optString("sha256") && count == meta.optLong("byteLength", -1)) {
                    return JSONObject().put("descriptor", meta).put("generation", generation)
                }
            } catch (_: java.io.IOException) { continue }
              catch (_: org.json.JSONException) { continue }
        }
        return null
    }

    @Command
    fun operate(invoke: Invoke) {
        val args = invoke.parseArgs(SharedAssetsArgs::class.java)
        if (args.op == "choose") {
            activity.runOnUiThread {
                try {
                    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                    intent.addFlags(grantFlags or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
                    // L.49.3: the organization folder on Android is Documents/mba.robin.
                    // Make it when the system lets this app do so, and open the picker on it;
                    // the listener still confirms the folder, which is what grants access.
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        try {
                            File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), "mba.robin").mkdirs()
                        } catch (_: Exception) { /* the listener can make it in the picker */ }
                    }
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        intent.putExtra(
                            DocumentsContract.EXTRA_INITIAL_URI,
                            DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:Documents/mba.robin")
                        )
                    }
                    startActivityForResult(invoke, intent, "folderPicked")
                } catch (e: Exception) { invoke.reject(e.message ?: "Cannot open Android folder picker") }
            }
            return
        }
        if (args.op == "model-copy") { startCopy(invoke, args); return }
        executor.execute {
            try {
                val saved = if (args.scope == "private") null else savedTree()
                if (saved == null) {
                    val response = JSObject(); response.put("fallback", true); invoke.resolve(response)
                } else if (!usable(saved)) {
                    invoke.resolve(lostReply(args))
                } else {
                    val reply = try { operation(saved, args) } catch (e: Exception) {
                        if (usable(saved)) throw e
                        lostReply(args)
                    }
                    invoke.resolve(reply)
                }
            } catch (e: Exception) { invoke.reject(e.message ?: "Shared asset operation failed") }
        }
    }

    @ActivityCallback
    fun folderPicked(invoke: Invoke, result: ActivityResult) {
        try {
            if (result.resultCode == Activity.RESULT_CANCELED) {
                val response = JSObject(); response.put("cancelled", true); invoke.resolve(response); return
            }
            require(result.resultCode == Activity.RESULT_OK) { "Android folder selection failed" }
            val intent = result.data ?: error("No folder returned")
            val uri = intent.data ?: error("No folder returned")
            require(name(root(uri))?.equals("mba.robin", ignoreCase = true) == true) {
                "That folder is not named mba.robin. Choose or make a folder named mba.robin."
            }
            val flags = intent.flags and grantFlags
            require(flags == grantFlags) { "Read and write access are both required" }
            resolver.takePersistableUriPermission(uri, flags)
            require(preferences.edit().putString("tree-uri", uri.toString()).commit()) { "Cannot save shared folder grant" }
            invoke.resolve(JSObject())
        } catch (e: Exception) { invoke.reject(e.message ?: "Cannot persist shared folder grant") }
    }


    // DOCS/ARCHITECTURE.md L.31: shared model files are addressed by immutable bytes,
    // using the same registry layout as every sibling app (not a speech-engine cache).
    private data class ModelSpec(val repo: String, val path: String, val sha256: String, val byteLength: Long) {
        val fileName: String get() = path.substringAfterLast('/')
        val indexName: String get() = repo.replace("/", "__") + ".json"
    }

    private fun modelSpec(args: SharedAssetsArgs): ModelSpec {
        val repo = args.model["repo"] as? String ?: error("Missing model repository")
        val path = args.model["path"] as? String ?: error("Missing model path")
        val sha = args.model["sha256"] as? String ?: error("Missing model digest")
        val rawLength = args.model["byteLength"] as? Number ?: error("Missing model byte count")
        val length = rawLength.toLong()
        val component = Regex("^[A-Za-z0-9][A-Za-z0-9._-]*$")
        val valid = { part: String -> component.matches(part) && part != "." && part != ".." }
        require(repo.split('/').size == 2 && repo.split('/').all(valid)) { "Invalid model repository" }
        require(path.isNotEmpty() && path.split('/').all(valid) &&
            path.substringAfterLast('/') !in setOf(".complete", "meta.json")) { "Invalid model path" }
        require(Regex("^[a-f0-9]{64}$").matches(sha) && args.bucket == "models" && args.assetId == sha) {
            "Invalid model digest"
        }
        require(length > 0 && length <= 9007199254740991L && rawLength.toDouble() == length.toDouble()) { "Invalid model byte count" }
        return ModelSpec(repo, path, sha, length)
    }

    private fun modelDirectory(tree: Uri, model: ModelSpec, make: Boolean): Uri? {
        val models = folder(tree, root(tree), "models", make) ?: return null
        val digests = folder(tree, models, "sha256", make) ?: return null
        return folder(tree, digests, model.sha256, make)
    }

    /** The result of the one verified lookup (L.49.6). */
    private data class Located(val file: Uri?, val damaged: Boolean)

    private fun size(uri: Uri): Long = resolver.openFileDescriptor(uri, "r")?.use { it.statSize } ?: -1L

    // The only lookup (L.49.4 step 2, L.49.6). No `.complete` marker: a download
    // still running in another app, or one that died; not found and not damaged.
    // With the marker, the file counts only when its size equals the pinned byte
    // count and, when verifyDigest, its SHA-256 equals the pinned value. The
    // pinned values come from the app's own list: meta.json proves nothing and is
    // not consulted. A provider that cannot report a size answers -1; the size
    // is then established by the digest pass, which counts the bytes it reads.
    private fun locateModel(tree: Uri, dir: Uri?, model: ModelSpec, verifyDigest: Boolean): Located {
        if (dir == null || child(tree, dir, ".complete") == null) return Located(null, false)
        val file = child(tree, dir, model.fileName) ?: return Located(null, true)
        return try {
            val length = size(file)
            if (length >= 0 && length != model.byteLength) return Located(null, true)
            if (verifyDigest) {
                val actual = digest(file)
                if (actual.first != model.sha256 || actual.second != model.byteLength) return Located(null, true)
            }
            Located(file, false)
        } catch (_: java.io.IOException) { Located(null, true) }
    }

    private fun writeDocument(parent: Uri, fileName: String, content: ByteArray): Uri {
        val uri = create(parent, "application/octet-stream", fileName)
        val fd = resolver.openFileDescriptor(uri, "rw") ?: error("Cannot open shared model metadata")
        ParcelFileDescriptor.AutoCloseOutputStream(fd).use {
            it.write(content)
            it.fd.sync()
        }
        return uri
    }

    // Preserve prior records/files when repairing an invalid generation or updating
    // a registry index. A SAF provider must support rename; never delete an asset.
    private fun preserve(tree: Uri, parent: Uri, fileName: String, generation: String) {
        val old = child(tree, parent, fileName) ?: return
        val backup = fileName + ".previous-" + generation
        require(child(tree, parent, backup) == null) { "Shared model backup already exists" }
        rename(old, backup)
    }

    private fun publishModelIndex(tree: Uri, model: ModelSpec, generation: String) {
        val models = folder(tree, root(tree), "models", true) ?: error("Cannot open shared models directory")
        val hf = folder(tree, models, "hf", true) ?: error("Cannot open shared model index directory")
        val existing = child(tree, hf, model.indexName)
        val index = if (existing == null) {
            JSONObject().put("repo", model.repo).put("files", JSONObject())
        } else {
            JSONObject(resolver.openInputStream(existing)?.bufferedReader()?.use { it.readText() }
                ?: error("Cannot read existing model index"))
        }
        require(index.optString("repo") == model.repo) { "Shared model index repository mismatch" }
        val files = index.optJSONObject("files") ?: error("Invalid shared model index")
        val previous = files.optJSONObject(model.path)
        if (previous != null && previous.optString("sha256") == model.sha256 && previous.optLong("bytes") == model.byteLength) return
        files.put(model.path, JSONObject().put("sha256", model.sha256).put("bytes", model.byteLength))
        val stage = writeDocument(hf, model.indexName + ".stage-" + generation, index.toString().toByteArray(Charsets.UTF_8))
        preserve(tree, hf, model.indexName, generation)
        rename(stage, model.indexName)
    }

    /**
     * The staged file, already verified, takes its final name; `meta.json` and
     * then `.complete` follow. Called with publishLock held.
     */
    private fun publishStaged(tree: Uri, dir: Uri, staged: Uri, model: ModelSpec, generation: String) {
        // A previous marker must not resolve while a repair is in flight.
        preserve(tree, dir, ".complete", generation)
        preserve(tree, dir, model.fileName, generation)
        preserve(tree, dir, "meta.json", generation)
        rename(staged, model.fileName)
        val meta = JSONObject().put("bytes", model.byteLength)
            .put("fileName", model.fileName).put("completeAt", System.currentTimeMillis())
        val stagedMeta = writeDocument(dir, generation + ".meta", meta.toString().toByteArray(Charsets.UTF_8))
        rename(stagedMeta, "meta.json")
        val marker = writeDocument(dir, generation + ".complete", "1".toByteArray(Charsets.UTF_8))
        rename(marker, ".complete")
    }

    // L.63.2: on a thread of its own, so that the page's other requests are
    // answered meanwhile. A second request for the same file in the same folder
    // waits for the running copy and gets its answer.
    private fun startCopy(invoke: Invoke, args: SharedAssetsArgs) {
        val tree = savedTree()
        if (tree == null) { invoke.reject("No shared folder has been chosen"); return }
        val key = tree.toString() + "\n" + args.assetId
        synchronized(copies) {
            val waiting = copies[key]
            if (waiting != null) { waiting.add(invoke); return }
            copies[key] = mutableListOf(invoke)
        }
        Thread({
            var reply: JSObject? = null
            var failure = "Shared model copy failed"
            try {
                reply = if (usable(tree)) copyModel(tree, args) else lostReply(args)
            } catch (e: Exception) {
                if (usable(tree)) failure = e.message ?: failure else reply = lostReply(args)
            }
            val waiting = synchronized(copies) { copies.remove(key) }.orEmpty()
            for (one in waiting) if (reply != null) one.resolve(reply) else one.reject(failure)
        }, "shared-model-copy").start()
    }

    /** L.63.1: what a download does, with the application's own verified file in place of the network. */
    private fun copyModel(tree: Uri, args: SharedAssetsArgs): JSObject {
        val model = modelSpec(args)
        require(generationPattern.matches(args.generation)) { "Invalid model write generation" }
        val source = File(args.path).canonicalFile
        require(source.startsWith(File(activity.applicationInfo.dataDir).canonicalFile) &&
            source.isFile && source.length() == model.byteLength) { "Model copy source is not in the application's own folder" }
        val dir = synchronized(publishLock) { modelDirectory(tree, model, true) } ?: error("Shared model directory unavailable")
        val done = JSObject()
        done.put("present", true)
        val already = synchronized(publishLock) {
            val found = locateModel(tree, dir, model, true).file != null
            if (found) publishModelIndex(tree, model, args.generation)
            found
        }
        if (already) return done
        discard(tree, dir, copyPart)
        try {
            val staged = create(dir, "application/octet-stream", copyPart)
            val fd = resolver.openFileDescriptor(staged, "rw") ?: error("Cannot open shared model staging file")
            ParcelFileDescriptor.AutoCloseOutputStream(fd).use { out ->
                source.inputStream().use { it.copyTo(out, 1_048_576) }
                out.fd.sync()
            }
            val (actual, count) = digest(staged)
            require(actual == model.sha256 && count == model.byteLength) { "Shared model integrity verification failed" }
            synchronized(publishLock) {
                // Another app, or a download here, may have finished the same file meanwhile: its copy stays.
                if (locateModel(tree, dir, model, true).file == null) publishStaged(tree, dir, staged, model, args.generation)
                else discard(tree, dir, copyPart)
                publishModelIndex(tree, model, args.generation)
            }
        } catch (e: Exception) {
            // Only this copy's own staged file. Once it has its final name there is none.
            runCatching { discard(tree, dir, copyPart) }
            throw e
        }
        return done
    }

    /** Deletes a staged file of this application, when there is one. */
    private fun discard(tree: Uri, dir: Uri, stagedName: String) {
        val staged = child(tree, dir, stagedName) ?: return
        require(DocumentsContract.deleteDocument(resolver, staged)) { "Cannot delete the unfinished copy" }
    }

    private fun modelOperation(tree: Uri, args: SharedAssetsArgs): JSObject {
        val model = modelSpec(args)
        val result = JSObject()
        if (args.op in setOf("model-begin", "model-write", "model-finish")) {
            require(generationPattern.matches(args.generation)) { "Invalid model write generation" }
        }
        val dir = if (args.op == "model-begin") synchronized(publishLock) { modelDirectory(tree, model, true) }
            else modelDirectory(tree, model, false)
        if (args.op == "model-meta") {
            val located = locateModel(tree, dir, model, true)
            result.put("present", located.file != null)
            result.put("damaged", located.damaged)
            return result
        }
        require(dir != null) { "Shared model directory unavailable" }
        val partName = args.generation + ".part"
        when (args.op) {
            "model-begin" -> {
                val found = synchronized(publishLock) {
                    val finished = locateModel(tree, dir, model, true).file != null
                    if (finished) publishModelIndex(tree, model, args.generation)
                    finished
                }
                if (found) {
                    result.put("present", true)
                    return result
                }
                require(child(tree, dir, partName) == null) { "Duplicate model write session" }
                create(dir, "application/octet-stream", partName)
            }
            "model-write" -> {
                // L.47.11: a step arrives as base64 (at most 1,048,576 bytes); the older
                // form, a list of at most 262,144 numbers, is still accepted.
                val step = if (args.base64.isNotEmpty()) {
                    android.util.Base64.decode(args.base64, android.util.Base64.DEFAULT)
                } else {
                    require(args.bytes.size <= 256 * 1024 && args.bytes.all { it in 0..255 }) { "Invalid shared model write chunk" }
                    args.bytes.map { it.toByte() }.toByteArray()
                }
                require(args.offset >= 0 && step.size <= 1_048_576 &&
                    args.offset <= model.byteLength && step.size.toLong() <= model.byteLength - args.offset) { "Invalid shared model write chunk" }
                val part = requireChild(tree, dir, partName)
                val fd = resolver.openFileDescriptor(part, "rw") ?: error("Cannot open shared model staging file")
                // No sync per step: the whole file is synced once in model-finish.
                ParcelFileDescriptor.AutoCloseOutputStream(fd).use { out ->
                    require(out.channel.size() == args.offset) { "Shared model append offset mismatch" }
                    out.channel.position(args.offset)
                    out.write(step)
                }
            }
            "model-finish" -> {
                // Verify the staged object, and check again whether a sibling app
                // completed the same digest while we were downloading.
                val part = requireChild(tree, dir, partName)
                // L.47.11: the one sync of the staged file, before it is read back and checked.
                (resolver.openFileDescriptor(part, "rw") ?: error("Cannot open shared model staging file")).use { it.fileDescriptor.sync() }
                val (actual, count) = digest(part)
                if (actual != model.sha256 || count != model.byteLength) {
                    // L.47.11: a file that fails the check is discarded; only this download's own staged document.
                    runCatching { DocumentsContract.deleteDocument(resolver, part) }
                    error("Shared model integrity verification failed")
                }
                synchronized(publishLock) {
                    if (locateModel(tree, dir, model, true).file == null) publishStaged(tree, dir, part, model, args.generation)
                    // L.63.2: a finished copy is already there; this download's own staged document goes.
                    else runCatching { discard(tree, dir, partName) }
                    publishModelIndex(tree, model, args.generation)
                }
                result.put("present", true)
            }
            "model-read" -> {
                require(args.offset >= 0 && args.size in 1..(256 * 1024) &&
                    args.offset <= model.byteLength && args.size.toLong() <= model.byteLength - args.offset) {
                    "Invalid shared model read chunk"
                }
                // Metadata/digest was checked by model-meta; the consumer also
                // verifies the final assembled buffer against its pinned digest.
                val file = locateModel(tree, dir, model, false).file ?: error("Shared model is not committed")
                val fd = resolver.openFileDescriptor(file, "r") ?: error("Cannot open shared model")
                val bytes = ByteArray(args.size)
                ParcelFileDescriptor.AutoCloseInputStream(fd).use { input ->
                    input.channel.position(args.offset)
                    var read = 0
                    while (read < bytes.size) {
                        val count = input.read(bytes, read, bytes.size - read)
                        require(count > 0) { "Shared model read incomplete" }
                        read += count
                    }
                }
                val array = JSArray()
                bytes.forEach { array.put(it.toInt() and 255) }
                result.put("bytes", array)
            }
            else -> error("Unknown shared model operation")
        }
        return result
    }

    private fun operation(tree: Uri, args: SharedAssetsArgs): JSObject {
        if (args.op.startsWith("model-")) return modelOperation(tree, args)
        val result = JSObject()
        if (args.op == "location") {
            result.put("mode", "android-saf-shared")
            result.put("path", if (args.bucket == "models" && Regex("^[a-f0-9]{64}$").matches(args.assetId)) "mba.robin/models/sha256/" + args.assetId else "mba.robin/shared-assets/" + args.bucket + "/" + args.assetId)
            result.put("safTreeUri", tree.toString())
            return result
        }
        val dir = directory(tree, args, args.op in setOf("begin", "unpublish"))
        if (args.op == "meta") {
            result.put("record", dir?.let { record(tree, it, args) } ?: JSONObject.NULL)
            return result
        }
        require(dir != null) { "Shared asset directory unavailable" }
        when (args.op) {
            "begin" -> {
                require(child(tree, dir, args.generation + ".part") == null) { "Duplicate generation" }
                create(dir, "application/octet-stream", args.generation + ".part")
            }
            "write" -> {
                val part = requireChild(tree, dir, args.generation + ".part")
                val fd = resolver.openFileDescriptor(part, "rw") ?: error("Cannot open shared asset")
                ParcelFileDescriptor.AutoCloseOutputStream(fd).use { out ->
                    require(out.channel.size() == args.offset) { "Shared asset append offset mismatch" }
                    out.channel.position(args.offset)
                    out.write(args.bytes.map { it.toByte() }.toByteArray())
                    out.fd.sync()
                }
            }
            "finish" -> {
                val part = requireChild(tree, dir, args.generation + ".part")
                val descriptor = JSONObject(args.descriptor)
                require(descriptor.optString("bucket") == args.bucket && descriptor.optString("assetId") == args.assetId) { "Shared descriptor mismatch" }
                val (actual, count) = digest(part)
                require(count == descriptor.optLong("byteLength", -1) &&
                    (!descriptor.has("sha256") || descriptor.isNull("sha256") || actual == descriptor.optString("sha256"))) {
                    "Shared asset integrity verification failed"
                }
                descriptor.put("sha256", actual)
                require(child(tree, dir, args.generation + ".bin") == null) { "Duplicate generation" }
                rename(part, args.generation + ".bin")
                marker(tree, dir, args.generation, descriptor)
                result.put("record", JSONObject().put("descriptor", descriptor).put("generation", args.generation))
            }
            "read" -> {
                val bin = requireChild(tree, dir, args.generation + ".bin")
                val fd = resolver.openFileDescriptor(bin, "r") ?: error("Cannot open shared asset")
                val bytes = ByteArray(args.size)
                ParcelFileDescriptor.AutoCloseInputStream(fd).use { input ->
                    input.channel.position(args.offset)
                    var read = 0
                    while (read < bytes.size) {
                        val count = input.read(bytes, read, bytes.size - read)
                        require(count > 0) { "Shared asset read incomplete" }
                        read += count
                    }
                }
                val array = JSArray()
                bytes.forEach { array.put(it.toInt() and 255) }
                result.put("bytes", array)
            }
            "unpublish" -> marker(tree, dir, args.generation, JSONObject().put("unpublished", true))
            else -> error("Unknown shared asset operation")
        }
        return result
    }
}

