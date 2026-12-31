# Roam

Roam is an endless landscape of the English countryside that runs in a web browser. Meadow, woodland, moor, mountain, rivers and lakes are generated from a seed, and the same seed always produces the same world. There are no buildings or other signs of habitation.

It may be played at <https://invertedworld.github.io/roam/>, which GitHub Pages serves from this repository.

## System requirements

- A browser that supports WebGL 2, such as a current version of Chrome, Edge, Firefox or Safari, with hardware acceleration turned on.
- A separate graphics card, or an Apple M-series processor, for the full resolution and detail. Graphics built into the processor, and phones, run at a lower resolution and level of detail.
- A processor with four or more cores is recommended. The landscape is generated in worker threads, two fewer than the number of cores, with no fewer than two and no more than ten; on phones and tablets there are always two, to keep within the memory that their browsers allow a page.

At the start Roam reads the name of the graphics processor, where the browser reveals it. On built-in graphics it begins at a lower resolution, ground detail and shadow resolution; where the browser draws in software it begins lower still. On the first visit to such a machine a message reports the change. While Roam runs, the resolution is lowered whenever the frame rate falls below 38 frames a second, and the ground detail after it if the rate falls below 30. Both may be set by hand on the Graphics tab of the settings panel (H), together with anti-aliasing, the shadow quality, grass density, draw distance, water quality, ambient occlusion, glow, and mist and light shafts. An overlay of the frame rate and memory in use, as two graphs, is shown with O and may be dragged anywhere in the window.

A game controller connected by Bluetooth or by cable may be used in place of the keyboard and mouse, in any browser that reads it in the standard layout. Its buttons are listed on the Controls tab of the settings panel.

<table>
<tr><td><img src="docs/screenshots/meadow-evening.jpg" alt="A meadow in the evening sun" width="100%"></td><td><img src="docs/screenshots/woodland-stream.jpg" alt="A stream through summer woodland" width="100%"></td></tr>
<tr><td><img src="docs/screenshots/willow-river.jpg" alt="A weeping willow on a river bank" width="100%"></td><td><img src="docs/screenshots/willow-autumn.jpg" alt="A weeping willow in autumn" width="100%"></td></tr>
<tr><td><img src="docs/screenshots/woodland-sun.jpg" alt="Sunlight through the trees" width="100%"></td><td><img src="docs/screenshots/bluebells.jpg" alt="Bluebells under birch in spring" width="100%"></td></tr>
<tr><td><img src="docs/screenshots/river-valley.jpg" alt="A river valley seen from the air" width="100%"></td><td><img src="docs/screenshots/moorland.jpg" alt="Moorland hills" width="100%"></td></tr>
<tr><td colspan="2"><img src="docs/screenshots/snow-hills.jpg" alt="Snow on the hills in winter" width="100%"></td></tr>
</table>

## Running the project

There is no build step. Any static web server may be used:

    python3 -m http.server 8141

`tools/serve.py` serves the project over HTTPS, which browsers require before a page opened from another machine may copy pictures to the clipboard. Its certificate is self-signed, and the browser displays a warning on the first visit.

## Files

| File | Contents |
|---|---|
| `js/landform.js` | Uplift, river networks and erosion, calculated for each tile of 4096 m |
| `js/landscape.js` | Ground, streams, lakes, waterfalls and ground cover derived from the landform |
| `js/ground.js`, `js/plants.js`, `js/blooms.js`, `js/trees.js` | Terrain, grass, plants, flowers and trees |
| `js/water.js`, `js/water-surface.js` | Rivers, lakes, waterfalls and the wakes of ducks |
| `js/under.js` | The view under water: haze, light, drifting specks and the water's edge |
| `js/sky.js`, `js/weather.js` | Clouds, light and weather |
| `js/birds.js`, `js/ducks.js`, `js/insects.js` | Birds, ducks and insects |
| `js/sound.js`, `sounds/` | Sound, and the recordings it plays |
| `js/share.js`, `js/travel.js`, `photo/` | Sharing, travel to a photographed place, the camera, the gallery and the Art Studio |
| `js/gfx.js`, `js/pool.js`, `js/main.js` | Shared shading and shadows, worker threads, controls, the walk along the paths and the frame |
| `js/gpu.js` | Detection of the graphics processor and the settings Roam starts with |

## Ducks

Two British species are modelled: mallard and tufted duck, each with its drake, its female and its ducklings. Tufted ducks are found on lakes only. The proportions and plumage follow photographs and published descriptions. The ducks glide on the water and have no other behaviour.

## Address parameters

| Parameter | Meaning |
|---|---|
| `seed` | The name of the world |
| `at` | Position and direction: x, z, yaw, pitch |
| `h` | Hour of the day |
| `wx` | Weather |
| `season` | Season: spring, summer, autumn or winter |
| `s` | A shared scene, as produced by the sharing panel |

## Sounds

`tools/sounds.mjs` generates the recordings with the ElevenLabs sound generation service. An ElevenLabs API key is required, and each recording uses credits.

## Tests

The scripts in `tests/` run the page in headless Chrome. `shot.mjs` takes pictures, `play.mjs` walks through the world, `photo.mjs` exercises the camera, gallery and sharing, `keys.mjs` the keyboard, `start.mjs` checks the place at which a new game begins in many lands, `idle.mjs` checks that the tour of an idle game does not begin before its time after a slow start, `flicker.mjs` compares consecutive frames, `overhang.mjs` measures how far trees hang over the woodland paths, and `isles.mjs` checks the islands of the lakes.

## Credits

Roam uses or follows the work of others, as listed below. The licence texts are in `licenses/`.

| Work | Author | Licence | Use in Roam |
|---|---|---|---|
| [three.js](https://threejs.org) r160 | three.js authors | MIT (`licenses/three-MIT.txt`) | Drawing. The copy in `vendor/` is unchanged and keeps its licence notice. |
| [Sierra Water](https://patch.gg/rehan/sierra-water) | Rehan and Sierra Water contributors | MIT (`licenses/sierra-water-MIT.txt`) | The water's surface texture and optics in `js/water-surface.js` are adapted from it, and the loss of light with depth in `js/water.js` follows it. |
| [Cloud Lab](https://github.com/lovisdotio/cloud-lab) | Lovis Odin | MIT (`licenses/cloud-lab-MIT.txt`) | The clouds in `js/sky.js` are shaped and lit after it. `assets/cloud-cells.dat` is its noise volume (`engine/cells.dat`), unchanged. |
| [Horizon Grass](https://github.com/SuddleMercury/horizon-grass) | SuddleMercury (Daniel) | MIT (`licenses/horizon-grass-MIT.txt`) | The bending and wind of the grass blades in `js/ground.js` follow its method, and so does the test there that leaves out what the hills hide. |
| [Marcellus](https://fonts.google.com/specimen/Marcellus) | Brian J. Bonislawsky (Astigmatic) | SIL Open Font Licence 1.1 (`licenses/marcellus-OFL.txt`) | The type of the loading screen, in `assets/fonts/`. |
| [QR Code generator library](https://www.nayuki.io/page/qr-code-generator-library) | Project Nayuki | Not applicable | The QR encoder in `js/share.js` was written after its account of the method. None of its code is used. |

Every recording in `sounds/` was made by Mark Hammond with the [ElevenLabs](https://elevenlabs.io) sound generator (see Sounds above), and is published under this project's licence. None is taken from another project or library of recordings.

## Licence

Roam is published under the MIT licence (`LICENSE`), which covers the program, its documentation and its sounds. The works listed under Credits remain under their own licences.
