# Fenua Ola · Growing Fongafale

An interactive architecture research project for Fongafale, Tuvalu: a sea-level simulation, drawings, and a walkable 3D and VR model. In VR it can be explored with Meta Quest 3 hand tracking. On a computer it can be explored with a webcam.

It is a static website. It needs no server, no backend and no build step.

## Files

```
fenua-ola/
├── index.html              page content
├── css/style.css           all styles
├── js/
│   ├── main.js             simulation, plan, 3D model, page interactions
│   ├── xr-manager.js       WebXR session, rig, 1:70 scale, controllers, Quest hands, VR status indicator
│   ├── hand-tracking.js    turns WebXR joints and MediaPipe landmarks into one "hand frame" format
│   ├── gestures.js         shared gesture engine (pinch detection, hysteresis, priority)
│   ├── locomotion.js       walking and turning, scale constants
│   └── desktop-hands.js    webcam hand tracking with MediaPipe
├── assets/
│   ├── img/fongafale-locator.png
│   └── models/models.json  optional extra .glb models (empty by default)
├── tests/gestures.test.mjs automatic tests for the gesture engine
├── package.json            only used to run the tests; not needed by the website
└── .nojekyll               tells GitHub Pages to serve files as they are
```

Libraries load from pinned CDN versions: three.js 0.149.0 (through the import map in `index.html`), MediaPipe Tasks Vision 0.10.14 (only after you press Start camera), and the Inter font. All paths are relative, so the site also works in a sub-folder such as `username.github.io/fenua-ola/`.

## Publish on GitHub Pages

1. Sign in to github.com and create a new **public** repository, for example `fenua-ola`.
2. Click **Add file → Upload files**. Drag in **everything inside** the `fenua-ola` folder, not the folder itself, so that `index.html` sits at the top level. Click **Commit changes**.
   - `.nojekyll` starts with a dot and may be hidden. Upload it if you can; the site usually works without it.
3. Open **Settings → Pages**. Under *Build and deployment*, choose **Deploy from a branch**, branch **main**, folder **/ (root)**, then **Save**.
4. Wait one or two minutes. The site appears at `https://<your-username>.github.io/fenua-ola/`. GitHub shows the link at the top of the Pages settings.

To update the site later, upload the changed files again and commit. Pages redeploys automatically.

## Test on Meta Quest 3

1. On the headset, open **Settings → Movement tracking → Hand and body tracking** and turn hand tracking on. Allow automatic switching between hands and controllers.
2. Open the **Meta Quest Browser** and go to your GitHub Pages link. It must be `https://`.
3. Optional: in the 3D section, choose **Eye level** (walk inside the model as a person) or **Tabletop** (see the whole 1:70 model beside you).
4. Press **Enter VR**, then put the controllers down. Your hands appear as small white dots on the fingertips.
5. Gestures, with either hand:

| Gesture | Action |
|---|---|
| Thumb + index finger pinch | Walk forward, in the direction you are looking (horizontal only) |
| Thumb + little finger pinch | Turn right, smoothly, while held |
| Thumb + ring finger pinch | Turn left, smoothly, while held |
| No pinch | Stop |

A small status bar below your line of sight shows the active gesture. The fingertip that is pinching turns green. At eye level you can only walk on land, boardwalks and decks. Open water stops you and the bar tells you so.

If no hands appear after about 4 seconds, a warning explains how to turn hand tracking on. Controllers still work: the trigger jumps to the green ring, the left stick walks, the right stick turns, the left grip changes the year and the right grip changes the water level. Exit with the Quest menu button, or by taking the headset off and pressing Exit VR. The page returns to its normal view.

## Test on a computer (webcam)

1. Open the GitHub Pages link in Chrome or Edge.
2. In the 3D section press **Start camera**. A dialog asks for your permission first. Then the browser asks for camera access.
3. A small mirrored preview shows your hand skeleton. The same pinch gestures walk and turn in **Walk** mode, which switches on automatically.
4. **Stop camera** turns the camera off. **Reset position** puts you back at the start. The **Debug panel** shows the XR session, hand-tracking state, active hand, active pinch, forward speed, rotation speed, scale and FPS.

The video never leaves your computer. MediaPipe runs inside the browser.

## How the gestures are detected

The same engine (`gestures.js`) is used for Quest hands and for the webcam:

- **Distances:** for each hand it measures the distance from the thumb tip to the index, ring and little fingertips.
- **Normalisation:** each distance is divided by the **hand size**, the distance from the wrist to the middle-finger knuckle. This makes the gestures work for any hand size and any distance from the camera.
- **Hysteresis:** a pinch turns **on** below 0.30 and only turns **off** above 0.45. This stops flicker near the threshold.
- **Priority within one hand:** if two fingers touch the thumb at once, the clearly closer one wins (it must be at least 20% closer). Otherwise nothing happens, so a curled ring and little finger can't cause a wrong turn.
- **Two hands:** walking with one hand while turning with the other is allowed. Opposite turns cancel each other.
- **Lost hands:** if a hand leaves tracking, its state resets and all movement stops.
- **Frame-rate independence:** movement uses the time since the last frame. Walking is 1.4 m/s and turning is 45°/s.

## The 1:70 scale

- **Scene units** are metres of the real island: 1 unit = 1 m of Fongafale.
- **The model** is at 1:70, so 1 unit = 1/70 m of the physical model.
- **The headset** reports head movement in real metres. This is never scaled by hand and never forced to a fixed height.
- **One transform:** the camera, controllers and hands sit inside one rig group. The only thing that changes between views is the rig's uniform scale:

| View | Rig scale | Meaning |
|---|---|---|
| Eye level | 1 | 1 real head-metre = 1 island metre = 1/70 m of model. Your real eye height of about 1.60 m is 1.60 island metres, which is 1.60 / 70 ≈ 0.02286 m on the physical model: a person's view inside the 1:70 model. |
| Tabletop | 70 | 1 real head-metre = 70 island metres = 1 m of model. You see the 1:70 model at its true physical size, about 14 × 26 m, with its base at 75 cm, standing just outside its lagoon edge. |

Because the whole rig scales together, your head height, the distance between your eyes and your hand size stay consistent with each other. This is why you see the model as a person would, rather than with a squashed or tilted view. Walking speed is also multiplied by the rig scale, so 1.4 m/s is a walking pace in both views. If the headset has no floor reference (`local` instead of `local-floor`), the rig is lifted by the reference eye height of 1.60 m.

## Adding .glb models

Put the files in `assets/models/` and list them in `assets/models/models.json`:

```json
[
  { "file": "my-building.glb", "position": [0, 2.7, -120], "rotationY": 0, "scale": 1 }
]
```

Positions are in scene units (island metres). x runs from −500 (lagoon) to 500 (ocean), z from −900 (north) to 900 (south), and y is height above today's average sea. Use `"scale": 70` for a model drawn in 1:70 model-metres.

## Run the tests

You need Node.js 18 or newer:

```
node --test tests/gestures.test.mjs
```

There are 15 tests. They cover the pinch on/off thresholds, hysteresis, normalisation by hand size, priority and ambiguity, two hands, lost hands, the MediaPipe landmark mapping and the 1:70 constants.

## What has and has not been tested

- **Tested in a desktop browser (Chromium, software rendering):** the page, simulation, plan, 3D model, walk mode, debug panel, scale switch and camera dialog load and run without JavaScript errors.
- **Tested in Node:** the gesture engine, with the tests above.
- **Not tested on a real Meta Quest 3:** immersive VR, Quest hand tracking and controller input. They follow the WebXR Hand Input standard and the three.js WebXR API, but no headset was available, so check them on the device.
- **Not tested with a real webcam:** the MediaPipe camera mode needs a real camera and internet access to download the model. The pinch thresholds (0.30 and 0.45) may need small adjustments in `js/gestures.js` after trying them on the headset.

## Notes

- The simulation is a design hypothesis, not a forecast. The terrain is simplified, not surveyed.
- Sources are listed at the bottom of the page.
