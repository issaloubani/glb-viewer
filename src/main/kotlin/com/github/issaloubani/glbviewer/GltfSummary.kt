package com.github.issaloubani.glbviewer

import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.google.gson.stream.JsonReader
import com.google.gson.stream.JsonToken
import com.intellij.openapi.util.text.StringUtil
import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder

internal val GLTF_COUNTED_ARRAYS = listOf("meshes", "materials", "textures", "animations", "nodes")

private const val GLB_MAGIC = 0x46546C67 // "glTF"
private const val GLB_JSON_CHUNK = 0x4E4F534A // "JSON"

/**
 * Counts the top-level glTF arrays in [GLTF_COUNTED_ARRAYS] from a .glb ([binary]) or .gltf stream.
 * Streams the JSON and skips values, so embedded base64 buffers are never held in memory.
 */
internal fun readGltfCounts(input: InputStream, binary: Boolean): Map<String, Int> {
    val counts = GLTF_COUNTED_ARRAYS.associateWithTo(LinkedHashMap()) { 0 }
    val json = if (binary) glbJsonChunk(input) else input
    JsonReader(json.reader()).use { reader ->
        reader.beginObject()
        while (reader.hasNext()) {
            val name = reader.nextName()
            if (name !in counts || reader.peek() != JsonToken.BEGIN_ARRAY) {
                reader.skipValue()
                continue
            }
            var size = 0
            reader.beginArray()
            while (reader.hasNext()) {
                reader.skipValue()
                size++
            }
            reader.endArray()
            counts[name] = size
        }
    }
    return counts
}

/** The glTF JSON of a .glb ([binary]) or .gltf stream. A GLB JSON chunk over [MAX_GLTF_SCAN_BYTES] is refused. */
internal fun readGltfJson(input: InputStream, binary: Boolean): JsonObject {
    val json = if (binary) glbJsonChunk(input, MAX_GLTF_SCAN_BYTES) else input
    return JsonParser.parseReader(json.reader()).asJsonObject
}

/** URIs of the top-level `buffers` of a .gltf stream. Stops reading once the buffers array is done. */
internal fun readBufferUris(input: InputStream): List<String> {
    val uris = mutableListOf<String>()
    JsonReader(input.reader()).use { reader ->
        reader.beginObject()
        while (reader.hasNext()) {
            if (reader.nextName() != "buffers" || reader.peek() != JsonToken.BEGIN_ARRAY) {
                reader.skipValue()
                continue
            }
            reader.beginArray()
            while (reader.hasNext()) {
                if (reader.peek() != JsonToken.BEGIN_OBJECT) {
                    reader.skipValue()
                    continue
                }
                reader.beginObject()
                while (reader.hasNext()) {
                    if (reader.nextName() == "uri" && reader.peek() == JsonToken.STRING) uris += reader.nextString() else reader.skipValue()
                }
                reader.endObject()
            }
            return uris
        }
    }
    return uris
}

/** The JSON chunk of a GLB container: 12-byte header, then chunk length and type, then the chunk. */
private fun glbJsonChunk(input: InputStream, maxLength: Long = Long.MAX_VALUE): InputStream {
    val header = ByteBuffer.wrap(input.readNBytes(20)).order(ByteOrder.LITTLE_ENDIAN)
    if (header.limit() < 20 || header.getInt(0) != GLB_MAGIC || header.getInt(16) != GLB_JSON_CHUNK) {
        throw IOException("Not a GLB file")
    }
    val length = header.getInt(12)
    if (length < 0) throw IOException("Invalid GLB JSON chunk length")
    if (length > maxLength) throw IOException("GLB JSON chunk is larger than ${StringUtil.formatFileSize(maxLength)}")
    return ByteArrayInputStream(input.readNBytes(length))
}
