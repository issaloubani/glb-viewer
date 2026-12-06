package com.github.issaloubani.glbviewer

import com.intellij.openapi.fileTypes.FileType
import com.intellij.openapi.util.IconLoader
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
