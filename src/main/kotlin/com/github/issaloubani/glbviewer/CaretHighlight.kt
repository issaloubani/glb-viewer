package com.github.issaloubani.glbviewer

import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.editor.EditorFactory
import com.intellij.openapi.editor.event.CaretEvent
import com.intellij.openapi.editor.event.CaretListener
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.fileEditor.TextEditorWithPreview
import com.intellij.openapi.project.Project
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.util.Alarm

private const val CARET_DELAY_MS = 250

/**
 * Highlights the material, mesh or node whose JSON holds the caret of the .gltf text editor that shares a split editor
 * with [preview]. Each preview listens for itself, so two split editors of one file each drive their own 3D view.
 */
internal fun installCaretHighlight(project: Project, file: VirtualFile, preview: GLBEditor, panel: ViewerPanel) {
    val alarm = Alarm(preview)
    var generation = 0
    EditorFactory.getInstance().eventMulticaster.addCaretListener(object : CaretListener {
        override fun caretPositionChanged(event: CaretEvent) {
            val editor = event.editor
            if (FileDocumentManager.getInstance().getFile(editor.document) != file) return
            alarm.cancelAllRequests()
            alarm.addRequest({
                val ownSplit = FileEditorManager.getInstance(project).getAllEditors(file)
                    .any { it is TextEditorWithPreview && it.previewEditor === preview && it.editor === editor }
                val text = editor.document.immutableCharSequence
                if (!ownSplit || editor.isDisposed || text.length > MAX_GLTF_SCAN_BYTES) return@addRequest
                val offset = editor.caretModel.offset
                val id = ++generation
                // Scanning up to 10 MB of JSON stays off the EDT; the snapshot needs no read action.
                ApplicationManager.getApplication().executeOnPooledThread {
                    val target = highlightTargetAt(gltfArrayElements(text), offset)
                    ApplicationManager.getApplication().invokeLater({
                        if (id == generation && !editor.isDisposed) panel.highlight(target?.first, target?.second ?: -1)
                    }, ModalityState.any())
                }
            }, CARET_DELAY_MS)
        }
    }, preview)
}
