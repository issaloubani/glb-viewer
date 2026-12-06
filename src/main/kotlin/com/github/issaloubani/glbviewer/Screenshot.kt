package com.github.issaloubani.glbviewer

import com.intellij.notification.NotificationAction
import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.diagnostic.logger
import com.intellij.openapi.fileChooser.FileChooserFactory
import com.intellij.openapi.fileChooser.FileSaverDescriptor
import com.intellij.openapi.ide.CopyPasteManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VirtualFile
import java.awt.Image
import java.awt.datatransfer.DataFlavor
import java.awt.datatransfer.Transferable
import java.awt.datatransfer.UnsupportedFlavorException
import java.io.ByteArrayInputStream
import java.io.IOException
import java.util.Base64
import javax.imageio.ImageIO

private val LOG = logger<BridgeHandler>()
private const val PNG_DATA_URL_PREFIX = "data:image/png;base64,"

/** Copies the viewer's PNG screenshot to the clipboard and offers "Save as…" in a balloon. Call off the EDT. */
internal fun handleScreenshot(project: Project, model: VirtualFile, dataUrl: String) {
    if (!dataUrl.startsWith(PNG_DATA_URL_PREFIX)) {
        LOG.warn("Ignoring screenshot that is not a PNG data URL")
        return
    }
    val png = try {
        Base64.getDecoder().decode(dataUrl.substring(PNG_DATA_URL_PREFIX.length))
    } catch (e: IllegalArgumentException) {
        LOG.warn("Ignoring screenshot with invalid base64", e)
        return
    }
    val image = try {
        ImageIO.read(ByteArrayInputStream(png))
    } catch (e: IOException) {
        null
    }
    if (image == null) {
        LOG.warn("Ignoring screenshot that is not a readable PNG")
        return
    }
    ApplicationManager.getApplication().invokeLater({
        CopyPasteManager.getInstance().setContents(ImageTransferable(image))
        notificationGroup()
            .createNotification("Screenshot copied to clipboard", NotificationType.INFORMATION)
            .addAction(NotificationAction.createSimpleExpiring("Save as…") { saveScreenshot(project, model, png) })
            .notify(project)
    }, project.disposed)
}

private fun saveScreenshot(project: Project, model: VirtualFile, png: ByteArray) {
    // shortcut: 2024.2 and 2024.3 have only this constructor, deprecated since 2025.1. Once sinceBuild is 251,
    // use FileSaverDescriptor(title, description).withExtensionFilter("png").
    val target = FileChooserFactory.getInstance()
        .createSaveFileDialog(FileSaverDescriptor("Save Screenshot", "Save the 3D preview as a PNG image", "png"), project)
        .save(model.parent, "${model.nameWithoutExtension}-screenshot.png")
        ?: return
    ApplicationManager.getApplication().executeOnPooledThread {
        try {
            target.file.writeBytes(png)
            LocalFileSystem.getInstance().refreshIoFiles(listOf(target.file))
        } catch (e: IOException) {
            LOG.warn("Could not save screenshot to ${target.file}", e)
            notificationGroup()
                .createNotification("Could not save screenshot: ${e.message}", NotificationType.ERROR)
                .notify(project)
        }
    }
}

private class ImageTransferable(private val image: Image) : Transferable {
    override fun getTransferDataFlavors() = arrayOf(DataFlavor.imageFlavor)
    override fun isDataFlavorSupported(flavor: DataFlavor) = flavor == DataFlavor.imageFlavor
    override fun getTransferData(flavor: DataFlavor): Any =
        if (isDataFlavorSupported(flavor)) image else throw UnsupportedFlavorException(flavor)
}
