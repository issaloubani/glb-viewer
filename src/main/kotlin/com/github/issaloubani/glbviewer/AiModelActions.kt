package com.github.issaloubani.glbviewer

import com.intellij.notification.NotificationType
import com.intellij.openapi.actionSystem.ActionUpdateThread
import com.intellij.openapi.actionSystem.AnActionEvent
import com.intellij.openapi.diagnostic.logger
import com.intellij.openapi.fileChooser.FileChooser
import com.intellij.openapi.fileChooser.FileChooserDescriptorFactory
import com.intellij.openapi.progress.ProgressIndicator
import com.intellij.openapi.progress.Task
import com.intellij.openapi.project.DumbAwareAction
import com.intellij.openapi.project.Project
import com.intellij.openapi.ui.Messages
import com.intellij.openapi.util.text.StringUtil
import java.io.IOException

private val LOG = logger<AiModels>()

/** Asks for consent, then downloads the AI files in a background task. Call on the EDT; [onDone] gets null or an error. */
internal fun askAndDownloadAiModels(project: Project?, onDone: (String?) -> Unit) {
    val models = AiModels.default()
    val answer = Messages.showOkCancelDialog(project, consentText(models), "Download AI Models (Image to 3D)",
        "Download", "Cancel", Messages.getQuestionIcon())
    if (answer != Messages.OK) return onDone("Download cancelled")
    runAiTask(project, "Downloading AI models for Image to 3D", "Download cancelled", onDone) { models.download(it) }
}

private fun consentText(models: AiModels) = """
    Image to 3D needs 5 AI model files, ${StringUtil.formatFileSize(models.totalSize)} in total.

    They are downloaded once and stored locally on this computer at:
    ${models.dir}
    All projects reuse them: there is no re-download. Tools | GLB Viewer: Delete AI Model Files removes them.

    Licences: TripoSR (MIT), IS-Net (Apache-2.0), ONNX Runtime (MIT).
    Generation runs on this computer: the image never leaves your computer.

    You can also download the pack as one file (glb-viewer-ai-pack-v1.zip) and use Import AI Model Pack… instead.
""".trimIndent()

/** Lets the user pick a pack zip and imports it in a background task. Call on the EDT; [onDone] gets null or an error. */
internal fun chooseAndImportAiPack(project: Project?, onDone: (String?) -> Unit) {
    val descriptor = FileChooserDescriptorFactory.createSingleFileDescriptor("zip").withTitle("Import AI Model Pack")
    val zip = FileChooser.chooseFile(descriptor, project, null) ?: return onDone("Import cancelled")
    val path = zip.fileSystem.getNioPath(zip) ?: return onDone("Choose a zip file on the local disk")
    runAiTask(project, "Importing AI model pack", "Import cancelled", onDone) { AiModels.default().importPack(path, it) }
}

private fun runAiTask(project: Project?, title: String, cancelled: String, onDone: (String?) -> Unit, work: (ProgressIndicator) -> Unit) {
    object : Task.Backgroundable(project, title, true) {
        override fun run(indicator: ProgressIndicator) = work(indicator)
        override fun onSuccess() = onDone(null)
        override fun onCancel() = onDone(cancelled)
        override fun onThrowable(error: Throwable) {
            // The default would report an IDE error; network and hash failures are the user's to retry.
            LOG.warn("$title failed", error)
            onDone(error.message ?: error.javaClass.simpleName)
        }
    }.queue()
}

/** Tools | GLB Viewer: Import AI Model Pack… */
class ImportAiPackAction : DumbAwareAction() {
    override fun getActionUpdateThread() = ActionUpdateThread.BGT

    override fun actionPerformed(e: AnActionEvent) {
        chooseAndImportAiPack(e.project) { error ->
            if (error == "Import cancelled") return@chooseAndImportAiPack
            notificationGroup()
                .createNotification(error?.let { "Could not import the AI model pack: $it" } ?: "AI models imported",
                    if (error == null) NotificationType.INFORMATION else NotificationType.ERROR)
                .notify(e.project)
        }
    }
}

/** Tools | GLB Viewer: Delete AI Model Files */
class DeleteAiModelsAction : DumbAwareAction() {
    override fun getActionUpdateThread() = ActionUpdateThread.BGT

    override fun actionPerformed(e: AnActionEvent) {
        val models = AiModels.default()
        val size = models.storedSize()
        if (size == 0L) {
            Messages.showInfoMessage(e.project, "No AI model files are stored.", "Delete AI Model Files")
            return
        }
        val answer = Messages.showOkCancelDialog(e.project,
            "Delete the Image to 3D model files in\n${models.dir}?\nThis frees ${StringUtil.formatFileSize(size)}. " +
                "Image to 3D asks to download them again on next use.",
            "Delete AI Model Files", "Delete", "Cancel", Messages.getWarningIcon())
        if (answer != Messages.OK) return
        val (text, type) = try {
            "Freed ${StringUtil.formatFileSize(models.delete())}" to NotificationType.INFORMATION
        } catch (ex: IOException) {
            LOG.warn("Could not delete ${models.dir}", ex)
            "Could not delete the AI model files: ${ex.message}" to NotificationType.ERROR
        }
        notificationGroup().createNotification(text, type).notify(e.project)
    }
}
