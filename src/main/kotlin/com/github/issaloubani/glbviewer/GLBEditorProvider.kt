package com.github.issaloubani.glbviewer

import com.intellij.openapi.fileEditor.FileEditor
import com.intellij.openapi.fileEditor.FileEditorPolicy
import com.intellij.openapi.fileEditor.FileEditorProvider
import com.intellij.openapi.fileEditor.TextEditor
import com.intellij.openapi.fileEditor.TextEditorWithPreview
import com.intellij.openapi.fileEditor.impl.text.TextEditorProvider
import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.project.Project
import com.intellij.openapi.vfs.VirtualFile

private val MODEL_EXTENSIONS = setOf("glb", "gltf", "obj", "stl")

/** Lower-case extension of a model file the viewer can show, or null. */
internal val VirtualFile.modelExtension: String?
    get() = extension?.lowercase()?.takeIf { it in MODEL_EXTENSIONS }

/** Viewer-only editor for binary models. Accepts by extension, so no file type is claimed for obj/stl/gltf. */
class GLBEditorProvider : FileEditorProvider, DumbAware {
    override fun accept(project: Project, file: VirtualFile) = when (file.modelExtension) {
        "glb", "obj", "stl" -> true
        // .gltf is JSON, but it may be detected as binary or be too large for a text editor: then show only the viewer.
        "gltf" -> !TextEditorProvider.getInstance().accept(project, file)
        else -> file.fileType == GltfBufferFileType && owningGltf(file) != null
    }

    // A glTF buffer shows the model that uses it.
    override fun createEditor(project: Project, file: VirtualFile): FileEditor =
        GLBEditor(project, file, model = owningGltf(file) ?: file)
    override fun getEditorTypeId() = "GLB_EDITOR"
    override fun getPolicy() = FileEditorPolicy.HIDE_DEFAULT_EDITOR
}

/** JSON text editor plus 3D preview for .gltf; the text editor is part of the split, so the JSON stays editable. */
class GltfEditorProvider : FileEditorProvider, DumbAware {
    override fun accept(project: Project, file: VirtualFile) =
        file.modelExtension == "gltf" && TextEditorProvider.getInstance().accept(project, file)

    override fun createEditor(project: Project, file: VirtualFile): FileEditor = TextEditorWithPreview(
        TextEditorProvider.getInstance().createEditor(project, file) as TextEditor,
        GLBEditor(project, file),
        "glTF Editor",
    )

    override fun getEditorTypeId() = "GLTF_SPLIT_EDITOR"
    override fun getPolicy() = FileEditorPolicy.HIDE_DEFAULT_EDITOR
}
