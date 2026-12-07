package com.github.issaloubani.glbviewer

import com.intellij.openapi.fileEditor.OpenFileDescriptor
import com.intellij.openapi.fileTypes.FileType
import com.intellij.openapi.fileTypes.FileTypeRegistry
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.io.ByteSequence
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.ui.EditorNotificationPanel
import com.intellij.ui.components.ActionLink
import java.net.URLDecoder
import javax.swing.Icon
import javax.swing.JComponent

internal const val MAX_GLTF_SCAN_BYTES = 10L * 1024 * 1024

/** A .bin buffer used by a .gltf in the same directory. Other .bin files are left to the IDE. */
object GltfBufferFileType : FileType {
    override fun getName() = "glTF Buffer"
    override fun getDescription() = "glTF binary buffer"
    override fun getDefaultExtension() = "bin"
    override fun getIcon(): Icon = GLBFileType.icon
    override fun isBinary() = true
}

/** The .gltf in the same directory whose `buffers` reference [bin], or null. */
internal fun owningGltf(bin: VirtualFile): VirtualFile? {
    if (!bin.name.endsWith(".bin", ignoreCase = true)) return null
    return bin.parent?.children?.firstOrNull { gltf ->
        gltf.extension.equals("gltf", ignoreCase = true) && gltf.length <= MAX_GLTF_SCAN_BYTES &&
            runCatching { gltf.inputStream.use(::readBufferUris) }.getOrDefault(emptyList())
                .any { bufferFileName(it) == bin.name }
    }
}

/** File name a relative buffer URI points to in the same directory, or null for data: URIs and other directories. */
internal fun bufferFileName(uri: String): String? {
    val decoded = try {
        URLDecoder.decode(uri.replace("+", "%2B"), Charsets.UTF_8)
    } catch (e: IllegalArgumentException) {
        return null
    }
    return decoded.removePrefix("./").takeIf { ':' !in it && '/' !in it && '\\' !in it }
}

/** Gives the glTF buffer type only to .bin files that a sibling .gltf uses, so no other .bin file is claimed. */
class GltfBufferDetector : FileTypeRegistry.FileTypeDetector {
    override fun detect(file: VirtualFile, firstBytes: ByteSequence, firstCharsIfText: CharSequence?): FileType? =
        GltfBufferFileType.takeIf { owningGltf(file) != null }

    override fun getDesiredContentPrefixLength() = 0
}

/** Banner above a glTF buffer's view: names the model [bin] belongs to and opens it. */
internal fun bufferBanner(project: Project, bin: VirtualFile, gltf: VirtualFile): JComponent =
    object : EditorNotificationPanel(Status.Info) {
        init {
            text = "${bin.name} holds the binary data of ${gltf.name}. The 3D view shows that model."
            // An ActionLink rather than createActionLabel: that label drops a click when the window gets a mouse exit
            // between press and release, which happened on the first click while focus was outside the 3D view.
            // A button re-arms when the mouse re-enters. OpenFileDescriptor because 2026.3 deprecates FileEditorManager.openFile.
            myLinksPanel.add(ActionLink("Open ${gltf.name}") { OpenFileDescriptor(project, gltf).navigate(true) })
        }
    }
