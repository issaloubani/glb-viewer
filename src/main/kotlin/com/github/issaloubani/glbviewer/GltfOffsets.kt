package com.github.issaloubani.glbviewer

/** glTF arrays whose elements the 3D view can highlight, to the kind name `window.glbViewer.highlight` takes. */
internal val HIGHLIGHT_KINDS = mapOf("materials" to "material", "meshes" to "mesh", "nodes" to "node")

/**
 * Text range of every element of every top-level array in glTF JSON [text], e.g. "nodes" to the ranges of nodes[0], nodes[1], ...
 * Our own scanner: the JSON plugin is optional and Gson gives no offsets. Malformed JSON yields what came before the error.
 */
internal fun gltfArrayElements(text: CharSequence): Map<String, List<IntRange>> {
    val result = HashMap<String, List<IntRange>>()
    val scanner = JsonScanner(text)
    if (!scanner.next('{')) return result
    do {
        val key = scanner.string() ?: break
        if (!scanner.next(':')) break
        if (!scanner.next('[')) {
            if (scanner.skipValue()) continue else break
        }
        val elements = ArrayList<IntRange>()
        result[key] = elements
        if (scanner.next(']')) continue
        do {
            val start = scanner.skipWhitespace()
            if (!scanner.skipValue()) return result
            elements += start until scanner.pos
        } while (scanner.next(','))
        if (!scanner.next(']')) break
    } while (scanner.next(','))
    return result
}

/** The highlightable object whose JSON holds [offset] (also right after its closing brace), as (array name, index). */
internal fun highlightTargetAt(elements: Map<String, List<IntRange>>, offset: Int): Pair<String, Int>? {
    for (section in HIGHLIGHT_KINDS.keys) {
        val index = elements[section]?.indexOfFirst { offset in it.first..it.last + 1 } ?: -1
        if (index >= 0) return section to index
    }
    return null
}

private class JsonScanner(private val text: CharSequence) {
    var pos = 0

    fun skipWhitespace(): Int {
        while (pos < text.length && text[pos].isWhitespace()) pos++
        return pos
    }

    /** Consumes [c] if it comes next after whitespace. */
    fun next(c: Char): Boolean {
        skipWhitespace()
        if (pos >= text.length || text[pos] != c) return false
        pos++
        return true
    }

    /** A string's raw content (escapes left as they are), or null. */
    fun string(): String? {
        skipWhitespace()
        if (pos >= text.length || text[pos] != '"') return null
        val start = pos
        return if (skipString()) text.substring(start + 1, pos - 1) else null
    }

    /** Skips one value of any kind; false on malformed or truncated input. Iterative, so deep nesting is safe. */
    fun skipValue(): Boolean {
        skipWhitespace()
        var depth = 0
        while (pos < text.length) {
            val c = text[pos]
            when {
                c == '"' -> if (!skipString()) return false
                c == '{' || c == '[' -> { depth++; pos++ }
                c == '}' || c == ']' -> { if (depth == 0) return false; depth--; pos++ }
                depth > 0 -> pos++
                else -> { // number, true, false or null
                    val start = pos
                    while (pos < text.length && (text[pos].isLetterOrDigit() || text[pos] in "+-.")) pos++
                    return pos > start
                }
            }
            if (depth == 0) return true
        }
        return false
    }

    private fun skipString(): Boolean {
        pos++ // opening quote
        while (pos < text.length) {
            when (text[pos++]) {
                '\\' -> pos++
                '"' -> return true
            }
        }
        return false
    }
}
