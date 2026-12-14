package com.github.issaloubani.glbviewer

import com.google.gson.JsonObject
import com.google.gson.JsonParseException
import com.google.gson.JsonParser
import com.intellij.ide.BrowserUtil
import com.intellij.openapi.diagnostic.logger
import com.intellij.openapi.project.Project
import com.intellij.openapi.vfs.VirtualFile

private val LOG = logger<BridgeHandler>()
private const val MAX_LOG_LENGTH = 2000

/** Handles messages the viewer sends through `window.__glbBridge`. They are untrusted input (docs/bridge.md). */
internal class BridgeHandler(private val project: Project, private val file: VirtualFile) {
    fun handle(raw: String) {
        val message = parseMessage(raw) ?: return
        when (message.string("type")) {
            "ready" -> LOG.debug("Viewer ready for ${file.name}")
            "loaded" -> LOG.debug("Loaded ${file.name}: ${message.get("stats")}")
            "error" -> message.string("message")?.let { LOG.warn("Viewer could not load ${file.name}: ${it.take(MAX_LOG_LENGTH)}") }
            "screenshot" -> message.string("dataUrl")?.let { handleScreenshot(project, file, it) }
            "openUrl" -> if (message.string("url") == DONATE_URL) BrowserUtil.browse(DONATE_URL)
            "log" -> logPageMessage(message)
        }
    }
}

/** The JSON object a page sent, or null (logged) if it is not one. */
internal fun parseMessage(raw: String): JsonObject? {
    val message = try {
        JsonParser.parseString(raw).takeIf { it.isJsonObject }?.asJsonObject
    } catch (e: JsonParseException) {
        null
    }
    if (message == null) LOG.warn("Ignoring malformed viewer message")
    return message
}

/** Writes a page's `{type:"log"}` message to the IDE log. */
internal fun logPageMessage(message: JsonObject) {
    val text = message.string("message")?.let { "Viewer: ${it.take(MAX_LOG_LENGTH)}" } ?: return
    // LOG.error would raise the IDE's exception balloon for viewer-side problems, so errors are logged as warnings.
    if (message.string("level").let { it == "warn" || it == "error" }) LOG.warn(text) else LOG.info(text)
}

internal fun JsonObject.string(name: String): String? =
    get(name)?.takeIf { it.isJsonPrimitive && it.asJsonPrimitive.isString }?.asString
