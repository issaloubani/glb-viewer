package com.github.issaloubani.glbviewer

import com.intellij.ide.ui.LafManagerListener
import com.intellij.openapi.Disposable
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.util.Disposer
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.ui.ColorUtil
import com.intellij.ui.JBColor
import com.intellij.ui.jcef.JBCefBrowser
import com.intellij.ui.jcef.JBCefBrowserBase
import com.intellij.ui.jcef.JBCefJSQuery
import com.intellij.util.ui.UIUtil
import org.cef.browser.CefBrowser
import org.cef.browser.CefFrame
import org.cef.handler.CefLoadHandlerAdapter
import java.awt.event.HierarchyEvent
import javax.swing.JComponent

/**
 * One JCEF browser on a page of the viewer bundle, served for [file]. Injects the bridge and the IDE theme into the
 * page's JS object `window.<api>` (docs/bridge.md); [onMessage] gets the page's messages off the EDT.
 */
internal class BrowserPanel(file: VirtualFile, private val api: String, url: String, onMessage: (String) -> Unit) : Disposable {
    // The query must exist before the native browser is created, so it is made before loadURL.
    private val browser = JBCefBrowser.createBuilder().build()
    private val bridge = JBCefJSQuery.create(browser as JBCefBrowserBase)

    /** Scripts waiting for the tab to be shown. */
    val pendingScripts = LinkedHashSet<String>()

    val component: JComponent get() = browser.component

    init {
        Disposer.register(this, browser)
        bridge.addHandler { message ->
            onMessage(message)
            null
        }
        val client = browser.jbCefClient
        // JBCefClient multiplexes handlers per browser; CefClient keeps only the first one, which JBCefBrowserBase already set.
        client.addRequestHandler(ViewerRequestHandler(file), browser.cefBrowser)
        client.addLoadHandler(object : CefLoadHandlerAdapter() {
            override fun onLoadEnd(cefBrowser: CefBrowser?, frame: CefFrame?, httpStatusCode: Int) {
                if (frame?.isMain == true) {
                    // The page of a restored tab loads when first shown, maybe after a theme change, so the theme is sent again.
                    runJs("window.__glbBridge = function(s) { ${bridge.inject("s")} }; window.$api && window.$api.bridgeReady();" +
                        "window.$api && window.$api.setTheme(${Theme.current().toJs()});")
                }
            }
        }, browser.cefBrowser)

        browser.component.addHierarchyListener { e ->
            if (e.changeFlags and HierarchyEvent.SHOWING_CHANGED.toLong() != 0L && browser.component.isShowing) {
                pendingScripts.toList().also { pendingScripts.clear() }.forEach(::runJs)
            }
        }
        ApplicationManager.getApplication().messageBus.connect(this).subscribe(LafManagerListener.TOPIC, LafManagerListener {
            runJsWhenShown("window.$api && window.$api.setTheme(${Theme.current().toJs()});")
        })

        browser.loadURL(url)
    }

    fun runJs(script: String) = browser.cefBrowser.executeJavaScript(script, browser.cefBrowser.url, 0)

    /** Scripts sent to the browser of a hidden editor tab were lost in testing, so those wait until the view is shown. */
    fun runJsWhenShown(script: String) {
        if (browser.component.isShowing) runJs(script) else pendingScripts += script
    }

    override fun dispose() {}
}

/** IDE colors as hex without '#'. */
internal data class Theme(val bg: String, val fg: String, val dark: Boolean) {
    fun toJs() = """{bg:"#$bg",fg:"#$fg",dark:$dark}"""

    /** Query parameters shared by the viewer pages. */
    fun toQuery() = "bg=$bg&fg=$fg&dark=${if (dark) 1 else 0}"

    companion object {
        fun current() = Theme(
            ColorUtil.toHex(UIUtil.getPanelBackground()),
            ColorUtil.toHex(UIUtil.getLabelForeground()),
            !JBColor.isBright(),
        )
    }
}
