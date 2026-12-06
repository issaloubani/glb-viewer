package com.github.issaloubani.glbviewer

import com.intellij.ide.ui.LafManagerListener
import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Disposer
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.openapi.vfs.VirtualFileManager
import com.intellij.openapi.vfs.newvfs.BulkFileListener
import com.intellij.openapi.vfs.newvfs.events.VFileEvent
import com.intellij.ui.ColorUtil
import com.intellij.ui.JBColor
import com.intellij.ui.jcef.JBCefBrowser
import com.intellij.ui.jcef.JBCefBrowserBase
import com.intellij.ui.jcef.JBCefJSQuery
import com.intellij.util.Alarm
import com.intellij.util.PathUtil
import com.intellij.util.ui.UIUtil
import org.cef.browser.CefBrowser
import org.cef.browser.CefFrame
import org.cef.handler.CefLoadHandlerAdapter
import java.net.URLEncoder
import javax.swing.JComponent

/** Files whose change makes the viewer reload: the model and what it may reference from its directory. */
private val RELATED_EXTENSIONS = setOf("bin", "png", "jpg", "jpeg", "webp", "ktx2", "gltf", "glb", "obj", "mtl", "stl")
private const val RELOAD_DELAY_MS = 300

/** One JCEF browser showing the bundled three.js viewer for [file]. See docs/bridge.md for the contract. */
internal class ViewerPanel(project: Project, private val file: VirtualFile) : Disposable {
    // The query must exist before the native browser is created, so it is made before loadURL.
    private val browser = JBCefBrowser.createBuilder().build()
    private val bridge = JBCefJSQuery.create(browser as JBCefBrowserBase)
    private val reloadAlarm = Alarm(this)
    private val bridgeHandler = BridgeHandler(project, file)

    val component: JComponent get() = browser.component

    init {
        Disposer.register(this, browser)
        bridge.addHandler { message ->
            bridgeHandler.handle(message)
            null
        }
        val client = browser.jbCefClient
        // JBCefClient multiplexes handlers per browser; CefClient keeps only the first one, which JBCefBrowserBase already set.
        client.addRequestHandler(ViewerRequestHandler(file), browser.cefBrowser)
        client.addLoadHandler(object : CefLoadHandlerAdapter() {
            override fun onLoadEnd(cefBrowser: CefBrowser?, frame: CefFrame?, httpStatusCode: Int) {
                if (frame?.isMain == true) {
                    runJs("window.__glbBridge = function(s) { ${bridge.inject("s")} }; window.glbViewer && window.glbViewer.bridgeReady();")
                }
            }
        }, browser.cefBrowser)

        val connection = ApplicationManager.getApplication().messageBus.connect(this)
        connection.subscribe(LafManagerListener.TOPIC, LafManagerListener {
            runJs("window.glbViewer && window.glbViewer.setTheme(${Theme.current().toJs()});")
        })
        connection.subscribe(VirtualFileManager.VFS_CHANGES, object : BulkFileListener {
            override fun after(events: List<VFileEvent>) {
                if (events.none { affectsModel(it.path) }) return
                reloadAlarm.cancelAllRequests()
                reloadAlarm.addRequest({ runJs("window.glbViewer && window.glbViewer.reload();") }, RELOAD_DELAY_MS)
            }
        })

        browser.loadURL(viewerUrl())
    }

    private fun affectsModel(path: String): Boolean =
        path == file.path || (PathUtil.getParentPath(path) == file.parent?.path &&
            PathUtil.getFileExtension(path)?.lowercase() in RELATED_EXTENSIONS)

    private fun viewerUrl(): String {
        val theme = Theme.current()
        val model = URLEncoder.encode(file.name, Charsets.UTF_8)
        val dark = if (theme.dark) 1 else 0
        return "$ORIGIN/viewer/index.html?model=$model&ext=${file.modelExtension}&bg=${theme.bg}&fg=${theme.fg}&dark=$dark"
    }

    private fun runJs(script: String) = browser.cefBrowser.executeJavaScript(script, browser.cefBrowser.url, 0)

    override fun dispose() {}
}

/** IDE colors as hex without '#'. */
private data class Theme(val bg: String, val fg: String, val dark: Boolean) {
    fun toJs() = """{bg:"#$bg",fg:"#$fg",dark:$dark}"""

    companion object {
        fun current() = Theme(
            ColorUtil.toHex(UIUtil.getPanelBackground()),
            ColorUtil.toHex(UIUtil.getLabelForeground()),
            !JBColor.isBright(),
        )
    }
}
