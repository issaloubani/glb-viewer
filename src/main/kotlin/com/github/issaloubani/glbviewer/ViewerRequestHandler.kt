package com.github.issaloubani.glbviewer

import com.intellij.openapi.vfs.VirtualFile
import org.cef.browser.CefBrowser
import org.cef.browser.CefFrame
import org.cef.callback.CefCallback
import org.cef.handler.CefRequestHandlerAdapter
import org.cef.handler.CefResourceHandler
import org.cef.handler.CefResourceHandlerAdapter
import org.cef.handler.CefResourceRequestHandler
import org.cef.handler.CefResourceRequestHandlerAdapter
import org.cef.misc.BoolRef
import org.cef.misc.IntRef
import org.cef.misc.StringRef
import org.cef.network.CefRequest
import org.cef.network.CefResponse
import java.io.IOException
import java.io.InputStream
import java.net.URLDecoder
import java.nio.file.Files
import java.nio.file.InvalidPathException
import java.nio.file.Path

internal const val ORIGIN = "https://glbviewer.local"
private val NETWORK_SCHEMES = setOf("http", "https", "ws", "wss", "ftp")

private val CONTENT_TYPES = mapOf(
    "html" to "text/html",
    "js" to "text/javascript",
    "css" to "text/css",
    "wasm" to "application/wasm",
    "json" to "application/json",
    "gltf" to "application/json",
    "glb" to "model/gltf-binary",
    "png" to "image/png",
    "jpg" to "image/jpeg",
    "jpeg" to "image/jpeg",
    "webp" to "image/webp",
    "ktx2" to "image/ktx2",
    "svg" to "image/svg+xml",
    "obj" to "text/plain",
    "ply" to "application/octet-stream",
)

internal fun contentType(path: String) =
    CONTENT_TYPES[path.substringAfterLast('.', "").lowercase()] ?: "application/octet-stream"

/** Decoded path of a [ORIGIN] URL, without query and fragment; null if the percent-encoding is malformed. */
internal fun decodePath(url: String): String? {
    val raw = url.removePrefix(ORIGIN).substringBefore('#').substringBefore('?')
    // URLDecoder is for forms and turns '+' into a space; in a URL path '+' is literal.
    return try {
        URLDecoder.decode(raw.replace("+", "%2B"), Charsets.UTF_8)
    } catch (e: IllegalArgumentException) {
        null
    }
}

/** [relative] resolved inside [dir], or null if it escapes [dir] (also through links) or is not a regular file. */
internal fun resolveInside(dir: Path, relative: String): Path? = try {
    val root = dir.toRealPath()
    val target = root.resolve(relative).normalize()
    target.takeIf { it.startsWith(root) && Files.isRegularFile(it) && it.toRealPath().startsWith(root) }
} catch (e: IOException) {
    null
} catch (e: InvalidPathException) {
    null
}

/**
 * Serves the viewer from the plugin classpath, the model's directory and the AI cache under [ORIGIN]
 * (docs/bridge.md, docs/image-to-3d.md). Other network requests are cancelled: the viewer works offline only.
 */
internal class ViewerRequestHandler(private val model: VirtualFile, private val ai: AiModels = AiModels.default()) : CefRequestHandlerAdapter() {
    private val modelDir: Path? = model.parent?.let { it.fileSystem.getNioPath(it) }

    private val serving = object : CefResourceRequestHandlerAdapter() {
        override fun getResourceHandler(browser: CefBrowser?, frame: CefFrame?, request: CefRequest): CefResourceHandler =
            StreamResourceHandler(request.url)
    }

    private val blocking = object : CefResourceRequestHandlerAdapter() {
        override fun onBeforeResourceLoad(browser: CefBrowser?, frame: CefFrame?, request: CefRequest?) = true
    }

    override fun getResourceRequestHandler(
        browser: CefBrowser?,
        frame: CefFrame?,
        request: CefRequest,
        isNavigation: Boolean,
        isDownload: Boolean,
        requestInitiator: String?,
        disableDefaultHandling: BoolRef?,
    ): CefResourceRequestHandler? {
        val url = request.url ?: return null
        return when {
            url.startsWith("$ORIGIN/") -> serving
            url.substringBefore(':').lowercase() in NETWORK_SCHEMES -> blocking
            else -> null // data:, blob: and the like stay inside the browser
        }
    }

    private fun open(url: String): Resource? {
        val path = decodePath(url) ?: return null
        if (path.startsWith("/viewer/")) {
            if (path.split('/').any { it == ".." }) return null
            val stream = ViewerRequestHandler::class.java.getResourceAsStream(path) ?: return null
            return Resource(stream, contentType(path), -1)
        }
        if (path.startsWith("/ai/")) {
            val target = ai.servedFile(path.removePrefix("/ai/")) ?: return null
            return Resource(Files.newInputStream(target), contentType(path), Files.size(target))
        }
        val relative = path.removePrefix("/model/").takeIf { it != path } ?: return null
        if (modelDir == null) {
            // Not on the local disk (e.g. inside an archive): only the model itself can be served.
            return if (relative == model.name) Resource(model.inputStream, contentType(relative), model.length) else null
        }
        val target = resolveInside(modelDir, relative) ?: return null
        return Resource(Files.newInputStream(target), contentType(relative), Files.size(target))
    }

    private class Resource(val stream: InputStream, val mimeType: String, val length: Long)

    /** Streams one response; opens the source only when CEF starts the request and closes it on end or cancel. */
    private inner class StreamResourceHandler(private val url: String) : CefResourceHandlerAdapter() {
        @Volatile
        private var resource: Resource? = null

        override fun processRequest(request: CefRequest, callback: CefCallback): Boolean {
            resource = try {
                open(url)
            } catch (e: IOException) {
                null
            }
            callback.Continue()
            return true
        }

        override fun getResponseHeaders(response: CefResponse, responseLength: IntRef, redirectUrl: StringRef) {
            val res = resource
            // Cross-origin isolation lets onnxruntime-web use WASM threads (docs/image-to-3d.md).
            response.setHeaderByName("Cross-Origin-Opener-Policy", "same-origin", true)
            response.setHeaderByName("Cross-Origin-Embedder-Policy", "require-corp", true)
            if (res == null) {
                response.status = 404
                response.mimeType = "text/plain"
                responseLength.set(0)
                return
            }
            response.status = 200
            response.mimeType = res.mimeType
            response.setHeaderByName("Cache-Control", "no-cache", true)
            responseLength.set(if (res.length in 0..Int.MAX_VALUE) res.length.toInt() else -1)
        }

        override fun readResponse(dataOut: ByteArray, bytesToRead: Int, bytesRead: IntRef, callback: CefCallback): Boolean {
            val read = try {
                resource?.stream?.read(dataOut, 0, bytesToRead) ?: -1
            } catch (e: IOException) {
                -1
            }
            if (read > 0) {
                bytesRead.set(read)
                return true
            }
            bytesRead.set(0)
            cancel()
            return false
        }

        override fun cancel() {
            runCatching { resource?.stream?.close() }
            resource = null
        }
    }
}
