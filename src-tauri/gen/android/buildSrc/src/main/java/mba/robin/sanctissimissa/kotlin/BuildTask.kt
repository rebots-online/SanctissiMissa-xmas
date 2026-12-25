import java.io.File
import java.nio.file.Files
import java.nio.file.LinkOption
import java.util.UUID
import org.apache.tools.ant.taskdefs.condition.Os
import org.gradle.api.DefaultTask
import org.gradle.api.GradleException
import org.gradle.api.logging.LogLevel
import org.gradle.api.tasks.Input
import org.gradle.api.tasks.TaskAction

open class BuildTask : DefaultTask() {
    @Input
    var rootDirRel: String? = null
    @Input
    var target: String? = null
    @Input
    var release: Boolean? = null

    @TaskAction
    fun assemble() {
        val prebuilt = System.getenv("SM_ANDROID_PREBUILT_JNI")
        if (!prebuilt.isNullOrBlank()) {
            installVerifiedNative(File(prebuilt))
            return
        }
        val executable = """node""";
        try {
            runTauriCli(executable)
        } catch (e: Exception) {
            if (Os.isFamily(Os.FAMILY_WINDOWS)) {
                // Try different Windows-specific extensions
                val fallbacks = listOf(
                    "$executable.exe",
                    "$executable.cmd",
                    "$executable.bat",
                )

                var lastException: Exception = e
                for (fallback in fallbacks) {
                    try {
                        runTauriCli(fallback)
                        return
                    } catch (fallbackException: Exception) {
                        lastException = fallbackException
                    }
                }
                throw lastException
            } else {
                throw e;
            }
        }
    }

    // Hosted assembly only: release.py verifies each ABI manifest and digest
    // before invoking Gradle. Never rebuild Rust in the aggregation runner.
    private fun installVerifiedNative(root: File) {
        if (release != true) throw GradleException("Verified JNI delivery is release-only")
        val abi = mapOf("aarch64" to "arm64-v8a", "armv7" to "armeabi-v7a",
            "i686" to "x86", "x86_64" to "x86_64")[target]
            ?: throw GradleException("Unknown prebuilt Android target")
        val source = File(root, abi)
        val inputs = source.listFiles()?.filter { it.isFile && it.name.endsWith(".so") }
            ?: throw GradleException("Missing validated ABI inputs: $abi")
        if (inputs.none { it.name == "libsanctissimissa_lib.so" }) {
            throw GradleException("Missing application JNI library: $abi")
        }
        val destination = File(project.projectDir, "src/main/jniLibs/$abi")
        destination.mkdirs()
        for (input in inputs) {
            val from = input.toPath()
            if (Files.isSymbolicLink(from)) throw GradleException("Unexpected symlink in verified input")
            val to = File(destination, input.name).toPath()
            if (Files.exists(to, LinkOption.NOFOLLOW_LINKS)) {
                if (Files.exists(to) && Files.isSameFile(from, to)) continue
                if (Files.isRegularFile(to) && Files.mismatch(from, to) == -1L) continue
                if (!Files.isSymbolicLink(to)) throw GradleException("Conflicting native library: $to")
                // Tauri may generate a dangling Cargo-output symlink before Gradle.
                // Preserve it rather than deleting or overwriting an unknown file.
                val outbox = File(System.getProperty("user.home"), "outbox/sanctissimissa/${UUID.randomUUID()}")
                outbox.mkdirs()
                Files.move(to, File(outbox, input.name).toPath())
            }
            Files.createLink(to, from)
        }
        project.logger.lifecycle("Using verified prebuilt JNI inputs: $abi")
    }

    fun runTauriCli(executable: String) {
        val rootDirRel = rootDirRel ?: throw GradleException("rootDirRel cannot be null")
        val target = target ?: throw GradleException("target cannot be null")
        val release = release ?: throw GradleException("release cannot be null")
        val args = listOf("tauri", "android", "android-studio-script");

        project.exec {
            workingDir(File(project.projectDir, rootDirRel))
            executable(executable)
            args(args)
            if (project.logger.isEnabled(LogLevel.DEBUG)) {
                args("-vv")
            } else if (project.logger.isEnabled(LogLevel.INFO)) {
                args("-v")
            }
            if (release) {
                args("--release")
            }
            args(listOf("--target", target))
        }.assertNormalExitValue()
    }
}
