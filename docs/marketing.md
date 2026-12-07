# GLB Viewer launch kit

Everything here is a draft to paste or upload by hand. Nothing in this file is published by the build.

## 1.1

### Marketplace media

Upload in this order (vendor portal, plugin page, *Edit* > *Media*). All are 1600 × 1000:

1. `docs/media/screenshot-5-model-explorer.png`: Model Explorer with the Head mesh highlighted
2. `docs/media/screenshot-6-measure.png`: bounding box with dimensions, axes and a measurement
3. `docs/media/screenshot-8-ply-point-cloud.png`: a PLY point cloud
4. `docs/media/screenshot-9-obj-split.png`: an OBJ file as text plus 3D view, with syntax highlighting
5. `docs/media/screenshot-7-scene-settings.png`: scene settings and a custom background
6. to 9. the four 1.0 screenshots, in their 1.0 order

`docs/media/demo.mp4` is the 1.1 video: 1920 × 1080, 67 seconds, captioned, no sound. Upload it to YouTube and
replace the video link on the Marketplace page. `docs/media/demo.gif` is the README version, without captions.

**Retaking the media**: as for 1.0 below, plus three files made from the CC0 models with
[glTF-Transform](https://gltf-transform.dev): `models/Robot/Robot.gltf` (`gltf-transform copy Robot.glb Robot/Robot.gltf`),
`models/formats/SheenChair.obj` and `models/formats/ToyCar-points.ply` (SheenChair converted to OBJ with its base
colours in an MTL file, ToyCar sampled as 200,000 points coloured by height). Keep the OBJ under 2.5 MB, or the IDE
shows a file size warning above it.

### YouTube

**Title**: GLB Viewer 1.1: Model Explorer, measure tool, PLY and three.js JSON in JetBrains IDEs

**Description**:

> GLB Viewer 1.1 adds a Model Explorer for glTF files, a measure tool, bounding box and normals overlays,
> wireframe and point display modes, scene lighting controls, and support for PLY point clouds, three.js JSON models
> and OBJ syntax highlighting. Free and open source.
>
> Install: https://plugins.jetbrains.com/plugin/22024-glb-viewer
> Source and issues: https://github.com/issaloubani/glb-viewer
>
> Models: SheenChair, ToyCar and WaterBottle from the Khronos glTF Sample Assets (CC0).
> RobotExpressive by Tomás Laulhé, modified by Don McCurdy, from the three.js examples (CC0).

### LinkedIn

Upload the video to the post itself rather than linking YouTube: LinkedIn plays native video inline, muted, so the
captions carry it. A 4:5 cut fills more of the feed on phones than the 16:9 one.

> GLB Viewer 1.1 is out. It's a free JetBrains plugin for looking at 3D models without leaving the IDE.
>
> New in this version:
> • Model Explorer: browse a glTF file's nodes, meshes and materials. Click one to highlight it in 3D, double-click to jump to its JSON
> • Moving the caret in a .gltf file highlights the part under it
> • Measure tool, bounding box with dimensions, axes and vertex normals
> • Wireframe and point display modes
> • Light intensity, environment rotation and shadow controls
> • PLY point clouds, three.js JSON models, and OBJ files with syntax highlighting
>
> Everything is free and open source. It works in IntelliJ IDEA, WebStorm, PyCharm and the other JetBrains IDEs, 2024.2 and newer.
>
> Install it from Settings > Plugins by searching "GLB Viewer", or here:
> https://plugins.jetbrains.com/plugin/22024-glb-viewer
>
> Feedback and feature requests are welcome.
>
> #gamedev #threejs #gltf #3d #jetbrains

### X / Bluesky / Mastodon

> GLB Viewer 1.1 for JetBrains IDEs: a Model Explorer for glTF, a measure tool, wireframe and point modes,
> PLY point clouds, three.js JSON and OBJ highlighting. Free and open source.
> https://plugins.jetbrains.com/plugin/22024-glb-viewer #threejs #glTF #gamedev

## 1.0

### Marketplace listing

The description and change notes come from the build: the README "Plugin description" section and `CHANGELOG.md`.
When the Marketplace asks which description to keep, keep the one from `plugin.xml`.

**Media** (vendor portal, plugin page, *Edit* > *Media*), in this order:

1. `docs/media/screenshot-1-viewer.png`: the viewer with a model
2. `docs/media/screenshot-2-gltf-split.png`: a `.gltf` file as JSON plus 3D view
3. `docs/media/screenshot-3-animations.png`: the animated robot with its clip list open
4. `docs/media/screenshot-4-light-theme.png`: the viewer in a light IDE theme

All four are 1600 × 1000 (16:10), above the 1200 × 760 minimum. The Marketplace accepts a YouTube link for video,
not a file: upload `docs/media/demo.mp4` to YouTube first (see below), then paste its link.

**Retaking the media**: the screenshots and the video show the project in `demo/web-showroom`.
Its models are not in the repository. Download them, then open the project in a sandbox IDE:

```shell
node demo/fetch-models.mjs
subst W: demo
./gradlew runIde --args="W:/web-showroom"
```

The project tree shows the project's full path, which can contain your user name. `subst` (Windows) gives the
folder a short path. Remove it afterwards with `subst W: /d`. Size the IDE window to 1600 × 1000.
Screenshots 1 to 3 use the Dark theme and screenshot 4 uses Light with Light Header.

**Getting started** (vendor portal, *Edit* > *Getting started*):

1. Open a `.glb`, `.gltf`, `.obj` or `.stl` file from the Project view.
2. Drag to orbit, right-drag to pan and scroll to zoom. Press F to frame the model.
3. Use the toolbar to change lighting, background and tone mapping, show the wireframe or save a screenshot.

**Tags**: pick the closest existing ones, for example graphics, 3D, viewer, web development, game development.

### YouTube

**Title**: GLB Viewer 1.0: view glTF, GLB, OBJ and STL models in JetBrains IDEs

**Description**:

> GLB Viewer opens 3D models in an editor tab of IntelliJ IDEA, WebStorm, PyCharm and other JetBrains IDEs.
> It renders glTF, GLB, OBJ and STL files with physically based materials, plays animations,
> shows a .gltf file as JSON next to its 3D view, and reloads when the files change.
> Free and open source.
>
> Install: https://plugins.jetbrains.com/plugin/22024-glb-viewer
> Source and issues: https://github.com/issaloubani/glb-viewer
>
> Models: ToyCar, SheenChair and WaterBottle from the Khronos glTF Sample Assets (CC0).
> RobotExpressive by Tomás Laulhé, modified by Don McCurdy, from the three.js examples (CC0).

All models in the media are CC0, so the credits are a courtesy, not a license requirement.

### Launch posts

Post after the Marketplace approves 1.0, and link to the Marketplace page. Check each community's self-promotion rules first.

#### r/IntelliJIDEA and r/Jetbrains

**Title**: GLB Viewer 1.0: open glTF, GLB, OBJ and STL models in an editor tab

> I maintain GLB Viewer, a plugin with a little over 8,000 downloads. Version 1.0 is a rewrite.
> The old version started a Flutter web app and a Spring Boot server in the background.
> The new one runs a three.js viewer inside the IDE's built-in browser: no server, no open ports, no network access.
>
> - `.glb` and `.gltf` with external buffers and textures, Draco, Meshopt and KTX2
> - `.obj` with `.mtl` materials, and `.stl`
> - A `.gltf` file opens as JSON next to its 3D view
> - Animations: clip list, timeline, speed
> - Reloads when the model or its textures change on disk
> - Follows the IDE theme
>
> It's free and open source. Bug reports and ideas: https://github.com/issaloubani/glb-viewer/issues
>
> https://plugins.jetbrains.com/plugin/22024-glb-viewer

Attach the demo GIF or screenshot 1.

#### r/threejs

**Title**: I rebuilt my JetBrains plugin around three.js: a glTF viewer inside the IDE

> GLB Viewer runs three.js in the IDE's JCEF browser. Some details that may interest this sub:
>
> - The page and models load from a fake origin that the plugin serves from the jar and the model's folder, so there is no local server
> - Draco, Meshopt and KTX2 decoders ship with the plugin, so it works offline
> - It renders on demand: no frames while nothing changes, so an open tab costs no GPU time
> - OBJ Phong materials are converted to standard materials so they light like glTF under the same environment
>
> Free and open source: https://github.com/issaloubani/glb-viewer

#### X / Bluesky / Mastodon

> GLB Viewer 1.0 is out for JetBrains IDEs. Open .glb, .gltf, .obj and .stl models in an editor tab:
> PBR lighting, animations, JSON next to the 3D view, live reload. Free and open source.
> https://plugins.jetbrains.com/plugin/22024-glb-viewer #threejs #glTF #gamedev

Attach `docs/media/demo.gif` or `docs/media/demo.mp4`.

#### LinkedIn

> I first published GLB Viewer in 2023 to look at 3D models without leaving the IDE. It passed 8,000 downloads,
> and version 1.0 is a full rewrite: a three.js viewer that runs inside the IDE, with no background server.
> It opens glTF, GLB, OBJ and STL files, plays animations and reloads as you edit.
> Free and open source. Feedback welcome.
> https://plugins.jetbrains.com/plugin/22024-glb-viewer

### Before posting

- [ ] Marketplace has approved 1.0
- [ ] Screenshots uploaded in order, YouTube link added
- [ ] Getting started filled in
- [ ] Donation link live in the README and in the viewer's Support button (currently a placeholder)
