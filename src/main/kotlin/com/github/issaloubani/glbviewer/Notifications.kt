package com.github.issaloubani.glbviewer

import com.intellij.ide.BrowserUtil
import com.intellij.ide.util.PropertiesComponent
import com.intellij.notification.NotificationAction
import com.intellij.notification.NotificationGroup
import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.project.Project

internal const val DONATE_URL = "https://github.com/issaloubani/glb-viewer#support-the-project"

private const val OPENS_KEY = "com.github.issaloubani.glbviewer.viewerOpens"
private const val NUDGE_AT_OPEN = 10

/** Declared in plugin.xml. */
internal fun notificationGroup(): NotificationGroup =
    NotificationGroupManager.getInstance().getNotificationGroup("GLB Viewer")

/** Counts viewer opens and asks for support once, on the 10th open. */
internal fun countViewerOpen(project: Project) {
    val properties = PropertiesComponent.getInstance()
    val opens = properties.getInt(OPENS_KEY, 0) + 1
    if (opens > NUDGE_AT_OPEN) return // counting stops once the nudge was shown
    properties.setValue(OPENS_KEY, opens, 0)
    if (opens < NUDGE_AT_OPEN) return
    notificationGroup()
        .createNotification("Enjoying GLB Viewer? It's free and maintained by one developer.", NotificationType.INFORMATION)
        .addAction(NotificationAction.createSimpleExpiring("Support ♥") { BrowserUtil.browse(DONATE_URL) })
        .addAction(NotificationAction.createSimpleExpiring("Don't show again") {})
        .notify(project)
}
