# Test models

`cube.*` come from `npm run fixtures` (`scripts/make-fixtures.mjs`).

The compressed variants were made once from `cube.glb` with tools that are not project dependencies:

| File | Extension tested | Command |
|---|---|---|
| `cube-draco.glb` | `KHR_draco_mesh_compression` | `npx @gltf-transform/cli draco cube.glb cube-draco.glb` |
| `cube-meshopt.glb` | `EXT_meshopt_compression`, `KHR_mesh_quantization` | `npx @gltf-transform/cli meshopt cube.glb cube-meshopt.glb` |
| `cube-ktx2.glb` | `KHR_texture_basisu` (ETC1S) | glTF Transform with the `ktx2` transform from the `ktx2-encoder` package (`isUASTC: false`, `generateMipmap: true`) |
