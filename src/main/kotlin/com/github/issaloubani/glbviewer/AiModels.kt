package com.github.issaloubani.glbviewer

import com.intellij.openapi.application.PathManager
import com.intellij.openapi.progress.ProgressIndicator
import com.intellij.openapi.util.io.NioFiles
import com.intellij.openapi.util.text.StringUtil
import com.intellij.util.io.HttpRequests
import java.io.IOException
import java.io.InputStream
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.security.MessageDigest
import java.util.zip.ZipFile

/** One file the Image to 3D page needs (docs/image-to-3d.md). */
internal class AiFile(val name: String, val size: Long, val sha256: String, val url: String)

private const val TRIPOSR = "https://huggingface.co/cgb/triposr-onnx-webgpu/resolve/6f63d20348a169e9a2f04bdd8c520816dd3200e0"

/** Version 1 of the AI files. Changing one means a new cache dir (v2), so old caches are never half-valid. */
internal val AI_FILES = listOf(
    AiFile("ort-wasm-simd-threaded.asyncify.wasm", 28747738, "ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec",
        "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.asyncify.wasm"),
    AiFile("triplane_q8.onnx", 885712, "7721f5a45e79e02de8c6e909c21fb8e922fd0b594038a8fc1cfefa42c79ad6d5", "$TRIPOSR/triplane_q8.onnx"),
    AiFile("triplane_q8.onnx.data", 483785728, "50bf9b1c1218dc2c7fb6051d0d2cb7a48a1c5f75cc86e67a9d0e09a931298e35", "$TRIPOSR/triplane_q8.onnx.data"),
    AiFile("decoder.onnx", 173796, "6ff43581f1d2b46aa61764c2729a8d33985b51cb6c8088cf36ffee3fd70355eb", "$TRIPOSR/decoder.onnx"),
    AiFile("isnet-general-use.onnx", 178648008, "60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a",
        "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx"),
)

private const val PART_SUFFIX = ".part"

/** The local cache of [files] in [dir]. Every file is checked by size and SHA-256 before it gets its final name. */
internal class AiModels(val dir: Path, private val files: List<AiFile> = AI_FILES) {
    val totalSize: Long get() = files.sumOf { it.size }

    /** All files present with the right size. The hash was checked when each file was stored. */
    fun isComplete() = files.all { isPresent(it) }

    /** The cache file served for [name], or null if [name] is not a known file or is missing. */
    fun servedFile(name: String): Path? =
        files.find { it.name == name }?.let { dir.resolve(it.name) }?.takeIf { Files.isRegularFile(it) }

    /** Bytes currently stored, also counting leftover partial downloads. */
    fun storedSize(): Long = if (!Files.isDirectory(dir)) 0 else Files.list(dir).use { s ->
        s.filter { Files.isRegularFile(it) }.mapToLong { Files.size(it) }.sum()
    }

    /** Downloads the missing files. Throws IOException on network or hash errors, ProcessCanceledException on cancel. */
    fun download(indicator: ProgressIndicator) {
        val missing = files.filterNot { isPresent(it) }
        val total = missing.sumOf { it.size }.coerceAtLeast(1)
        var done = 0L
        indicator.isIndeterminate = false
        for (file in missing) {
            indicator.text = "Downloading ${file.name} (${StringUtil.formatFileSize(file.size)})"
            HttpRequests.request(file.url).productNameAsUserAgent().connect { request ->
                store(file, request.inputStream) { read ->
                    indicator.checkCanceled()
                    done += read
                    indicator.fraction = done.toDouble() / total
                }
            }
        }
    }

    /**
     * Copies the known files from a pack zip: at its root, or in its single top-level folder. Other entries are ignored.
     * Entry names are only looked up, never used as paths, so an entry cannot write outside [dir].
     */
    fun importPack(zip: Path, indicator: ProgressIndicator? = null) {
        ZipFile(zip.toFile()).use { archive ->
            val names = archive.entries().toList().filterNot { it.isDirectory }.map { it.name }
            val prefix = when {
                files.any { it.name in names } -> ""
                else -> names.map { it.substringBefore('/', "") }.distinct().singleOrNull()
                    ?.takeIf { it.isNotEmpty() && it != "." && it != ".." && '\\' !in it }?.let { "$it/" } ?: ""
            }
            for (file in files) {
                val entry = archive.getEntry(prefix + file.name) ?: continue
                if (entry.isDirectory) continue
                indicator?.checkCanceled()
                indicator?.text = "Importing ${file.name}"
                archive.getInputStream(entry).use { store(file, it) { indicator?.checkCanceled() } }
            }
        }
        val missing = files.filterNot { isPresent(it) }
        if (missing.isNotEmpty()) throw IOException("The pack is missing ${missing.joinToString { it.name }}")
    }

    /** Deletes the cache dir; returns the bytes freed. */
    fun delete(): Long {
        val size = storedSize()
        NioFiles.deleteRecursively(dir)
        return size
    }

    /** Writes [input] to a temp file next to the target, checks size and SHA-256, then moves it into place. */
    internal fun store(file: AiFile, input: InputStream, onRead: (Int) -> Unit = {}) {
        Files.createDirectories(dir)
        val temp = Files.createTempFile(dir, file.name, PART_SUFFIX)
        try {
            val digest = MessageDigest.getInstance("SHA-256")
            var written = 0L
            Files.newOutputStream(temp).use { out ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    written += read
                    // Stop early so an oversized download or zip entry cannot fill the disk.
                    if (written > file.size) throw IOException("${file.name} is larger than expected")
                    digest.update(buffer, 0, read)
                    out.write(buffer, 0, read)
                    onRead(read)
                }
            }
            if (written != file.size) throw IOException("${file.name} has the wrong size ($written bytes, expected ${file.size})")
            val hash = digest.digest().joinToString("") { "%02x".format(it) }
            if (hash != file.sha256) throw IOException("${file.name} is damaged or not the expected file (SHA-256 mismatch)")
            Files.move(temp, dir.resolve(file.name), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
        } finally {
            Files.deleteIfExists(temp)
        }
    }

    private fun isPresent(file: AiFile): Boolean {
        val path = dir.resolve(file.name)
        return Files.isRegularFile(path) && Files.size(path) == file.size
    }

    companion object {
        fun default() = AiModels(PathManager.getSystemDir().resolve("glb-viewer").resolve("ai").resolve("v1"))
    }
}
