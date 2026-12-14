# Test models

`cube.*`, `cube-object.json`, `cube-geometry.json` and `sphere-points.ply` come from `npm run fixtures` (`scripts/make-fixtures.mjs`):

| File | Tests |
|---|---|
| `cube.ply` | Binary PLY mesh: quads, one vertex colour per face, no normals (the viewer computes them) |
| `sphere-points.ply` | ASCII PLY without faces: a coloured point cloud |
| `cube-object.json` | three.js JSON Object/Scene format (`ObjectLoader`): external texture `cube.png`, `Spin` clip on the scene |
| `cube-geometry.json` | three.js JSON BufferGeometry format (`BufferGeometryLoader`): vertex colours, no normals |

The compressed variants were made once from `cube.glb` with tools that are not project dependencies:

| File | Extension tested | Command |
|---|---|---|
| `cube-draco.glb` | `KHR_draco_mesh_compression` | `npx @gltf-transform/cli draco cube.glb cube-draco.glb` |
| `cube-meshopt.glb` | `EXT_meshopt_compression`, `KHR_mesh_quantization` | `npx @gltf-transform/cli meshopt cube.glb cube-meshopt.glb` |
| `cube-ktx2.glb` | `KHR_texture_basisu` (ETC1S) | glTF Transform with the `ktx2` transform from the `ktx2-encoder` package (`isUASTC: false`, `generateMipmap: true`) |

`chair.png` is from the [TripoSR examples](https://github.com/VAST-AI-Research/TripoSR/tree/main/examples) (MIT), for Image to 3D in dev: `GLB_AI_DIR=<dir with the five AI files> npm run dev`, then open `/viewer/generate.html?image=chair.png&models=1`.
