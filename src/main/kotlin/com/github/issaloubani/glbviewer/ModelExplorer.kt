package com.github.issaloubani.glbviewer

import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import com.google.gson.JsonPrimitive
import com.intellij.ide.util.treeView.TreeState
import com.intellij.openapi.Disposable
import com.intellij.openapi.actionSystem.CommonShortcuts
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.application.ModalityState
import com.intellij.openapi.diagnostic.logger
import com.intellij.openapi.editor.EditorFactory
import com.intellij.openapi.editor.event.DocumentEvent
import com.intellij.openapi.editor.event.DocumentListener
import com.intellij.openapi.fileEditor.FileDocumentManager
import com.intellij.openapi.fileEditor.FileEditor
import com.intellij.openapi.fileEditor.FileEditorManager
import com.intellij.openapi.fileEditor.FileEditorManagerEvent
import com.intellij.openapi.fileEditor.FileEditorManagerListener
import com.intellij.openapi.fileEditor.OpenFileDescriptor
import com.intellij.openapi.fileEditor.TextEditorWithPreview
import com.intellij.openapi.project.DumbAware
import com.intellij.openapi.project.DumbAwareAction
import com.intellij.openapi.project.Project
import com.intellij.openapi.util.text.StringUtil
import com.intellij.openapi.vfs.VirtualFile
import com.intellij.openapi.vfs.VirtualFileManager
import com.intellij.openapi.vfs.newvfs.BulkFileListener
import com.intellij.openapi.vfs.newvfs.events.VFileEvent
import com.intellij.openapi.wm.ToolWindow
import com.intellij.openapi.wm.ToolWindowFactory
import com.intellij.ui.ColoredTreeCellRenderer
import com.intellij.ui.DoubleClickListener
import com.intellij.ui.ScrollPaneFactory
import com.intellij.ui.SimpleTextAttributes
import com.intellij.ui.TreeSpeedSearch
import com.intellij.ui.content.ContentFactory
import com.intellij.ui.treeStructure.Tree
import com.intellij.util.Alarm
import com.intellij.util.ui.tree.TreeUtil
import java.awt.event.MouseEvent
import java.io.IOException
import javax.swing.JTree
import javax.swing.tree.DefaultMutableTreeNode
import javax.swing.tree.DefaultTreeModel
import javax.swing.tree.TreeSelectionModel

private val LOG = logger<ModelExplorerFactory>()
private const val REFRESH_DELAY_MS = 500
private const val NO_MODEL = "Open a .gltf or .glb file to see its structure"
private val COMPONENT_TYPES =
    mapOf(5120 to "BYTE", 5121 to "UNSIGNED_BYTE", 5122 to "SHORT", 5123 to "UNSIGNED_SHORT", 5125 to "UNSIGNED_INT", 5126 to "FLOAT")

/** The Model Explorer tool window: the glTF structure of the model in the selected editor. */
// Without this, Kotlin adds bridges to every default method of ToolWindowFactory, some of them internal or deprecated.
@JvmDefaultWithoutCompatibility
class ModelExplorerFactory : ToolWindowFactory, DumbAware {
    override fun createToolWindowContent(project: Project, toolWindow: ToolWindow) {
        val explorer = ModelExplorer(project, toolWindow.disposable)
        toolWindow.contentManager.addContent(ContentFactory.getInstance().createContent(explorer.component, null, false))
    }
}

/** A tree row. [section] and [index] name its glTF object; [offset] is where that object starts in the .gltf text. */
private class Item(val text: String, val detail: String = "", val section: String? = null, val index: Int = -1, val offset: Int? = null) {
    override fun toString() = text // TreeState matches rows by it
}

private class ModelExplorer(private val project: Project, disposable: Disposable) {
    private val tree = Tree(DefaultTreeModel(DefaultMutableTreeNode()))
    val component = ScrollPaneFactory.createScrollPane(tree, true)
    private val refreshAlarm = Alarm(disposable)
    private var editor: FileEditor? = null
    private var model: VirtualFile? = null
    private var generation = 0
    private var replacing = false

    init {
        tree.isRootVisible = false
        tree.showsRootHandles = true
        tree.selectionModel.selectionMode = TreeSelectionModel.SINGLE_TREE_SELECTION
        tree.cellRenderer = object : ColoredTreeCellRenderer() {
            override fun customizeCellRenderer(tree: JTree, value: Any?, selected: Boolean, expanded: Boolean, leaf: Boolean, row: Int, hasFocus: Boolean) {
                val item = TreeUtil.getUserObject(Item::class.java, value) ?: return
                append(item.text)
                if (item.detail.isNotEmpty()) append("  ${item.detail}", SimpleTextAttributes.GRAYED_ATTRIBUTES)
            }
        }
        TreeSpeedSearch.installOn(tree)
        tree.addTreeSelectionListener {
            // A rebuilt tree drops its selection; that must not clear a highlight the caret set.
            if (!replacing) highlight(selected())
        }
        object : DoubleClickListener() {
            override fun onDoubleClick(event: MouseEvent) = jump()
        }.installOn(tree)
        DumbAwareAction.create { jump() }.registerCustomShortcutSet(CommonShortcuts.ENTER, tree, disposable)

        val connection = project.messageBus.connect(disposable)
        connection.subscribe(FileEditorManagerListener.FILE_EDITOR_MANAGER, object : FileEditorManagerListener {
            override fun selectionChanged(event: FileEditorManagerEvent) = show(event.newEditor)
        })
        connection.subscribe(VirtualFileManager.VFS_CHANGES, object : BulkFileListener {
            override fun after(events: List<VFileEvent>) {
                if (model != null && events.any { it.file == model }) scheduleRefresh()
            }
        })
        EditorFactory.getInstance().eventMulticaster.addDocumentListener(object : DocumentListener {
            override fun documentChanged(event: DocumentEvent) {
                if (model != null && FileDocumentManager.getInstance().getFile(event.document) == model) scheduleRefresh()
            }
        }, disposable)
        show(FileEditorManager.getInstance(project).selectedEditor)
    }

    private fun selected(): Item? = TreeUtil.getUserObject(Item::class.java, tree.lastSelectedPathComponent)

    private fun highlight(item: Item?) = editor?.viewerPanel?.highlight(item?.section, item?.index ?: -1)

    private fun show(newEditor: FileEditor?) {
        if (selected()?.section in HIGHLIGHT_KINDS) highlight(null) // that highlight belongs to the editor being left
        editor = newEditor
        model = newEditor?.let { (it as? GLBEditor)?.model ?: it.file }?.takeIf { it.modelExtension == "gltf" || it.modelExtension == "glb" }
        refresh(keepState = false)
    }

    private fun scheduleRefresh() {
        refreshAlarm.cancelAllRequests()
        refreshAlarm.addRequest({ refresh(keepState = true) }, REFRESH_DELAY_MS)
    }

    private fun refresh(keepState: Boolean) {
        val file = model
        val id = ++generation
        if (file == null) return replace(null, NO_MODEL)
        // The editor text, unsaved edits included, so jump offsets match what the editor shows.
        val text = if (file.modelExtension == "gltf") FileDocumentManager.getInstance().getCachedDocument(file)?.immutableCharSequence else null
        if (!keepState) replace(null, "Reading ${file.name}…")
        ApplicationManager.getApplication().executeOnPooledThread {
            var error: String? = null
            val root = try {
                readTree(file, text)
            } catch (e: Exception) {
                LOG.info("Could not read the glTF structure of ${file.path}", e)
                error = e.message?.take(200) ?: e.javaClass.simpleName
                null
            }
            ApplicationManager.getApplication().invokeLater({
                // While the JSON is being edited it is often invalid for a moment: keep the last good tree then.
                if (id != generation || root == null && keepState) return@invokeLater
                replace(root, if (root != null) "No glTF objects in ${file.name}" else "Could not read ${file.name}", error, keepState)
            }, ModalityState.any())
        }
    }

    private fun replace(root: DefaultMutableTreeNode?, status: String, detail: String? = null, keepState: Boolean = false) {
        replacing = true
        try {
            val state = if (keepState) TreeState.createOn(tree) else null
            (tree.model as DefaultTreeModel).setRoot(root ?: DefaultMutableTreeNode())
            tree.emptyText.setText(status)
            if (detail != null) tree.emptyText.appendLine(detail, SimpleTextAttributes.GRAYED_ATTRIBUTES, null)
            state?.applyTo(tree)
        } finally {
            replacing = false
        }
    }

    private fun jump(): Boolean {
        val offset = selected()?.offset ?: return false // a .glb has no JSON text to show
        val file = model ?: return false
        (editor as? TextEditorWithPreview)?.takeIf { it.getLayout() == TextEditorWithPreview.Layout.SHOW_PREVIEW }
            ?.setLayout(TextEditorWithPreview.Layout.SHOW_EDITOR_AND_PREVIEW)
        OpenFileDescriptor(project, file, offset).navigate(true)
        return true
    }
}

/** The glTF structure of [file]. [text] is the editor text of a .gltf; its element offsets make rows navigable. */
private fun readTree(file: VirtualFile, text: CharSequence?): DefaultMutableTreeNode {
    val jsonSize = text?.length?.toLong() ?: if (file.modelExtension == "gltf") file.length else 0 // GLB: checked on read
    if (jsonSize > MAX_GLTF_SCAN_BYTES) throw IOException("The glTF JSON is larger than ${StringUtil.formatFileSize(MAX_GLTF_SCAN_BYTES)}")
    val json = if (text != null) JsonParser.parseString(text.toString()).asJsonObject
    else file.inputStream.use { readGltfJson(it, binary = file.modelExtension == "glb") }
    return GltfTree(json, if (text != null) gltfArrayElements(text) else emptyMap()).build()
}

private class GltfTree(private val json: JsonObject, private val offsets: Map<String, List<IntRange>>) {
    fun build() = DefaultMutableTreeNode().apply {
        json.obj("asset")?.let { add(DefaultMutableTreeNode(Item("Asset", details(it.string("version")?.let { v -> "glTF $v" }, it.string("generator"))))) }
        listOfNotNull(
            scenes(),
            section("Meshes", "meshes") { count(it.array("primitives"), "primitive") },
            section("Materials", "materials"),
            section("Textures", "textures") { details(it.int("source")?.let { s -> "image $s" }, it.int("sampler")?.let { s -> "sampler $s" }) },
            section("Images", "images") {
                details(it.string("uri")?.let(::uriText) ?: it.int("bufferView")?.let { v -> "bufferView $v" }, it.string("mimeType"))
            },
            section("Samplers", "samplers"),
            section("Accessors", "accessors") {
                details(it.string("type"), it.int("componentType")?.let(COMPONENT_TYPES::get), it.int("count")?.let { c -> "count $c" })
            },
            section("Buffer Views", "bufferViews") { details(it.int("buffer")?.let { b -> "buffer $b" }, size(it)) },
            section("Buffers", "buffers") { details(it.string("uri")?.let(::uriText), size(it)) },
            section("Animations", "animations") { count(it.array("channels"), "channel") },
        ).forEach { add(it) }
    }

    /** Scenes with their node hierarchy. Iterative and each node once, so cycles or shared nodes in a broken file stay cheap. */
    private fun scenes(): DefaultMutableTreeNode? {
        val scenes = json.array("scenes") ?: return null
        val header = section("Scenes", "scenes") ?: return null
        // shortcut: a node in several scenes shows under the first one only; track per scene if real files share nodes.
        val shown = HashSet<Int>()
        val stack = ArrayDeque<Pair<DefaultMutableTreeNode, Int>>()
        fun push(parent: DefaultMutableTreeNode, children: JsonArray?) = children?.ints()?.asReversed()?.forEach { stack.addLast(parent to it) }
        for (i in 0 until header.childCount) {
            push(header.getChildAt(i) as DefaultMutableTreeNode, scenes.objectAt(i)?.array("nodes"))
            while (stack.isNotEmpty()) {
                val (parent, node) = stack.removeLast()
                if (!shown.add(node)) continue
                val row = row("nodes", node) {
                    details(it.int("mesh")?.let { m -> "mesh $m" }, it.int("skin")?.let { s -> "skin $s" }, it.int("camera")?.let { c -> "camera $c" })
                }
                parent.add(row)
                push(row, json.array("nodes")?.objectAt(node)?.array("children"))
            }
        }
        return header
    }

    private fun section(title: String, section: String, detail: (JsonObject) -> String = { "" }): DefaultMutableTreeNode? {
        val size = json.array(section)?.size() ?: return null
        return DefaultMutableTreeNode(Item(title, size.toString())).apply { for (i in 0 until size) add(row(section, i, detail)) }
    }

    private fun row(section: String, index: Int, detail: (JsonObject) -> String): DefaultMutableTreeNode {
        val obj = json.array(section)?.objectAt(index)
        val name = obj?.string("name")
        val text = if (name.isNullOrBlank()) "[$index]" else "[$index] $name"
        return DefaultMutableTreeNode(Item(text, obj?.let(detail).orEmpty(), section, index, offsets[section]?.getOrNull(index)?.first))
    }
}

private fun JsonObject.array(name: String) = get(name) as? JsonArray
private fun JsonObject.obj(name: String) = get(name) as? JsonObject
private fun JsonObject.number(name: String) = (get(name) as? JsonPrimitive)?.takeIf { it.isNumber }
private fun JsonObject.int(name: String) = number(name)?.asInt
private fun JsonArray.objectAt(index: Int) = if (index in 0 until size()) get(index) as? JsonObject else null
private fun JsonArray.ints() = mapNotNull { (it as? JsonPrimitive)?.takeIf { p -> p.isNumber }?.asInt }
private fun details(vararg parts: String?) = parts.filterNotNull().joinToString(" · ")
private fun count(array: JsonArray?, noun: String) = (array?.size() ?: 0).let { "$it ${StringUtil.pluralize(noun, it)}" }
private fun size(obj: JsonObject) = obj.number("byteLength")?.asLong?.let { StringUtil.formatFileSize(it) }
private fun uriText(uri: String) = if (uri.startsWith("data:")) "embedded data" else uri
