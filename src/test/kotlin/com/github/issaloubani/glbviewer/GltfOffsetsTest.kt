package com.github.issaloubani.glbviewer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class GltfOffsetsTest {
    private val json = """
        {
          "asset": {"version": "2.0", "generator": "a ] \" } ["},
          "scenes": [{"nodes": [0]}],
          "nodes": [
            {"name": "root", "children": [1], "translation": [0, -1.5e2, 0]},
            {"name": "leaf", "mesh": 0}
          ],
          "materials": [{"name": "red"}, {"name": "blue", "doubleSided": true}],
          "meshes": [{"primitives": [{"attributes": {"POSITION": 0}, "material": 1}]}],
          "accessors": [],
          "extras": {"nodes": [{}, {}, {}]}
        }
    """.trimIndent()
    private val elements = gltfArrayElements(json)

    private fun element(section: String, index: Int) = json.substring(elements.getValue(section)[index])

    @Test
    fun `finds every element of every top-level array`() {
        assertEquals(setOf("scenes", "nodes", "materials", "meshes", "accessors"), elements.keys)
        assertEquals(2, elements.getValue("nodes").size) // the nested "nodes" in extras is not top-level
        assertEquals("""{"name": "leaf", "mesh": 0}""", element("nodes", 1))
        assertEquals("""{"name": "blue", "doubleSided": true}""", element("materials", 1))
        assertEquals(emptyList<IntRange>(), elements["accessors"])
    }

    @Test
    fun `maps a section and index to the start of its object`() {
        assertEquals(json.indexOf("""{"name": "red"}"""), elements.getValue("materials")[0].first)
        assertEquals(json.indexOf("""{"name": "root""""), elements.getValue("nodes")[0].first)
    }

    @Test
    fun `maps a caret offset to the highlightable object around it`() {
        assertEquals("nodes" to 0, highlightTargetAt(elements, json.indexOf("children")))
        assertEquals("nodes" to 0, highlightTargetAt(elements, json.indexOf("-1.5e2")))
        assertEquals("materials" to 1, highlightTargetAt(elements, json.indexOf("blue")))
        assertEquals("meshes" to 0, highlightTargetAt(elements, json.indexOf("POSITION")))
        val red = elements.getValue("materials")[0]
        assertEquals("materials" to 0, highlightTargetAt(elements, red.first))
        assertEquals("materials" to 0, highlightTargetAt(elements, red.last + 1)) // right after the closing brace
        assertNull(highlightTargetAt(elements, json.indexOf("generator")))
        assertNull(highlightTargetAt(elements, json.indexOf("\"scenes\"")))
        assertNull(highlightTargetAt(elements, json.indexOf("\"materials\"")))
    }

    @Test
    fun `keeps what came before malformed or truncated JSON`() {
        val truncated = """{"materials": [{"name": "a"}, {"name": "b"}], "nodes": [{"name": "x"}, {"name": """
        val partial = gltfArrayElements(truncated)
        assertEquals(2, partial.getValue("materials").size)
        assertEquals(1, partial.getValue("nodes").size)
        assertEquals(emptyMap<String, List<IntRange>>(), gltfArrayElements("[1, 2]"))
        assertEquals(emptyMap<String, List<IntRange>>(), gltfArrayElements(""))
        assertEquals(emptyList<IntRange>(), gltfArrayElements("""{"nodes": [{"name": "unterminated}]""")["nodes"])
    }
}
