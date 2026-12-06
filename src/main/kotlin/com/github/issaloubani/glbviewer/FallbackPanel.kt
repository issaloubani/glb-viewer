package com.github.issaloubani.glbviewer

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.diagnostic.logger
import com.intellij.openapi.util.text.StringUtil
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.ui.components.JBLabel
import com.intellij.util.ui.JBUI
import java.io.IOException
import javax.swing.JComponent
import javax.swing.SwingConstants

private val LOG = logger<GLBEditor>()
private const val NO_JCEF = "3D preview needs JCEF (the IDE's built-in browser), which is not available in this IDE."

/** Shown instead of the viewer when JCEF is missing: file facts plus, for glTF, counts read in Kotlin. */
internal fun fallbackPanel(file: VirtualFile): JComponent {
    val label = JBLabel(fallbackHtml(file, null), SwingConstants.CENTER).apply { border = JBUI.Borders.empty(16) }
    if (file.modelExtension == "glb" || file.modelExtension == "gltf") {
        ApplicationManager.getApplication().executeOnPooledThread {
            val counts = try {
                file.inputStream.use { readGltfCounts(it, binary = file.modelExtension == "glb") }
            } catch (e: IOException) {
                LOG.info("Could not read glTF summary of ${file.path}", e)
                null
            } catch (e: IllegalStateException) {
                LOG.info("Could not read glTF summary of ${file.path}", e)
                null
            }
            if (counts != null) {
                ApplicationManager.getApplication().invokeLater({ label.text = fallbackHtml(file, counts) }, ModalityState.any())
            }
        }
    }
    return label
}

private fun fallbackHtml(file: VirtualFile, counts: Map<String, Int>?): String = buildString {
    append("<html><b>").append(StringUtil.escapeXmlEntities(file.name)).append("</b><br>")
    append(StringUtil.formatFileSize(file.length)).append("<br><br>")
    counts?.forEach { (name, count) -> append(StringUtil.capitalize(name)).append(": ").append(count).append("<br>") }
    if (counts != null) append("<br>")
    append(NO_JCEF).append("</html>")
}
