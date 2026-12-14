package com.github.issaloubani.glbviewer

import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Disposer
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.openapi.vfs.VirtualFileManager
import com.intellij.openapi.vfs.newvfs.BulkFileListener
import com.intellij.openapi.vfs.newvfs.events.VFileEvent
import com.intellij.util.Alarm
import com.intellij.util.PathUtil
import java.net.URLEncoder
import javax.swing.JComponent

/** Files whose change makes the viewer reload: the model and what it may reference from its directory. */
private val RELATED_EXTENSIONS = setOf("bin", "png", "jpg", "jpeg", "webp", "ktx2", "gltf", "glb", "obj", "mtl", "stl", "ply")
private const val RELOAD_DELAY_MS = 300
private const val HIGHLIGHT_JS = "window.glbViewer && window.glbViewer.highlight("

/** One JCEF browser showing the bundled three.js viewer for [file]. See docs/bridge.md for the contract. */
internal class ViewerPanel(project: Project, private val file: VirtualFile) : Disposable {
    private val bridgeHandler = BridgeHandler(project, file)
    private val page = BrowserPanel(file, "glbViewer", viewerUrl()) { bridgeHandler.handle(it) }
    private val reloadAlarm = Alarm(this)

    val component: JComponent get() = page.component

    init {
        Disposer.register(this, page)
        ApplicationManager.getApplication().messageBus.connect(this).subscribe(VirtualFileManager.VFS_CHANGES, object : BulkFileListener {
            override fun after(events: List<VFileEvent>) {
                if (events.none { affectsModel(it.path) }) return
                reloadAlarm.cancelAllRequests()
                reloadAlarm.addRequest({ page.runJsWhenShown("window.glbViewer && window.glbViewer.reload();") }, RELOAD_DELAY_MS)
            }
        })
    }

    private fun affectsModel(path: String): Boolean =
        path == file.path || (PathUtil.getParentPath(path) == file.parent?.path &&
            PathUtil.getFileExtension(path)?.lowercase() in RELATED_EXTENSIONS)

    private fun viewerUrl(): String {
        val model = URLEncoder.encode(file.name, Charsets.UTF_8)
        return "$ORIGIN/viewer/index.html?model=$model&ext=${file.modelExtension}&${Theme.current().toQuery()}"
    }

    /** Highlights element [index] of glTF array [section] ("materials", "meshes" or "nodes"); anything else clears. */
    fun highlight(section: String?, index: Int) {
        // Only a known kind and an integer reach the script.
        val kind = section?.let { HIGHLIGHT_KINDS[it] }
        val target = if (kind != null && index >= 0) """{kind:"$kind",index:$index}""" else "null"
        page.pendingScripts.removeIf { it.startsWith(HIGHLIGHT_JS) } // a hidden view replays only the latest highlight
        page.runJsWhenShown("$HIGHLIGHT_JS$target);")
    }

    override fun dispose() {}
}
