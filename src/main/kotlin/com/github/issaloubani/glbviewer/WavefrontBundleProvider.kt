package com.github.issaloubani.glbviewer

import com.intellij.openapi.application.PathManager
import org.jetbrains.plugins.textmate.api.TextMateBundleProvider
import org.jetbrains.plugins.textmate.api.TextMateBundleProvider.PluginBundle
import java.nio.file.Files

/**
 * OBJ and MTL highlighting. TextMate takes only files that no real file type claims, so when the Wavefront OBJ plugin
 * is installed its file types win. TextMate reads bundles from disk: the bundle ships in the plugin folder next to lib/
 * (prepareSandbox in build.gradle.kts).
 */
class WavefrontBundleProvider : TextMateBundleProvider {
    override fun getBundles(): List<PluginBundle> {
        val dir = PathManager.getJarForClass(javaClass)?.parent?.parent?.resolve("textmate/wavefront")
        return listOfNotNull(dir?.takeIf { Files.isDirectory(it) }?.let { PluginBundle("OBJ and MTL (GLB Viewer)", it) })
    }
}
