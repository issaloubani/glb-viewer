# GLB Viewer

![Build](https://github.com/issaloubani/glb-viewer/actions/workflows/build.yml/badge.svg)
[![Version](https://img.shields.io/jetbrains/plugin/v/22024.svg)](https://plugins.jetbrains.com/plugin/22024-glb-viewer)
[![Downloads](https://img.shields.io/jetbrains/plugin/d/22024.svg)](https://plugins.jetbrains.com/plugin/22024-glb-viewer)

<!-- Plugin description -->
View 3D models in your JetBrains IDE. GLB Viewer opens `.glb`, `.gltf`, `.obj` and `.stl` files in an editor tab and renders them with a three.js PBR viewer.

It runs fully offline. No server, no extra ports, no network access and no IDE restart.

- Physically based rendering with image-based lighting and tone mapping
- Orbit, pan and zoom, frame the model, reset the camera, auto-rotate
- `.gltf` with external `.bin` and texture files, next to its editable JSON
- Draco, Meshopt and KTX2 compressed models
- Animation list with play/pause, speed and timeline scrubbing
- Wireframe mode and environment presets; the background follows the IDE theme
- Stats: triangles, vertices, meshes, materials, textures, animations and file size
- Live reload when the file changes on disk, keeping the camera where it was
- PNG screenshot, copied to the clipboard or saved to a file

Requires a JetBrains IDE 2024.2 or newer with JCEF.

Pro features will arrive in a later version. Everything in 1.0 stays free.
<!-- Plugin description end -->

## Features

| # | Feature |
|---|---|
| F1 | `.glb` viewer on three.js: PBR, image-based lighting, ACES/Neutral tone mapping, orbit/pan/zoom |
| F2 | `.gltf` with external `.bin` and texture files, shown next to the editable glTF JSON |
| F3 | Draco, Meshopt and KTX2 decoding |
| F4 | Animation list, play/pause, speed and timeline scrubbing |
| F5 | Environment presets; the background follows the IDE theme (light or dark) |
| F6 | Wireframe toggle, frame model, reset camera, auto-rotate |
| F7 | Stats bar: triangles, vertices, meshes, materials, textures, animations, file size |
| F8 | Live reload when the model or one of its files changes, keeping the camera |
| F9 | OBJ and STL files |
| F10 | PNG screenshot at viewport size, copied to the clipboard or saved |
| F11 | Clear error text when a model fails to load, and a stats-only fallback when the IDE has no JCEF |

Everything runs inside the IDE. The viewer and its decoders ship with the plugin, so models open without a network connection.

## Installation

- Using the IDE built-in plugin system:

  <kbd>Settings/Preferences</kbd> > <kbd>Plugins</kbd> > <kbd>Marketplace</kbd> > <kbd>Search for "GLB Viewer"</kbd> >
  <kbd>Install</kbd>

- Manually:

  Download the [latest release](https://github.com/issaloubani/glb-viewer/releases/latest) and install it using
  <kbd>Settings/Preferences</kbd> > <kbd>Plugins</kbd> > <kbd>⚙️</kbd> > <kbd>Install plugin from disk...</kbd>

The plugin needs IntelliJ IDEA, WebStorm, Rider, Android Studio or another JetBrains IDE based on 2024.2 or newer.
No restart is needed after installing or updating.

## Usage

Open a `.glb`, `.gltf`, `.obj` or `.stl` file from the Project view. It opens in the viewer.
A `.gltf` file opens as a split editor, with the JSON on one side and the model on the other.

## Screenshots

Screenshots from version 0.x. New ones for 1.0 will follow.

[![Demo video](images/robot.gif)](videos/plugin_demo.mp4)

![Car](images/car.jpg)
![Drone](images/drone.jpg)

## Support the project

GLB Viewer is free. Donations pay for the time it takes to keep it maintained and working with new IDE versions.

Donation link coming soon.

Bug reports and feature requests are welcome in [GitHub issues](https://github.com/issaloubani/glb-viewer/issues).

## Building from source

You need JDK 21 and Node.js (current LTS) with npm on your `PATH`.
Gradle builds the viewer in `viewer/` with `npm ci` and `npm run build`, then packs `viewer/dist/` into the plugin.

```shell
./gradlew buildPlugin   # plugin ZIP in build/distributions/
./gradlew runIde        # start a sandbox IDE with the plugin installed
./gradlew verifyPlugin  # run the IntelliJ Plugin Verifier
```

On Windows, use `gradlew.bat` or `gradlew` instead of `./gradlew`.

## License

This plugin is released under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).

Plugin based on the [IntelliJ Platform Plugin Template](https://github.com/JetBrains/intellij-platform-plugin-template).
