package com.github.issaloubani.glbviewer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ThreeJsModelTest {
    private fun type(json: String) = threeJsModelType(json.toByteArray())

    @Test
    fun `finds the three js model types in the first bytes`() {
        assertEquals("Object", type("""{"metadata":{"version":4.6,"type":"Object","generator":"Object3D.toJSON"},"geometries":[{"uuid":"a","""))
        assertEquals("BufferGeometry", type("﻿{\n\t\"uuid\": \"x\",\n\t\"metadata\": {\"generator\": \"g\", \"type\": \"BufferGeometry\", \"version\": 4.6}, \"data\": {}}"))
    }

    @Test
    fun `leaves ordinary JSON alone`() {
        assertNull(type("""{"name":"app","version":"1.0.0","dependencies":{"three":"0.187.0"}}"""))
        assertNull(type("""{"data":{"metadata":{"type":"Object"}}}""")) // nested, not top-level
        assertNull(type("""{"metadata":{"type":"Geometry"}}""")) // legacy format the viewer can't load
        assertNull(type("""{"name":"x","metadata":{"type":"Object"},"list":[1]}""")) // no three.js version
        assertNull(type("""{"metadata":{"version":"4.6","type":"Object"}}""")) // version is not a number
        assertNull(type("""{"metadata":"Object","type":"Object"}"""))
        assertNull(type("""[{"metadata":{"type":"Object"}}]"""))
        assertNull(type("""{"geometries":[[0.5,-0.5,0.5"""))  // cut off before metadata
        assertNull(type("not json"))
        assertNull(type(""))
    }
}
