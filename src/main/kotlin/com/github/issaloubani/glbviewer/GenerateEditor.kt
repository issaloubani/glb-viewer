package com.github.issaloubani.glbviewer

import com.intellij.openapi.Disposable
import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.actionSystem.CommonDataKeys
import com.intellij.openapi.fileEditor.FileEditor
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.fileEditor.FileEditorPolicy
import com.intellij.openapi.fileEditor.FileEditorProvider
import com.intellij.openapi.fileEditor.FileEditorState
import com.intellij.openapi.fileTypes.PlainTextFileType
import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.project.DumbAwareAction
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.Disposer
import com.intellij.openapi.util.UserDataHolderBase
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.testFramework.LightVirtualFile
import com.intellij.ui.components.JBLabel
import com.intellij.ui.jcef.JBCefApp
import com.intellij.util.ui.JBUI
import java.beans.PropertyChangeListener
import java.net.URLEncoder
import javax.swing.JComponent
import javax.swing.SwingConstants

private val IMAGE_EXTENSIONS = setOf("png", "jpg", "jpeg", "webp")
private const val NO_JCEF = "Image to 3D needs JCEF (the IDE's built-in browser), which is not available in this IDE."

/** An image on the local disk that Image to 3D can start from; the .glb is written next to it. */
internal val VirtualFile.isGenerateSource: Boolean
    get() = !isDirectory && isInLocalFileSystem && extension?.lowercase() in IMAGE_EXTENSIONS

/** The tab of the generate page for [image]. A light file: nothing on disk, nothing restored after a restart. */
internal class GenerateFile(val image: VirtualFile) :
    // Plain text type, not the image's: the IDE's image editor must not claim this tab. Its text editor is hidden.
    LightVirtualFile("Image to 3D: ${image.name}", PlainTextFileType.INSTANCE, "") {
    init {
        isWritable = false
    }
}

/** Opens the generate page for [image], or focuses its tab if it is open already. */
internal fun openGenerateEditor(project: Project, image: VirtualFile) {
    val manager = FileEditorManager.getInstance(project)
    val file = manager.openFiles.filterIsInstance<GenerateFile>().find { it.image == image } ?: GenerateFile(image)
    manager.openFile(file, true)
}

/** Generate 3D Model (Beta)… on images in the project view, editor tabs and the Tools menu. */
class GenerateModelAction : DumbAwareAction() {
    override fun getActionUpdateThread() = ActionUpdateThread.BGT

    override fun update(e: AnActionEvent) {
        e.presentation.isEnabledAndVisible = e.project != null && e.getData(CommonDataKeys.VIRTUAL_FILE)?.isGenerateSource == true
    }

    override fun actionPerformed(e: AnActionEvent) {
        val image = e.getData(CommonDataKeys.VIRTUAL_FILE)?.takeIf { it.isGenerateSource } ?: return
        openGenerateEditor(e.project ?: return, image)
    }
}

class GenerateEditorProvider : FileEditorProvider, DumbAware {
    override fun accept(project: Project, file: VirtualFile) = file is GenerateFile
    override fun createEditor(project: Project, file: VirtualFile): FileEditor = GenerateEditor(project, file as GenerateFile)
    override fun getEditorTypeId() = "GLB_GENERATE"
    override fun getPolicy() = FileEditorPolicy.HIDE_DEFAULT_EDITOR
}

/** The generate page (docs/image-to-3d.md) in a tab. */
internal class GenerateEditor(project: Project, private val file: GenerateFile) : UserDataHolderBase(), FileEditor {
    private val component: JComponent =
        if (JBCefApp.isSupported()) GeneratePanel(project, file.image).also { Disposer.register(this, it) }.component
        else JBLabel(NO_JCEF, SwingConstants.CENTER).apply { border = JBUI.Borders.empty(16) }

    override fun getComponent() = component
    override fun getPreferredFocusedComponent() = component
    override fun getName() = "Image to 3D"
    override fun getFile() = file
    override fun isValid() = file.image.isValid
    override fun isModified() = false
    override fun setState(state: FileEditorState) {}
    override fun addPropertyChangeListener(listener: PropertyChangeListener) {}
    override fun removePropertyChangeListener(listener: PropertyChangeListener) {}
    override fun dispose() {}
}

/** The page loads [image] through `/model/`, as the viewer loads its model. */
private class GeneratePanel(project: Project, image: VirtualFile) : Disposable {
    private val handler: GenerateBridgeHandler = GenerateBridgeHandler(project, image) { page.runJsWhenShown(it) }
    private val page: BrowserPanel = BrowserPanel(image, "glbGenerate", generateUrl(image)) { handler.handle(it) }
    val component: JComponent get() = page.component

    init {
        Disposer.register(this, page)
    }

    override fun dispose() {}
}

private fun generateUrl(image: VirtualFile): String {
    val name = URLEncoder.encode(image.name, Charsets.UTF_8)
    val models = if (AiModels.default().isComplete()) 1 else 0
    return "$ORIGIN/viewer/generate.html?image=$name&models=$models&${Theme.current().toQuery()}"
}
