# Viewer bridge contract (Kotlin plugin <-> three.js viewer)

The plugin shows the viewer in a `JBCefBrowser`. There is no server and no port.
All requests go to the fake origin `https://glbviewer.local`, and a CEF request handler in the plugin answers them.

## URLs served by the plugin

| URL | Served from |
|---|---|
| `https://glbviewer.local/viewer/<path>` | Plugin classpath `/viewer/<path>` (the built `viewer/dist/` folder) |
| `https://glbviewer.local/model/<relative path>` | The opened model's parent directory. Paths that escape that directory are rejected with 404. The query string is ignored (used as a cache buster). |

Content types the handler must set: `.html` text/html, `.js` text/javascript, `.css` text/css, `.wasm` application/wasm, `.json`/`.gltf` application/json, `.glb` model/gltf-binary, `.bin` application/octet-stream, `.png` image/png, `.jpg`/`.jpeg` image/jpeg, `.webp` image/webp, `.ktx2` image/ktx2, `.svg` image/svg+xml, `.obj` text/plain, `.stl` application/octet-stream, `.ply` application/octet-stream. Anything else: application/octet-stream.

## Page load

The plugin loads:

```
https://glbviewer.local/viewer/index.html?model=<urlencoded file name>&ext=<glb|gltf|obj|stl|ply|json>&bg=<hex without #>&fg=<hex without #>&dark=<0|1>
```

The viewer loads the model from `https://glbviewer.local/model/<file name>`. Relative URIs inside a `.gltf` (buffers, textures) resolve against that URL, so they hit the same handler.

`ext` values:

| `ext` | Format | Viewer |
|---|---|---|
| `glb`, `gltf` | glTF 2.0 | `GLTFLoader` |
| `obj` | Wavefront OBJ, plus the first `mtllib` it names | `OBJLoader`, `MTLLoader` |
| `stl` | STL, ASCII or binary | `STLLoader` |
| `ply` | PLY, ASCII or binary | `PLYLoader`. With faces: a mesh. Without faces: a point cloud whose points count as vertices in `stats`. |
| `json` | three.js JSON model | The viewer reads `metadata.type`: `BufferGeometry` goes to `BufferGeometryLoader` (shown as a mesh), anything else to `ObjectLoader`. Image URLs resolve against the model's directory. |

The plugin sends `ext=json` only for a `.json` file whose first 8 KB contain a top-level `metadata` object with `type` `Object` or `BufferGeometry`. Other `.json` files keep the IDE's JSON editor.

Decoder files live inside the viewer bundle: `/viewer/draco/` (Draco), `/viewer/basis/` (KTX2/Basis transcoder). Meshopt decoder is bundled in JS.

## Kotlin -> JS

The viewer defines `window.glbViewer` before any model loads:

| Call | Effect |
|---|---|
| `window.glbViewer.bridgeReady()` | The plugin has injected `window.__glbBridge`. The viewer flushes queued messages. |
| `window.glbViewer.reload()` | Reload the model (file changed on disk). Keep the camera position and target. Add `?v=<timestamp>` to the model URL. |
| `window.glbViewer.setTheme({ bg: "#rrggbb", fg: "#rrggbb", dark: true })` | IDE theme changed, or the page finished loading. Update UI colors and, when background mode is "theme", the scene background. |
| `window.glbViewer.highlight({ kind: "material" \| "mesh" \| "node", index: n })` or `window.glbViewer.highlight(null)` | Tint the meshes of glTF `materials[n]`, `meshes[n]` or `nodes[n]` (with the node's children) in the 3D view; `null` clears. Sent by the Model Explorer tool window (tree selection) and by the .gltf text editor (caret inside one of those objects). Indices are glTF JSON indices, matched through GLTFLoader's `parser.associations`. The model's materials are not changed. The highlight stays across `reload()`. Anything other than a known kind with an integer index >= 0 clears. Other formats ignore it. |

## JS -> Kotlin

The plugin injects `window.__glbBridge(jsonString)` (a `JBCefJSQuery`) when the page finishes loading, then calls `window.glbViewer.bridgeReady()` and `setTheme`.
While the editor tab is hidden, `reload()`, `setTheme` and `highlight` wait and run when the tab is shown again; only the latest `highlight` runs.
The viewer queues messages until then. Every message is `JSON.stringify` of one object with a `type` field:

| Message | Plugin action |
|---|---|
| `{ "type": "ready" }` | Viewer started. |
| `{ "type": "loaded", "stats": { "triangles": n, "vertices": n, "meshes": n, "materials": n, "textures": n, "animations": n } }` | Model loaded. The plugin may show stats in its own UI. |
| `{ "type": "error", "message": "..." }` | Model failed to load. The plugin logs it. The viewer also shows the error itself. |
| `{ "type": "screenshot", "dataUrl": "data:image/png;base64,..." }` | The plugin asks where to save the PNG and also copies the image to the clipboard. |
| `{ "type": "openUrl", "url": "..." }` | The plugin opens the URL in the system browser **only if** it is in the plugin's allowlist (the donation URL). Anything else is ignored. |
| `{ "type": "log", "level": "info" or "warn" or "error", "message": "..." }` | The plugin writes it to the IDE log. |

Unknown message types are ignored on both sides. Messages are untrusted input: the plugin validates `type` and field types before acting.
