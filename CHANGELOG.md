<!-- Keep a Changelog guide -> https://keepachangelog.com -->

# GLB Viewer Changelog

## [Unreleased]

## [1.2.0] - 2026-12-16

### Added

- Image to 3D (Beta): right-click a PNG, JPG or WebP image and choose *Generate 3D Model (Beta)* to turn one photo into a full 3D model, back side included. The `.glb` is saved next to the image (never overwriting a file) and opens in the viewer
- Runs on your own computer: about 15 seconds on the GPU (WebGPU). Where the IDE's built-in browser can't use the GPU (for example IDE 2024.2), it falls back to the CPU, which takes a few minutes. The image is never uploaded
- Two quality levels: Preview (fast) and High (roughly 85,000 to 160,000 triangles, depending on the object)
- Background removal for photos; skipped automatically for images that are already transparent
- Optional *Bake colours into a texture*: sharper colours, most visible at Preview quality and on printed or striped objects, at the cost of a larger file
- AI model files (692 MB) are downloaded once after you agree, checked, and cached locally for every project. They can also be imported from a single pack file (*Tools → GLB Viewer: Import AI Model Pack…*), and *Tools → GLB Viewer: Delete AI Model Files* removes them

### Coming next

- Cloud HD: a GPU-powered option for more detailed, polished 3D models from larger AI models that need more computing power than most computers have. Click *Notify me* on the Image to 3D page to ask for it
- Faster CPU generation for IDEs without GPU support in the built-in browser

## [1.1.0] - 2026-12-07

### Added

- Model Explorer tool window: the structure of a glTF or GLB model (scenes, nodes, meshes, materials, textures, accessors, animations). Select an item to highlight it in the 3D view, double-click to jump to it in the glTF JSON
- Moving the caret in a `.gltf` file highlights the material, mesh or node under it in the 3D view
- Display modes: shaded, wireframe and points
- Normals overlay, axes, and a bounding box with the model's dimensions
- Measure tool (M): click two points on the model to see the distance between them
- Scene settings: environment light intensity and rotation, and a ground shadow toggle
- Custom background colour
- R resets the camera and all view settings
- Stop button for animations
- `.ply` meshes and point clouds
- three.js JSON models (`.json`), shown next to their editable JSON
- `.obj` files open as editable text next to the 3D view, with OBJ and MTL syntax highlighting. When the Wavefront OBJ plugin is installed, its editor and highlighting are kept

### Changed

- Auto-rotate pauses while the pointer is over the 3D view
- Phong and Lambert materials in OBJ and three.js JSON models render with environment lighting instead of nearly black

## [1.0.0] - 2026-12-06

Version 1.0.0 is a rewrite. Pro features will arrive in a later version. Everything in 1.0 stays free.

### Added

- New viewer built on three.js: physically based rendering, image-based lighting, ACES Filmic, AgX and Neutral tone mapping, orbit, pan and zoom
- `.gltf` files with external `.bin` and texture files, shown next to the editable glTF JSON
- `.obj` files with their `.mtl` materials, and `.stl` files
- A `.bin` buffer opens the 3D view of the `.gltf` that uses it
- Draco, Meshopt and KTX2 compressed models
- Animation clip list, play/pause, speed, loop and timeline scrubbing
- Wireframe mode, frame model (F), auto-rotate, and a ground grid with a shadow
- Studio, Soft and Dark lighting presets; the background follows the IDE theme
- Stats bar: triangles, vertices, meshes, materials, textures and animations
- Live reload when the model changes on disk, keeping the camera
- PNG screenshot, copied to the clipboard or saved to a file
- Clear error text when a model fails to load, and a fallback panel when the IDE has no JCEF

### Changed

- Works offline: the viewer is bundled with the plugin instead of loaded from a CDN
- About 50x smaller download
- No restart needed to install or update the plugin
- Requires IntelliJ Platform 2024.2 (build 242) or newer
- New plugin icon

### Removed

- Flutter Web and Spring Boot. The plugin no longer starts background Java processes, opens local ports or needs `java` on the `PATH`

## [0.0.2] - 2023-06-15

### Added

- Initial scaffold created from [IntelliJ Platform Plugin Template](https://github.com/JetBrains/intellij-platform-plugin-template)

[Unreleased]: https://github.com/issaloubani/glb-viewer/compare/1.2.0...HEAD
[1.2.0]: https://github.com/issaloubani/glb-viewer/compare/1.1.0...1.2.0
[1.1.0]: https://github.com/issaloubani/glb-viewer/compare/1.0.0...1.1.0
[1.0.0]: https://github.com/issaloubani/glb-viewer/compare/0.0.2...1.0.0
[0.0.2]: https://github.com/issaloubani/glb-viewer/commits/0.0.2
