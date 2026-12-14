package com.github.issaloubani.glbviewer

import com.google.gson.Gson
import com.intellij.ide.BrowserUtil
import com.intellij.notification.NotificationType
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.diagnostic.logger
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VirtualFile
import java.io.IOException
import java.nio.file.FileAlreadyExistsException
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardOpenOption
import java.util.Base64

private val LOG = logger<GenerateBridgeHandler>()

internal const val CLOUD_URL = "https://github.com/issaloubani/glb-viewer/issues/new?title=Cloud%20HD%20image%20to%203D&labels=cloud-hd"
private const val MAX_GLB_BYTES = 256 * 1024 * 1024
private const val MAX_NAME_SUFFIX = 999
private const val API = "window.glbGenerate && window.glbGenerate."

/** Handles messages from the generate page (docs/image-to-3d.md). Untrusted input; [runJs] reaches the page. */
internal class GenerateBridgeHandler(private val project: Project, private val image: VirtualFile, private val runJs: (String) -> Unit) {
    /** A download or import is running; EDT only. */
    private var busy = false

    fun handle(raw: String) {
        val message = parseMessage(raw) ?: return
        when (message.string("type")) {
            "downloadModels" -> onEdt { getModels { askAndDownloadAiModels(project, it) } }
            "importModels" -> onEdt { getModels { chooseAndImportAiPack(project, it) } }
            "generated" -> message.string("glbBase64")?.let { base64 ->
                ApplicationManager.getApplication().executeOnPooledThread { saveGenerated(base64) }
            }
            "notifyCloud" -> BrowserUtil.browse(CLOUD_URL)
            "log" -> logPageMessage(message)
        }
    }

    private fun getModels(start: ((String?) -> Unit) -> Unit) {
        if (busy) return
        // Another tab may have fetched the files since this page loaded.
        if (AiModels.default().isComplete()) return reply(null)
        busy = true
        start { error ->
            busy = false
            reply(error)
        }
    }

    private fun reply(error: String?) =
        runJs(if (error == null) "${API}modelsReady();" else "${API}modelsFailed(${Gson().toJson(error)});")

    private fun saveGenerated(base64: String) {
        val glb = decodeGlb(base64) ?: return fail("The generated model is not a valid GLB file.", null)
        val dir = image.parent?.let { it.fileSystem.getNioPath(it) } ?: return fail("The image's folder is not on the local disk.", null)
        val target = try {
            writeNextTo(dir, image.nameWithoutExtension, glb)
        } catch (e: IOException) {
            return fail("Could not save the generated model: ${e.message}", e)
        }
        val file = LocalFileSystem.getInstance().refreshAndFindFileByNioFile(target) ?: return
        onEdt { FileEditorManager.getInstance(project).openFile(file, true) }
    }

    private fun fail(text: String, e: IOException?) {
        LOG.warn(text, e)
        notificationGroup().createNotification(text, NotificationType.ERROR).notify(project)
    }

    private fun onEdt(action: () -> Unit) = ApplicationManager.getApplication().invokeLater(action, project.disposed)
}

/** The bytes of a base64 GLB, or null if not valid base64, larger than [maxBytes], or without the `glTF` magic. */
internal fun decodeGlb(base64: String, maxBytes: Int = MAX_GLB_BYTES): ByteArray? {
    if (base64.length.toLong() > (maxBytes.toLong() + 2) / 3 * 4) return null
    val bytes = try {
        Base64.getDecoder().decode(base64)
    } catch (e: IllegalArgumentException) {
        return null
    }
    val magic = bytes.size >= 12 && bytes[0] == 'g'.code.toByte() && bytes[1] == 'l'.code.toByte() &&
        bytes[2] == 'T'.code.toByte() && bytes[3] == 'F'.code.toByte()
    return bytes.takeIf { magic && it.size <= maxBytes }
}

/** Writes [bytes] to `<base>.glb` in [dir], or `<base>-1.glb`, `<base>-2.glb`… Never overwrites a file. */
internal fun writeNextTo(dir: Path, base: String, bytes: ByteArray): Path {
    for (i in 0..MAX_NAME_SUFFIX) {
        val target = dir.resolve(if (i == 0) "$base.glb" else "$base-$i.glb")
        try {
            Files.newOutputStream(target, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE)
        } catch (e: FileAlreadyExistsException) {
            continue
        }.use { out ->
            try {
                out.write(bytes)
            } catch (e: IOException) {
                out.close()
                Files.deleteIfExists(target) // no half-written model left behind
                throw e
            }
        }
        return target
    }
    throw IOException("Too many models named $base in $dir")
}
