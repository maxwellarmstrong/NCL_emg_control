# Paired RoArm and haptic vest studio

Open `/haptics.html` on the existing NCL server. This is a **simulation-only design tool**: it pairs the existing RoArm-M2-S kinematics and HW7-style scene with an editable vest fixture. It does not connect to a robot, Cyton, camera, or motor driver.

## Start locally

Use the repository's usual WASM build and mesh download if they are not already present:

```sh
wasm-pack build --target web --out-dir www/pkg --no-typescript
python3 fetch_models.py
python3 serve.py 8768
```

Open `http://127.0.0.1:8768/haptics.html`. A plain static server also serves the studio, but the existing EMG page requires `serve.py` for its calibration/relay endpoints. No npm install is required: the vest's Three.js dependency is vendored. Missing STL files fall back to the arm's primitive geometry and are reported below the viewport.

## First experiment

1. Leave **Orbit + height** and **Follow tool position** running. The active patch follows the tool’s direction around the wearer and its height. Choose Custom protocol rules to use the saved base/shoulder/contact rules. Swap or stack the viewers, and orbit either model independently.
2. In **Layout**, apply a total-count preset (1, 28, 32, 64 or 128). Counts are totals, explicitly divided between surfaces. Alternatively set front and back separately to 0–64 and press Rebuild.
3. With Motor overlay enabled, click an empty socket on the 3D vest or the two maps to place a motor. Click an existing motor to inspect its ID and command. Use **Move to socket**, then click an empty destination; its ID stays unchanged, including when crossing surfaces. Remove or disable motors individually. The near surface is selectable in 3D; use Front/Back to switch surfaces.
4. In **Protocol**, change a source, input range, region, pattern, gain, gate or pulse-envelope rate. Add or remove rules. Change a joint slider to enter manual mode; the vest responds to the simulated joint state.
5. Choose **Custom protocol rules**, then raise **Synthetic contact** to test the contact rule. This slider stays independent of gripper opening: closing the gripper does not manufacture a measured force. The default double tap affects the upper front.
6. **Live activity** lists every motor's current intensity. **Export protocol** saves the fixture and rules; **Export output frame** saves a single simulated input/output snapshot.

Pause and hiding the browser tab set all outputs to zero. Resume is explicit. Manual sliders can reposition the simulated arm while paused, but motor commands remain zero. Preview pulse follows the master level and requires an enabled selected motor and a running simulation.

## Coordinates and identity

There are 64 logical addresses per front/back half, shown as unwrapped 8 × 8 maps. Their physical positions cover the shoulders, upper chest/back, sleeves and full torso circumference; see Body-wrap spacing below. Rows generally increase from shoulders toward waist; outer sites in rows 2–3 are sleeve sites. Columns increase from the **wearer's left to right**, consistently on both surfaces. The front map is mirrored to match looking at the wearer from outside; the back map is not. UI row/column numbers are 1–8; JSON numbers are 0–7.

Motor IDs, such as `M001`, are logical identities, not hardware pins. Moving a motor preserves its identity; removing it makes the ID available again. Rebuild/presets replace the fixture and reassign IDs. Rules target body regions, so a moved motor inherits its destination region's mappings. The current renderer depicts a generic garment, not a body scan, manufacturing pattern, or dimensionally validated fixture. Coin sizes and socket spacing are visual approximations.

## How the code fits together

| File | Responsibility |
| --- | --- |
| `www/haptics.html` / `haptics.css` | Paired viewport layout, input controls, fixture maps, rule editor, monitor; responsive stacked layout. |
| `www/haptics-app.mjs` | Initializes the existing WASM arm; handles sliders/demo motion, computes velocities from consecutive simulated poses, runs the mapping engine, updates views, imports/exports, and browser persistence. |
| `www/vest-view.mjs` | Three.js viewer, coin meshes, orbit cameras, socket raycasting, intensity colors, and selected-motor tag. |
| `www/vest-garment.mjs` | Continuous fitted torso, armholes, closed shoulders/front/sides, collar, fabric/seams, optional short sleeves, and curved lining coordinates. |
| `www/haptics-core.mjs` | Pure, reusable layout/validation/mapping library. It has no DOM or hardware dependencies. |
| `www/haptics-core.test.mjs` | Deterministic checks for placement, routing, bounded outputs, timing, import and pause behavior. |
| `src/lib.rs`, `src/arm.rs`, `src/render/` | Existing RoArm FK, joint limits and WebGL2 arm viewer, reused without modification. |

The frame loop passes desired angles in **degrees** to `App.track_joints()`, then reads the actual simulated joint angles and TCP. The arm's render-space TCP `[x, y, z]` is converted to robot-base `[x, -z, y]`, in metres (Z up). Speed sources are absolute magnitudes in degrees/second or metres/second. Motion mode changes/resumes suppress the first derivative to avoid a transition spike. Large browser frame delays advance simulation time by at most 50 ms per frame; this is an interactive simulation clock, not a real-time hardware clock.

### Mapping math

For each enabled rule, normalize its source:

```
u = clamp((source - min) / (max - min), 0, 1)
if u < threshold: skip rule
```

The threshold is a normalized gate. It does not rescale the remaining range. Invalid/missing source values produce no output for that rule.

- **Steady:** level = u.
- **Horizontal location:** a triangular band centered at column position u, at fixed rule intensity. `max(0, 1 - 4*abs(column/7 - u))`.
- **Vertical location:** the same band, with u=0 at the waist and u=1 near the shoulders.
- **Pulse train:** amplitude u, on for the first 40% of each envelope cycle.
- **Double tap:** amplitude u, on during cycle fractions [0, .12) and [.24, .36).
- **Traveling wave:** a triangular band traveling from top to bottom at the envelope rate, with amplitude u; it restarts at the top each cycle.

The output is `clamp(level × rule.gain × master, 0, 1)`. The maximum wins when rules overlap; outputs are not added. Disabled/absent motors and paused simulation output zero. Default position rules can activate a band at either end of the range even when u=0; zero position is a location, not necessarily silence.

Envelope frequency is **not** ERM motor carrier frequency. A 100% software command is not a calibrated vibration acceleration, perceived intensity or force. This library has no spin-up/down dynamics, body transfer model or perceptual simulation. Do not infer distinguishability from attractive color patterns.

### Reuse outside the page

```js
import { validateConfig, evaluate } from './www/haptics-core.mjs';
const protocol = validateConfig(JSON.parse(protocolJson));
const commands = evaluate(protocol, {
  base: 25, shoulder: -15, elbow: 110, gripper: 30,
  baseSpeed: 12, shoulderSpeed: 0, elbowSpeed: 4,
  toolHeight: 0.28, toolSpeed: 0.08, contact: 60,
}, elapsedSeconds, { running: true });
// { M001: 0, M002: 0.15, ... } — values depend on the imported rules.
```

This is the boundary for a future adapter. A physical implementation still needs an explicit logical-ID-to-driver-address map, actuator calibration, current budget, output rate, watchdog and timeout-to-off behavior. No such hardware adapter is included.

## Saving and sharing

The working design saves in `localStorage`, key `ncl-haptic-studio-v1`, for the exact browser origin. It is separate from EMG calibration files and placement recordings. It is not a cloud backup. Clearing browser storage removes it.

The version-2 JSON schema contains project name, master intensity, layout model, feedback mode, sleeve presence, motors (ID, face, row, column, enabled) and rules. Imports validate unique IDs/sockets, finite ranges, supported enums, and limits (128 motors, 24 rules, 0.1–5 Hz envelopes); version-1 imports are explicitly upgraded onto the new geometry. Invalid files leave the current design unchanged. Valid imports pause outputs for review. Camera views, active demo, contact slider and output history are not saved as part of a protocol. Output-frame export is a snapshot, not a continuous recording and not an importable protocol.

## Validation and next steps

Run `node --test www/haptics-core.test.mjs www/vest-layout.test.mjs`. Browser checks cover rendering both models, 28-motor preset, moving M001 front-to-back, contact routing, pause, JSON download/reimport, swapping/stacking and a 390 px layout without horizontal overflow. These are software checks, not hardware or human-subject validation.

Next useful study: export two small layouts with the same source and encoding, then change only motor density or location. Compare one variable at a time before combining position, velocity and contact. Later work can add signed velocity, custom motor groups, session logging, temporal waveform traces, actuator response models and measured gripper inputs. An EMG/live-arm adapter is separate future integration; this page currently runs manual/demo simulated joints only.

## Dependency provenance

Vest renderer: [Three.js 0.187.0](https://github.com/mrdoob/three.js/tree/r187), MIT, vendored in `www/vendor/three/` with LICENSE. `OrbitControls.js` has only its bare `three` import rewritten to the local module. Arm geometry and renderer retain the repository's Waveshare provenance. No runtime CDN connection is required.


## Fitted garment display

The vest now has a continuous front/back/side surface, tapered waist, broad shoulders, defined armholes, a raised collar and a closed center-front placket. **Short sleeves** switches between sleeveless and short-sleeved versions; sleeves do not add motor channels. The 64 front / 64 back logical sites follow the contoured torso, shoulder and sleeve lining. This is a generic visual fit inspired by the supplied garment reference, not a personalized fit or sewing pattern.

**Motor overlay** shows logical actuator locations/intensities over the opaque garment; they are inspection markers for internal motors, not exposed exterior hardware. Only the near face is displayed in this mode. Turn it off to view just the garment. **X-ray lining** makes the shell translucent and reveals the fixture and both arrays. Turn Motor overlay on to select/place motors in 3D; the two socket maps continue to work independently. Overlay and X-ray are display-only. Sleeve presence is saved and sleeve-off mutes its sites while preserving IDs and counts. The camera may need to be rotated to select the opposite face. The selected-motor tag follows the transformed 3D position.

## Body-wrap spacing and tool-position mode (schema 2)

The physical positions now cover the whole garment instead of two compact chest grids. The 8 × 8 maps are **unwrapped logical addresses**, not a rectangular physical fixture:

- Row 1: 16 total shoulder sites on curved shoulder-cap lines.
- Rows 2–3: 24 upper-chest/back sites, plus 8 sleeve sites (the outer columns).
- Rows 4–8: 80 sites on complete circumferential torso rows, including both sides.

`vest-layout.mjs` is the shared source of positions and normals for both rendering and tool mapping. Torso rows use numerical arc-length sampling around the actual elliptical surface (including the displayed vertical scale); columns have regular spacing down the torso. Chest and shoulder curves are separately arc-sampled. Spacing adjusts at armholes/sleeve transitions, so this is not an exactly equal-distance geodesic mesh over the entire garment. Counts and logical motor IDs stay the same; physical placements change to the new coverage. Sleeve-off hides and mutes those 8 sites without deleting their IDs.

**Follow tool position**, selected in the Feedback menu, uses the same frame's actual simulated FK. It maps robot-base `atan2(toolY, toolX)` to angle around the wearer (0 = front, positive toward wearer-left, ±180° = back). Tool height 0.05–0.45 m maps to hem–shoulder height. A Gaussian activation patch weights each site's angular and vertical distance, with 0.48 rad angular width and 0.115 model-metre height width, scaled by master intensity. Commands under 1% are suppressed. Direction is undefined within 1 mm of the base axis, so that case outputs zero. Pause, missing/invalid input, disabled motors and sleeve-off sites also output zero.

This mode encodes direction and height, **not radial reach distance, speed or contact**. Choose **Custom protocol rules** to use the separately saved joint/contact rules; the interface clearly identifies which mode is active. Rule regions now include shoulders, sleeves and side torso. The earlier default joint-angle rules did not trace the end-effector path. Reach-cycle base excursions were also small relative to their full-angle normalization. The new **Orbit + height** demo and live `Tool → motor / face` readout make the spatial relationship observable; turn the view to Back when activity travels behind the wearer.

Schema-2 exports include `layoutModel: "body-wrap-v2"`, `feedbackMode`, and `sleeves`. Old version-1 files import onto the new geometry with their original rules in custom-rule mode and a review notice. The first upgrade of a saved version-1 browser workspace keeps a backup in `ncl-haptic-studio-v1-before-body-wrap`, preserves all rules/IDs, and enables tool-position mode for this revised workflow. Export a fresh file to share the new placements.

For reuse, call `evaluateToolPath(protocol, {toolX, toolY, toolHeight}, {running})` for tool-position mode; call `evaluate(...)` for custom rules. All positions are metres in robot-base coordinates. Display-only sleeve controls now also mute absent sleeve outputs and are saved in the protocol. The sleeve-site coordinates are visual design positions, not validated wearable fit or wiring routes.

Checks: `node --test www/vest-layout.test.mjs www/haptics-core.test.mjs`. They cover site counts/coverage, approximate curved-row and torso-column spacing, tool alignment at front/back/shoulders/sleeves, pause, undefined direction, sleeve muting, and version migration.
