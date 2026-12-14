# GLB Viewer

![Build](https://github.com/issaloubani/glb-viewer/actions/workflows/build.yml/badge.svg)
[![Version](https://img.shields.io/jetbrains/plugin/v/22024.svg)](https://plugins.jetbrains.com/plugin/22024-glb-viewer)
[![Downloads](https://img.shields.io/jetbrains/plugin/d/22024.svg)](https://plugins.jetbrains.com/plugin/22024-glb-viewer)

![GLB Viewer demo](docs/media/demo.gif)

<!-- Plugin description -->
Open glTF, GLB, OBJ, STL, PLY and three.js JSON 3D models in an editor tab of your JetBrains IDE.

GLB Viewer renders models with physically based materials, plays their animations and reloads them when the files change on disk. The viewer ships inside the plugin: viewing needs no network access, no local server and no IDE restart.

**Formats**

- `.glb` and `.gltf`, with external `.bin` buffers and textures
- Draco, Meshopt and KTX2 compressed models
- `.obj` with its `.mtl` materials, `.stl`, and `.ply` meshes and point clouds
- three.js JSON models (`.json`)

**Viewing**

- Image-based lighting with Studio, Soft and Dark presets, adjustable intensity and rotation; ACES Filmic, AgX and Neutral tone mapping
- Orbit, pan and zoom; press F to frame the model, R to reset the view; auto-rotate
- Shaded, wireframe and points display modes, and a ground grid with a shadow
- The background follows the IDE theme, or pick a colour

**Inspecting**

- Normals overlay, axes, and a bounding box with the model's dimensions
- Measure tool: click two points on the model to see the distance between them

**Working with glTF files**

- A `.gltf` file opens as a split editor: its JSON on one side, the model on the other
- The Model Explorer tool window lists scenes, nodes, meshes, materials, textures, accessors and animations. Select an item to highlight it in 3D, double-click to jump to its JSON
- Moving the caret in the JSON highlights the material, mesh or node under it
- A `.bin` buffer opens the model that uses it
- The view reloads when the model or one of its textures changes, and keeps the camera where it was
- A status bar shows triangles, vertices, meshes, materials, textures and animations
- `.obj` and three.js JSON files also open as editable text next to the model, with OBJ and MTL syntax highlighting

**Animations**

- Pick a clip, play, pause or stop, scrub the timeline, change the speed and loop

**Screenshots**

- Save the view as a PNG file or copy it to the clipboard

**Image to 3D (Beta)**

- Right-click a PNG, JPG or WebP image and choose *Generate 3D Model (Beta)*: a `.glb` is created next to the image
- Runs on your own GPU (WebGPU) in about 15 seconds. Where the IDE's built-in browser can't use the GPU (for example IDE 2024.2), it runs on the CPU, which takes a few minutes. The image never leaves your computer
- Needs AI model files (692 MB). They are downloaded once, after you agree, stored locally and reused: no re-download. You can also download them as one pack file and import it with *Tools → GLB Viewer: Import AI Model Pack…*
- Works best with one object on a plain background. Cloud HD generation is coming soon

Works in IntelliJ-based IDEs 2024.2 and newer that run with JCEF, which the default IDE runtime includes.

GLB Viewer is free and open source. Report bugs and ideas on [GitHub](https://github.com/issaloubani/glb-viewer/issues).
<!-- Plugin description end -->

## Installation

- Using the IDE built-in plugin system:

  <kbd>Settings/Preferences</kbd> > <kbd>Plugins</kbd> > <kbd>Marketplace</kbd> > <kbd>Search for "GLB Viewer"</kbd> >
  <kbd>Install</kbd>

- Manually:

  Download the [latest release](https://github.com/issaloubani/glb-viewer/releases/latest) and install it using
  <kbd>Settings/Preferences</kbd> > <kbd>Plugins</kbd> > <kbd>⚙️</kbd> > <kbd>Install plugin from disk...</kbd>

The plugin needs an IntelliJ-based IDE, version 2024.2 or newer.
No restart is needed after installing or updating.

## Usage

1. Open a `.glb`, `.gltf`, `.obj`, `.stl` or `.ply` file from the Project view. It opens in the viewer.
   `.gltf`, `.obj` and three.js JSON files open as a split editor, with the text on one side and the model on the other.
2. Drag to orbit, right-drag to pan and scroll to zoom. Press <kbd>F</kbd> to frame the model.
3. Use the toolbar for display modes, overlays, the measure tool (<kbd>M</kbd>), lighting, background, tone mapping,
   the ground grid and screenshots. Press <kbd>R</kbd> to reset the view.
4. For a glTF or GLB model, open the Model Explorer tool window on the right to browse its structure.
5. For an animated model, pick a clip in the bar under the view.

## Screenshots

![Model Explorer: the selected mesh is highlighted in the 3D view](docs/media/screenshot-5-model-explorer.png)
![Bounding box with the model's dimensions, axes and the measure tool](docs/media/screenshot-6-measure.png)
![Scene settings and a custom background colour](docs/media/screenshot-7-scene-settings.png)
![A PLY point cloud](docs/media/screenshot-8-ply-point-cloud.png)
![An OBJ file as a split editor with OBJ syntax highlighting](docs/media/screenshot-9-obj-split.png)
![The viewer with a glTF model](docs/media/screenshot-1-viewer.png)
![A .gltf file as a split editor](docs/media/screenshot-2-gltf-split.png)
![Animation controls](docs/media/screenshot-3-animations.png)
![The viewer in a light IDE theme](docs/media/screenshot-4-light-theme.png)

Models in the screenshots: ToyCar, SheenChair and WaterBottle from the
[Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets) (CC0).
The OBJ chair and the PLY point cloud were converted from SheenChair and ToyCar.
RobotExpressive by Tomás Laulhé, modified by Don McCurdy, from the [three.js examples](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf/RobotExpressive) (CC0).

## Support the project

GLB Viewer is free. Donations pay for the time it takes to keep it maintained and working with new IDE versions.

**USDT on the TRON (TRC-20) network.** Send only USDT, and only on TRC-20: other coins or networks sent to this address are lost.

```
TQ3Z1AzpbJ7Rab4r919EwDSPdEbxmjuUwc
```

<img src="docs/media/usdt-trc20-qr.png" alt="QR code of the USDT TRC-20 donation address" width="220">

**Whish Money.** If you use [Whish Money](https://www.whish.money), scan this code in the Whish app to send a donation:

<img src="docs/media/whish-qr.png" alt="Whish Money QR code for donations to GLB Viewer" width="220">

More ways to donate are coming soon.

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

To try the plugin on real models, run `node demo/fetch-models.mjs`. It downloads five CC0 models into
`demo/web-showroom`, the project shown in the screenshots. Open that folder in the sandbox IDE.

## License

This plugin is released under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).

Plugin based on the [IntelliJ Platform Plugin Template](https://github.com/JetBrains/intellij-platform-plugin-template).
