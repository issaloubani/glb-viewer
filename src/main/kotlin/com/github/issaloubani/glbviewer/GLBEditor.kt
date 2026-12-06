package com.github.issaloubani.glbviewer

import com.intellij.openapi.fileEditor.FileEditor
import com.intellij.openapi.fileEditor.FileEditorState
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Disposer
import com.intellij.openapi.util.UserDataHolderBase
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.ui.jcef.JBCefApp
import java.beans.PropertyChangeListener
import javax.swing.JComponent

class GLBEditor(project: Project, private val file: VirtualFile) : UserDataHolderBase(), FileEditor {
    private val component: JComponent =
        if (JBCefApp.isSupported()) ViewerPanel(project, file).also { Disposer.register(this, it) }.component
        else fallbackPanel(file)

    init {
        countViewerOpen(project)
    }

    override fun getComponent() = component
    override fun getPreferredFocusedComponent() = component
    override fun getName() = "3D Preview"
    override fun getFile() = file
    override fun isValid() = file.isValid
    override fun isModified() = false
    override fun setState(state: FileEditorState) {}
    override fun addPropertyChangeListener(listener: PropertyChangeListener) {}
    override fun removePropertyChangeListener(listener: PropertyChangeListener) {}
    override fun dispose() {}
}
