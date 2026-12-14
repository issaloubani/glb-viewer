# Image to 3D (Beta): contract between plugin and viewer

Generates a `.glb` from one image, locally on the user's GPU (WebGPU, falling back to CPU/WASM).
Model: TripoSR int8 ONNX export (MIT). Background removal: IS-Net general use (Apache-2.0). Runtime: onnxruntime-web 1.31.1 (MIT).
Nothing is sent anywhere. The browser stays offline: the plugin downloads the files once, keeps them in a local cache, and serves them under `https://glbviewer.local/ai/`.

## AI files (version 1)

All five are required. The plugin verifies size and SHA-256 after download and after import; a mismatch deletes the file.

| File | Size (bytes) | SHA-256 | Download URL |
|---|---|---|---|
| `ort-wasm-simd-threaded.asyncify.wasm` | 28747738 | `ca319e9539cd0f1e291cf56074760121eaf39650f5dbf84b6e52c07f4b2944ec` | `https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.asyncify.wasm` |
| `triplane_q8.onnx` | 885712 | `7721f5a45e79e02de8c6e909c21fb8e922fd0b594038a8fc1cfefa42c79ad6d5` | `https://huggingface.co/cgb/triposr-onnx-webgpu/resolve/6f63d20348a169e9a2f04bdd8c520816dd3200e0/triplane_q8.onnx` |
| `triplane_q8.onnx.data` | 483785728 | `50bf9b1c1218dc2c7fb6051d0d2cb7a48a1c5f75cc86e67a9d0e09a931298e35` | `https://huggingface.co/cgb/triposr-onnx-webgpu/resolve/6f63d20348a169e9a2f04bdd8c520816dd3200e0/triplane_q8.onnx.data` |
| `decoder.onnx` | 173796 | `6ff43581f1d2b46aa61764c2729a8d33985b51cb6c8088cf36ffee3fd70355eb` | `https://huggingface.co/cgb/triposr-onnx-webgpu/resolve/6f63d20348a169e9a2f04bdd8c520816dd3200e0/decoder.onnx` |
| `isnet-general-use.onnx` | 178648008 | `60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a` | `https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx` |

Total: 691 MB.

**Cache:** `PathManager.getSystemDir()/glb-viewer/ai/v1/`. Downloaded once; reused by every project and IDE restart. Deletable from the IDE.

**Pack file (offline install):** `glb-viewer-ai-pack-v1.zip` holds the five files at the zip root (a single top-level folder is also accepted). "Import AI Model Pack…" verifies each entry by size and SHA-256 and copies it into the cache. Unknown entries are ignored.

## URLs

| URL | Served from |
|---|---|
| `https://glbviewer.local/viewer/generate.html?image=<urlencoded file name>&models=<0\|1>&bg=<hex>&fg=<hex>&dark=<0\|1>` | Viewer bundle (second Vite entry). `models=1` when all five files are in the cache. |
| `https://glbviewer.local/model/<image file name>` | The image, through the existing `/model/` route (the image plays the role of the model file). |
| `https://glbviewer.local/ai/<file>` | The cache dir. Only the five names above; anything else 404. |

Every response from the request handler carries `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp`, so the page is cross-origin isolated and ORT can use WASM threads. All URLs are same-origin, so nothing else changes.

## Kotlin → JS (`window.glbGenerate`)

| Call | Effect |
|---|---|
| `bridgeReady()` | Bridge injected (same mechanism as the viewer: `window.__glbBridge`). Flush queued messages. |
| `setTheme({bg, fg, dark})` | Same as the viewer. |
| `modelsReady()` | All five files are now in the cache (download or import finished). Page leaves the "get models" state. |
| `modelsFailed(message)` | Download or import failed or was cancelled. Page shows the message and the two buttons again. |

## JS → Kotlin (`window.__glbBridge(JSON.stringify(msg))`)

| Message | Plugin action |
|---|---|
| `{type:"downloadModels"}` | Consent dialog (sizes, "stored locally and reused, no re-download", cache path, licences, "you can also download the pack file and import it"). On OK: background task with progress, then `modelsReady()` / `modelsFailed(msg)`. |
| `{type:"importModels"}` | File chooser for the pack zip, verify, copy, then `modelsReady()` / `modelsFailed(msg)`. |
| `{type:"generated", glbBase64:"<base64 of the .glb bytes>", triangles:n}` | Write `<image name without extension>.glb` next to the image (`-1`, `-2`… suffix, never overwrite), refresh VFS, open it in the GLB editor. Reject if not valid base64 or if it doesn't start with `glTF` magic. |
| `{type:"notifyCloud"}` | Open `https://github.com/issaloubani/glb-viewer/issues/new?title=Cloud%20HD%20image%20to%203D&labels=cloud-hd` in the browser (fixed constant, like `DONATE_URL`). |
| `{type:"log", level, message}` | Same as the viewer. |

## Pipeline (viewer, in a Web Worker)

1. Load image from `/model/<name>`. If it has no transparency and "Remove background" is on: IS-Net (input 1×3×1024×1024, RGB/255 then divided by the image max, minus 0.5, std 1.0; output mask → min-max normalise → resize to image size → alpha).
2. Preprocess: crop to alpha bbox (alpha > 127), subject = 0.85 of a 512² frame, composite on grey 0.5, RGB 0..1, NCHW.
3. Encoder `triplane_q8.onnx` (external data `triplane_q8.onnx.data`) → `[1,3,40,64,64]`.
4. Density: sample triplane (bilinear, align_corners=false, zero padding, planes (x,y),(x,z),(y,z), concat → 120 features) and run `decoder.onnx` (`features` → `density`, `color`, activations already applied). Coarse-to-fine: 64³ first, then evaluate only cells near the 25.0 isosurface at 128³ (Preview) or 256³ (High).
5. Marching cubes at isolation 25.0, vertex colours from `color` at each vertex (sRGB → linear for glTF `COLOR_0`), rotate −90° about X (TripoSR is z-up), export GLB.

Execution provider: `webgpu`; if `navigator.gpu` is missing or session creation fails, `wasm` with a visible "CPU mode, slower" notice.
