package mba.robin.helloword

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import android.app.Activity
import android.util.Base64
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.FileInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import java.nio.LongBuffer
import java.nio.channels.FileChannel
import java.util.concurrent.Executors

@InvokeArg
class KokoroControlArgs {
    var op: String = ""
    var model: Map<String, Any> = emptyMap()
    /** Empty, or the path of a verified file in the application's own store. */
    var path: String = ""
}

@InvokeArg
class KokoroSynthesizeArgs {
    var ids: List<Long> = emptyList()
    var style: List<Float> = emptyList()
}

/**
 * DOCS/ARCHITECTURE.md L.47.3 (Android): ONNX Runtime makes the sound for one
 * piece from the token ids and the style row the page's text step produced.
 * One session at most; requests are served one at a time in arrival order.
 */
@TauriPlugin
class KokoroNativePlugin(private val activity: Activity) : Plugin(activity) {
    private val executor = Executors.newSingleThreadExecutor()
    private val environment: OrtEnvironment by lazy { OrtEnvironment.getEnvironment() }
    private var session: OrtSession? = null
    private var loadedSha: String? = null
    // Kept while the session lives: a session made from a buffer reads from it.
    private var buffer: ByteBuffer? = null

    /** L.47.4: T = min(4, max(1, n)). */
    private val threads: Int get() = minOf(4, maxOf(1, Runtime.getRuntime().availableProcessors()))

    private fun close() {
        session?.close()
        session = null
        loadedSha = null
        buffer = null
    }

    private fun loaded(elapsedMs: Long): JSObject {
        val reply = JSObject()
        reply.put("threads", threads)
        reply.put("loadMs", elapsedMs)
        return reply
    }

    @Command
    fun control(invoke: Invoke) {
        val args = invoke.parseArgs(KokoroControlArgs::class.java)
        executor.execute {
            try {
                when (args.op) {
                    "unload" -> { close(); invoke.resolve(JSObject()) }
                    "load" -> {
                        val sha = args.model["sha256"] as? String ?: error("Invalid voice request")
                        if (session != null && loadedSha == sha) { invoke.resolve(loaded(0)); return@execute }
                        close()
                        val began = System.currentTimeMillis()
                        val options = OrtSession.SessionOptions()
                        options.setIntraOpNumThreads(threads)
                        options.setInterOpNumThreads(1)
                        val opened = try {
                            if (args.path.isNotEmpty()) {
                                environment.createSession(args.path, options)
                            } else {
                                val descriptor = SharedAssetsPlugin.openVerifiedModel(activity, args.model)
                                if (descriptor == null) {
                                    val reply = JSObject(); reply.put("fallback", true); invoke.resolve(reply); return@execute
                                }
                                val mapped = descriptor.use { fd ->
                                    FileInputStream(fd.fileDescriptor).use { stream ->
                                        val channel = stream.channel
                                        val size = channel.size()
                                        try {
                                            channel.map(FileChannel.MapMode.READ_ONLY, 0, size) as ByteBuffer
                                        } catch (_: Exception) {
                                            // A provider whose files cannot be mapped: read the file into memory.
                                            require(size in 1..Int.MAX_VALUE.toLong()) { "the voice file cannot be read" }
                                            val direct = ByteBuffer.allocateDirect(size.toInt())
                                            val step = ByteArray(1_048_576)
                                            channel.position(0)
                                            while (direct.hasRemaining()) {
                                                val count = stream.read(step, 0, minOf(step.size, direct.remaining()))
                                                require(count > 0) { "the voice file ended early" }
                                                direct.put(step, 0, count)
                                            }
                                            direct.flip()
                                            direct
                                        }
                                    }
                                }
                                buffer = mapped
                                environment.createSession(mapped, options)
                            }
                        } catch (e: Exception) {
                            buffer = null
                            invoke.reject("The voice engine could not start: " + (e.message ?: e.javaClass.simpleName))
                            return@execute
                        }
                        session = opened
                        loadedSha = sha
                        invoke.resolve(loaded(System.currentTimeMillis() - began))
                    }
                    else -> invoke.reject("Unknown voice engine operation")
                }
            } catch (e: Exception) { invoke.reject(e.message ?: "The voice engine could not start: unknown error") }
        }
    }

    @Command
    fun synthesize(invoke: Invoke) {
        val args = invoke.parseArgs(KokoroSynthesizeArgs::class.java)
        executor.execute {
            try {
                if (args.ids.isEmpty() || args.ids.size > 512 || args.style.size != 256) { invoke.reject("Invalid voice request"); return@execute }
                val current = session
                if (current == null) { invoke.reject("The voice engine could not start: no voice file is loaded"); return@execute }
                val ids = OnnxTensor.createTensor(environment, LongBuffer.wrap(args.ids.toLongArray()), longArrayOf(1, args.ids.size.toLong()))
                val style = OnnxTensor.createTensor(environment, FloatBuffer.wrap(args.style.toFloatArray()), longArrayOf(1, 256))
                val speed = OnnxTensor.createTensor(environment, FloatBuffer.wrap(floatArrayOf(1f)), longArrayOf(1))
                val bytes = try {
                    current.run(mapOf("input_ids" to ids, "style" to style, "speed" to speed)).use { result ->
                        val waveform = (result.get("waveform").orElse(null) as? OnnxTensor)?.floatBuffer
                        if (waveform == null || !waveform.hasRemaining()) null else {
                            // L.47.3: round(clamp(x, -1, 1) * 32767), little-endian 16-bit.
                            val pcm = ByteBuffer.allocate(waveform.remaining() * 2).order(ByteOrder.LITTLE_ENDIAN)
                            while (waveform.hasRemaining()) {
                                pcm.putShort(Math.round(waveform.get().coerceIn(-1f, 1f) * 32767f).toShort())
                            }
                            pcm.array()
                        }
                    }
                } finally { ids.close(); style.close(); speed.close() }
                if (bytes == null) { invoke.reject("Invalid Kokoro waveform"); return@execute }
                val reply = JSObject()
                reply.put("pcm", Base64.encodeToString(bytes, Base64.NO_WRAP))
                invoke.resolve(reply)
            } catch (e: Exception) { invoke.reject(e.message ?: "Invalid Kokoro waveform") }
        }
    }
}
