# Christmas Eve, 1843

A walkable 3D London for the browser, built with three.js (WebGPU, with WebGL2 as the fallback).

## Commands

| Command | What it does |
|---|---|
| `npm install` | Installs the two development tools, esbuild and Prettier |
| `npm start` | Runs the readable source at http://127.0.0.1:8799 |
| `npm run build` | Makes `dist/`, the small version to publish |
| `npm run preview` | Runs what is in `dist/` at http://127.0.0.1:8798 |
| `npm run format` | Lays out the code with Prettier |

Edit the files in `js/`. Never edit `dist/`: each build replaces it. three.js loads from a CDN, so both versions need the internet.

Add `?q=low`, `medium`, `high` or `ultra` to the address to choose the quality, and `?gl` to force WebGL2.

## Where things are

| File | What is in it |
|---|---|
| `js/main.js` | Start-up, controls, talking, the quest |
| `js/town.js` | Streets, shops, stalls, weather |
| `js/people.js` | Who is in town and what they do |
| `js/cast.js` | Bodies, faces, clothes and movement |
| `js/drape.js` | Moving cloth and hair |
| `js/weave.js` | Cloth and skin surfaces |
| `js/horse.js` | Horses |
| `js/evergreen.js` | The Christmas tree and greenery |
| `js/light.js` | Lighting, reflections and quality levels |
| `js/geo.js` | Shared shapes, materials and maths |
| `js/audio.js`, `js/voices.js` | Music, sounds and speech |
| `js/lines.js` | Everything people say |
| `js/film.js` | Camera shots for the film |
| `cast/`, `tex/`, `voices/`, `carols/` | Models, pictures and recordings |
| `town-assets/` | The scripts that made the models and pictures. They need downloads that are not in this repo |

`REQUIREMENTS.md` holds the rules for how the game should look and behave.
