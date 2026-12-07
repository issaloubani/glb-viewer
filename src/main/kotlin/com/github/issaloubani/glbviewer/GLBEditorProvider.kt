package com.github.issaloubani.glbviewer

import com.google.gson.stream.JsonReader
import com.google.gson.stream.JsonToken
import com.intellij.openapi.fileEditor.FileEditor
import com.intellij.openapi.fileEditor.FileEditorPolicy
import com.intellij.openapi.fileEditor.FileEditorProvider
import com.intellij.openapi.fileEditor.TextEditor
import com.intellij.openapi.fileEditor.TextEditorWithPreview
import com.intellij.openapi.fileEditor.impl.text.TextEditorProvider
import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.project.Project
import com.intellij.openapi.vfs.VirtualFile
import java.io.IOException

private val MODEL_EXTENSIONS = setOf("glb", "gltf", "obj", "stl", "ply", "json")
private const val THREE_JSON_SNIFF_BYTES = 8 * 1024

/** Lower-case extension of a model file the viewer can show, or null. A .json is a model only if [isThreeJsModel]. */
internal val VirtualFile.modelExtension: String?
    get() = extension?.lowercase()?.takeIf { it in MODEL_EXTENSIONS }

/** Viewer-only editor for binary models. Accepts by extension, so no file type is claimed for obj/gltf/json. */
class GLBEditorProvider : FileEditorProvider, DumbAware {
    override fun accept(project: Project, file: VirtualFile) = when (file.modelExtension) {
        "glb", "stl", "ply" -> true
        // Text models may be detected as binary or be too large for a text editor: then show only the viewer.
        "gltf", "obj" -> !TextEditorProvider.getInstance().accept(project, file)
        "json" -> isThreeJsModel(file) && !TextEditorProvider.getInstance().accept(project, file)
        else -> file.fileType == GltfBufferFileType && owningGltf(file) != null
    }

    // A glTF buffer shows the model that uses it.
    override fun createEditor(project: Project, file: VirtualFile): FileEditor =
        GLBEditor(project, file, model = owningGltf(file) ?: file)
    override fun getEditorTypeId() = "GLB_EDITOR"
    override fun getPolicy() = FileEditorPolicy.HIDE_DEFAULT_EDITOR
}

/** Text editor plus 3D preview for .gltf, .obj and three.js .json; the text editor is part of the split, so the text stays editable. */
class GltfEditorProvider : FileEditorProvider, DumbAware {
    override fun accept(project: Project, file: VirtualFile) = when (file.modelExtension) {
        "gltf", "obj" -> true
        "json" -> isThreeJsModel(file)
        else -> false
    } && TextEditorProvider.getInstance().accept(project, file)

    override fun createEditor(project: Project, file: VirtualFile): FileEditor = TextEditorWithPreview(
        TextEditorProvider.getInstance().createEditor(project, file) as TextEditor,
        GLBEditor(project, file),
        // Shown on the editor's tab when another plugin adds its own editor (Wavefront OBJ: "Wavefront OBJ Editor").
        when (file.modelExtension) {
            "obj" -> "OBJ Editor (GLB Viewer)"
            "json" -> "three.js JSON Editor"
            else -> "glTF Editor"
        },
    )

    override fun getEditorTypeId() = "GLTF_SPLIT_EDITOR"
    override fun getPolicy() = FileEditorPolicy.HIDE_DEFAULT_EDITOR
}

/** A .json that starts like a three.js JSON model. Reads only the first bytes, so ordinary JSON keeps the JSON editor. */
internal fun isThreeJsModel(file: VirtualFile): Boolean = file.modelExtension == "json" && try {
    threeJsModelType(file.inputStream.use { it.readNBytes(THREE_JSON_SNIFF_BYTES) }) != null
} catch (e: IOException) {
    false
}

/**
 * Top-level `metadata.type` of a JSON [head] (possibly cut off) if it is a three.js model type: "Object" (Object/Scene
 * format) or "BufferGeometry". three.js writes `metadata` first, so the head is enough; null if it isn't found in it.
 * A numeric `metadata.version`, which every three.js `toJSON` writes, is required too, so other JSON that merely has a
 * `metadata.type` keeps its normal editor.
 */
internal fun threeJsModelType(head: ByteArray): String? = try {
    JsonReader(head.inputStream().reader()).use { reader ->
        reader.beginObject()
        while (reader.hasNext()) {
            if (reader.nextName() != "metadata" || reader.peek() != JsonToken.BEGIN_OBJECT) {
                reader.skipValue()
                continue
            }
            reader.beginObject()
            var type: String? = null
            var versioned = false
            while (reader.hasNext()) {
                val name = reader.nextName()
                if (name == "type" && reader.peek() == JsonToken.STRING) type = reader.nextString()
                else {
                    if (name == "version" && reader.peek() == JsonToken.NUMBER) versioned = true
                    reader.skipValue()
                }
            }
            return type.takeIf { versioned && (it == "Object" || it == "BufferGeometry") }
        }
        null
    }
} catch (e: IOException) {
    null // cut off before metadata, or not JSON
} catch (e: IllegalStateException) {
    null // top level is not an object
}
