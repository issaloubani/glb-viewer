<!-- Keep a Changelog guide -> https://keepachangelog.com -->

# GLB Viewer Changelog

## [Unreleased]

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

[Unreleased]: https://github.com/issaloubani/glb-viewer/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/issaloubani/glb-viewer/compare/v0.0.2...v1.0.0
[0.0.2]: https://github.com/issaloubani/glb-viewer/commits/v0.0.2
