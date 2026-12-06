package com.github.issaloubani.glbviewer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayInputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder

class ViewerResourcesTest {
    @get:Rule
    val temp = TemporaryFolder()

    @Test
    fun `serves files inside the model directory only`() {
        val dir = temp.newFolder("model").toPath()
        val texture = dir.resolve("tex").toFile().apply { mkdirs() }.resolve("a b.png").apply { writeText("x") }
        temp.newFile("secret.txt")

        assertEquals(texture.toPath().toRealPath(), resolveInside(dir, "tex/a b.png"))
        assertNull(resolveInside(dir, "../secret.txt"))
        assertNull(resolveInside(dir, "tex/../../secret.txt"))
        assertNull(resolveInside(dir, temp.root.resolve("secret.txt").absolutePath))
        assertNull(resolveInside(dir, "tex"))
        assertNull(resolveInside(dir, "missing.bin"))
    }

    @Test
    fun `decodes paths without query and keeps plus signs`() {
        assertEquals("/model/a b+c.png", decodePath("$ORIGIN/model/a%20b+c.png?v=123#x"))
        assertEquals("/model/../x", decodePath("$ORIGIN/model/%2E%2E/x"))
        assertNull(decodePath("$ORIGIN/model/%zz"))
    }

    @Test
    fun `maps content types by extension`() {
        assertEquals("application/wasm", contentType("/viewer/draco/decoder.wasm"))
        assertEquals("model/gltf-binary", contentType("/model/Duck.GLB"))
        assertEquals("application/octet-stream", contentType("/model/scene.bin"))
    }

    @Test
    fun `counts glTF arrays in a GLB JSON chunk`() {
        val json = """{"asset":{"version":"2.0"},"meshes":[{},{}],"nodes":[{"name":"a"}],"buffers":[{"uri":"x"}]}"""
            .toByteArray()
        val glb = ByteBuffer.allocate(20 + json.size).order(ByteOrder.LITTLE_ENDIAN)
            .putInt(0x46546C67).putInt(2).putInt(20 + json.size)
            .putInt(json.size).putInt(0x4E4F534A).put(json)
            .array()

        val expected = mapOf("meshes" to 2, "materials" to 0, "textures" to 0, "animations" to 0, "nodes" to 1)
        assertEquals(expected, readGltfCounts(ByteArrayInputStream(glb), binary = true))
        assertEquals(expected, readGltfCounts(ByteArrayInputStream(json), binary = false))
    }

    @Test
    fun `finds the buffers a gltf references`() {
        val json = """{"asset":{"version":"2.0"},"buffers":[{"byteLength":8,"uri":"a%20b.bin"},{"byteLength":4},
            {"uri":"data:application/octet-stream;base64,AAAA"},{"uri":"../other/c.bin"},{"uri":"./d.bin"}],"meshes":[]}"""
        val uris = readBufferUris(ByteArrayInputStream(json.toByteArray()))

        assertEquals(listOf("a%20b.bin", "data:application/octet-stream;base64,AAAA", "../other/c.bin", "./d.bin"), uris)
        assertEquals(listOf("a b.bin", null, null, "d.bin"), uris.map(::bufferFileName))
    }
}
