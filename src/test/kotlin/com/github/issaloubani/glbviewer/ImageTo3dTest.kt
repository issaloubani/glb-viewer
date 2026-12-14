package com.github.issaloubani.glbviewer

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.IOException
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.Base64
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class ImageTo3dTest {
    @get:Rule
    val temp = TemporaryFolder()

    private val contents = mapOf("a.onnx" to "alpha".toByteArray(), "b.wasm" to "bravo!".toByteArray())
    private val files = contents.map { (name, bytes) -> AiFile(name, bytes.size.toLong(), sha256(bytes), "https://example.invalid/$name") }

    private fun sha256(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
    private fun models() = AiModels(temp.root.toPath().resolve("cache"), files)

    private fun zip(vararg entries: Pair<String, ByteArray>): Path {
        val path = temp.newFile().toPath()
        ZipOutputStream(Files.newOutputStream(path)).use { out ->
            for ((name, bytes) in entries) {
                out.putNextEntry(ZipEntry(name))
                out.write(bytes)
                out.closeEntry()
            }
        }
        return path
    }

    @Test
    fun `stores a file only if size and hash match`() {
        val models = models()
        models.store(files[0], "alpha".byteInputStream())
        assertNotNull(models.servedFile("a.onnx"))

        for (wrong in listOf("alphb", "alph", "alpha!")) {
            try {
                models.store(files[1], wrong.byteInputStream())
                fail("accepted $wrong")
            } catch (e: IOException) {
                // expected
            }
        }
        assertNull(models.servedFile("b.wasm"))
        assertEquals(listOf("a.onnx"), Files.list(models.dir).use { s -> s.map { it.fileName.toString() }.toList() })
        assertFalse(models.isComplete())
    }

    @Test
    fun `imports a pack from the root or a single folder and ignores other entries`() {
        val root = models()
        root.importPack(zip("a.onnx" to contents.getValue("a.onnx"), "b.wasm" to contents.getValue("b.wasm"), "README.txt" to "hi".toByteArray()))
        assertTrue(root.isComplete())
        assertNull(root.servedFile("README.txt"))

        val nested = AiModels(temp.newFolder().toPath(), files)
        nested.importPack(zip("pack/a.onnx" to contents.getValue("a.onnx"), "pack/b.wasm" to contents.getValue("b.wasm"), "pack/x/y.bin" to byteArrayOf(1)))
        assertTrue(nested.isComplete())
    }

    @Test
    fun `rejects packs with wrong hashes, missing files or zip-slip names`() {
        val models = models()
        assertThrows { models.importPack(zip("a.onnx" to "alphX".toByteArray(), "b.wasm" to contents.getValue("b.wasm"))) }
        assertThrows { models.importPack(zip("a.onnx" to contents.getValue("a.onnx"))) }
        assertThrows { models.importPack(zip("../a.onnx" to contents.getValue("a.onnx"), "../b.wasm" to contents.getValue("b.wasm"))) }
        assertFalse(models.isComplete())
        assertFalse(Files.exists(temp.root.toPath().resolve("a.onnx")))
    }

    @Test
    fun `serves only known AI file names`() {
        val models = models()
        models.importPack(zip("a.onnx" to contents.getValue("a.onnx"), "b.wasm" to contents.getValue("b.wasm")))
        Files.writeString(models.dir.resolve("other.bin"), "x")

        assertNotNull(models.servedFile("a.onnx"))
        assertNull(models.servedFile("other.bin"))
        assertNull(models.servedFile("../cache/a.onnx"))
        assertNull(models.servedFile(""))
        assertEquals(contents.values.sumOf { it.size }.toLong() + 1, models.delete())
        assertNull(models.servedFile("a.onnx"))
    }

    @Test
    fun `writes the generated model next to the image without overwriting`() {
        val dir = temp.newFolder().toPath()
        Files.writeString(dir.resolve("chair.glb"), "keep")
        assertEquals("chair-1.glb", writeNextTo(dir, "chair", byteArrayOf(1)).fileName.toString())
        assertEquals("chair-2.glb", writeNextTo(dir, "chair", byteArrayOf(2)).fileName.toString())
        assertEquals("keep", Files.readString(dir.resolve("chair.glb")))
        assertEquals("table.glb", writeNextTo(dir, "table", byteArrayOf(3)).fileName.toString())
    }

    @Test
    fun `accepts only base64 glTF bytes within the limit`() {
        val glb = "glTF".toByteArray() + ByteArray(16)
        val base64 = Base64.getEncoder().encodeToString(glb)
        assertArrayEquals(glb, decodeGlb(base64))
        assertNull(decodeGlb(Base64.getEncoder().encodeToString("PK\u0003\u0004".toByteArray() + ByteArray(16))))
        assertNull(decodeGlb(Base64.getEncoder().encodeToString("glTF".toByteArray())))
        assertNull(decodeGlb("not base64!"))
        assertNull(decodeGlb(base64, maxBytes = 12))
    }

    private fun assertThrows(block: () -> Unit) {
        try {
            block()
        } catch (e: IOException) {
            return
        }
        fail("no IOException")
    }
}
