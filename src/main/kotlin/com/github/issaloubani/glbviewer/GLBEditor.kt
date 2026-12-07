package com.github.issaloubani.glbviewer

import com.intellij.openapi.fileEditor.FileEditor
import com.intellij.openapi.fileEditor.FileEditorState
import com.intellij.openapi.fileEditor.TextEditorWithPreview
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Disposer
import com.intellij.openapi.util.UserDataHolderBase
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.ui.jcef.JBCefApp
import java.awt.BorderLayout
import java.beans.PropertyChangeListener
import javax.swing.JComponent
import javax.swing.JPanel

/** Shows [model] in the tab of [file]; they differ when a glTF buffer (.bin) shows the .gltf that uses it. */
class GLBEditor(project: Project, private val file: VirtualFile, internal val model: VirtualFile = file) : UserDataHolderBase(), FileEditor {
    /** Null without JCEF. */
    internal val panel: ViewerPanel? =
        if (JBCefApp.isSupported()) ViewerPanel(project, model).also { Disposer.register(this, it) } else null
    private val viewer: JComponent = panel?.component ?: fallbackPanel(model)

    // The banner is built here: in 2024.2 EditorNotificationProvider only refreshes on file open for text editors.
    private val component: JComponent =
        if (model == file) viewer
        else JPanel(BorderLayout()).apply {
            add(bufferBanner(project, file, model), BorderLayout.NORTH)
            add(viewer, BorderLayout.CENTER)
        }

    init {
        countViewerOpen(project)
        if (file.modelExtension == "gltf") panel?.let { installCaretHighlight(project, file, this, it) }
    }

    override fun getComponent() = component
    override fun getPreferredFocusedComponent() = viewer
    override fun getName() = "3D Preview"
    override fun getFile() = file
    override fun isValid() = file.isValid
    override fun isModified() = false
    override fun setState(state: FileEditorState) {}
    override fun addPropertyChangeListener(listener: PropertyChangeListener) {}
    override fun removePropertyChangeListener(listener: PropertyChangeListener) {}
    override fun dispose() {}
}

/** The 3D view of a [GLBEditor], or of a split editor whose preview is one (the .gltf editor). */
internal val FileEditor.viewerPanel: ViewerPanel?
    get() = ((this as? TextEditorWithPreview)?.previewEditor ?: this).let { (it as? GLBEditor)?.panel }
