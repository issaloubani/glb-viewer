package com.github.issaloubani.glbviewer

import com.intellij.openapi.fileTypes.FileType
import com.intellij.openapi.fileTypes.FileTypeRegistry
import com.intellij.openapi.util.IconLoader
import com.intellij.openapi.util.io.ByteSequence
import com.intellij.openapi.vfs.VirtualFile
import javax.swing.Icon

object GLBFileType : FileType {
    internal val icon =IconLoader.getIcon("/icons/glbFile.svg", GLBFileType::class.java)

    override fun getName() = "GLB"
    override fun getDescription() = "glTF binary 3D model"
    override fun getDefaultExtension() = "glb"
    override fun getIcon(): Icon = icon
    override fun isBinary() = true
}

/** Without a registered type the IDE asks the user to pick one before any editor opens a .stl file. */
object STLFileType : FileType {
    override fun getName() = "STL"
    override fun getDescription() = "STL 3D model"
    override fun getDefaultExtension() = "stl"
    override fun getIcon(): Icon = GLBFileType.icon
    override fun isBinary() = true
}

/** Binary PLY needs a type for the same reason as STL. [PLYDetector] assigns it, so no extension is registered. */
object PLYFileType : FileType {
    override fun getName() = "PLY Model"
    override fun getDescription() = "PLY 3D model or point cloud"
    override fun getDefaultExtension() = "ply"
    override fun getIcon(): Icon = GLBFileType.icon
    override fun isBinary() = true
}

/** Detectors only see files no extension mapping claims, so another plugin's .ply type always wins over this one. */
class PLYDetector : FileTypeRegistry.FileTypeDetector {
    override fun detect(file: VirtualFile, firstBytes: ByteSequence, firstCharsIfText: CharSequence?): FileType? =
        PLYFileType.takeIf { file.extension.equals("ply", ignoreCase = true) }

    override fun getDesiredContentPrefixLength() = 0
}
