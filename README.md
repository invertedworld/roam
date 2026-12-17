# Roam

Roam is an endless landscape of the English countryside that runs in a web browser. Meadow, woodland, moor, mountain, rivers and lakes are generated from a seed, and the same seed always produces the same world. There are no buildings or other signs of habitation.

The published copy is at <https://markhammond.me/play/roam/>.

## Running the project

There is no build step. Any static web server may be used:

    python3 -m http.server 8141

`tools/serve.py` serves the project over HTTPS, which browsers require before a page opened from another machine may copy pictures to the clipboard. Its certificate is self-signed, and the browser displays a warning on the first visit.

A WebGL 2 graphics processor is required.

## Files

| File | Contents |
|---|---|
| `js/landform.js` | Uplift, river networks and erosion, calculated for each tile of 4096 m |
| `js/landscape.js` | Ground, streams, lakes, waterfalls and ground cover derived from the landform |
| `js/ground.js`, `js/plants.js`, `js/blooms.js`, `js/trees.js` | Terrain, grass, plants, flowers and trees |
| `js/water.js`, `js/water-surface.js` | Rivers, lakes, waterfalls and the wakes of ducks |
| `js/sky.js`, `js/weather.js` | Clouds, light and weather |
| `js/birds.js`, `js/ducks.js`, `js/insects.js` | Birds, ducks and insects |
| `js/sound.js`, `sounds/` | Sound, and the recordings it plays |
| `js/share.js`, `js/travel.js`, `photo/` | Sharing, travel to a photographed place, the camera, the gallery and the Art Studio |
| `js/gfx.js`, `js/pool.js`, `js/main.js` | Shared shading and shadows, worker threads, controls and the frame |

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

## Publishing

`publish-site.sh` copies the files that the page requires into the repository of markhammond.me, commits them there and pushes the result, which deploys the site.

## Tests

The scripts in `tests/` run the page in headless Chrome. `shot.mjs` takes pictures, `play.mjs` walks through the world, `photo.mjs` exercises the camera, gallery and sharing, `keys.mjs` the keyboard, and `flicker.mjs` compares consecutive frames.

## Credits

The water surface is adapted from Sierra Water by Rehan, the clouds follow Cloud Lab by Lovis Odin, and the grass follows Horizon Grass by SuddleMercury. Drawing is done with three.js. All four are used under the MIT licence. The loading screen is set in Marcellus, under the SIL Open Font Licence. The texts are in `licenses/`.
