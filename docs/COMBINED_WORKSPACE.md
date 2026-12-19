# Combined workspace handoff — December 19, 2026

Branch: `integration/haptic-research-2026-12-19`.

## Source work preserved

| Source branch | Included head | Contribution |
|---|---|---|
| `feature/emg-placement-lab-2026-10-31` | `4552426` | RoArm model/controls, six-channel placement lab, guided sequence, haptic studio with curved torso/shoulder/sleeve sites |
| `codex/classification-and-camera-movements` | `09218c1` | Saras's acquisition/hand+arm tracking through `3c38760`; Abhay's motion/classification tools `3b6df9f` and gesture CNN `09775ea` |
| `codex/research-acquisition` | `5198f19` | Acquisition history and research documentation |
| `main` | `813117f` | Archive-trained live finger control `6a19cd3` and documentation |

All four heads are ancestors of this branch. Original author history is retained.
The incoming classification ZIP fixtures were already tracked upstream. No local
participant recordings, calibration, generated models or credentials were added.

## Integration decisions

- One FastAPI server serves acquisition at `/`, the RoArm at `/arm/`, and the vest
  at `/arm/haptics.html`. Navigation connects the pages. It now supports the same
  separate calibration files as `serve.py` for shared reference, bipolar pairs and six-channel sessions.
- The acquisition app is the entry point. Its data format, camera worker, signal
  processing, movement labels and model training code are preserved. The arm
  page runs the research ZIP decoder with RoArm kinematics and a manual gripper.
- ZIP training uses research exports to fit finger activation templates. It runs
  on the eight-channel arm page. Import automatically selects the recording's
  bipolar or shared-reference wiring. A connected board must already match.
  The placement lab uses shared reference. Six-channel sessions stay separate.
  Synthetic ZIPs cannot control a connected Cyton stream. Missing/disabled joint
  mappings are ignored. Commands expire after 250 ms without fresh features.
  In Simulate mode only, release the joint keys or buttons to stop demo motion.
- Isolation pauses motion and clears the ZIP decoder on entry/exit. Imported ZIP
  parameters are held in memory; re-import after reloading. The on-screen main
  signal envelopes use the existing WASM processing; ZIP decoding separately uses
  the recorded research filter profile without silently changing that profile.
- `gesture_cnn` is included in Python package discovery. It remains an offline
  multi-task model. The separate `emg_research` finger model has its existing
  prediction API. Neither CNN is automatically connected to the haptic studio.
- The legacy WiFi Shield relay remains in `serve.py`; the combined FastAPI server
  does not expose that relay. USB Web Serial is browser-based in both viewers.

## Run and storage

Follow the root README for installation and one-server startup. No camera or
serial permissions are requested automatically. Fresh builds use primitive arm
geometry until `fetch_models.py` downloads the optional Waveshare STL meshes.

| Data | Location |
|---|---|
| Acquisition sessions, raw EMG and camera landmarks | `data/sessions/`, or `EMG_DATA_DIR` / `--data-dir` |
| Learned model outputs | `artifacts/` (ignored) |
| Arm calibration | `calibration.json`, `calibration-bipolar.json` or `calibration-six.json` in this checkout |
| Placement trials | Browser IndexedDB; export JSON and use acquisition's placement import |
| Vest layout and protocol | Browser localStorage; use Export/Import JSON to move between origins |

Changing the port or hostname creates a different browser storage origin. Existing
recordings/settings are not deleted or automatically copied. A six-channel
placement import preserves data for review; it does not make it compatible with
an eight-channel model. Camera video is not recorded by the acquisition app.

## Code map

- `src/`: Rust signal processing, controllers, RoArm kinematics and WASM renderer.
- `www/main.js`, `serial.js`, `roarm.js`: arm UI, Cyton transport, hardware interface.
- `www/isolation*.js`: placement experiment, sequence, recording and replay.
- `www/haptics-app.mjs`, `haptics-core.mjs`, `vest-{view,layout}.mjs`: paired viewers,
  temporal/spatial mappings, garment geometry and motor layout.
- `www/acquire/`: acquisition UI, shared processing, movement cues, camera worker.
- `www/archive-worker.js`, `trained-control.js`: ZIP import and live template decoder.
- `emg_research/`: local API, recording storage, filtering, dataset, finger CNN and RL.
- `gesture_cnn/`: Abhay's class + camera-target model, training and offline prediction.

## Validation

Run `cargo test`, `npm test`, and `.venv/bin/python -m pytest -q`.
Build the browser renderer with `wasm-pack build --target web --out-dir www/pkg`.
Additional integration checks exercise calibration persistence, disabled/stale
ZIP commands and a small synthetic gesture-CNN train/checkpoint/predict roundtrip.
These checks establish software behavior, not human classification accuracy,
physical arm operation, camera accuracy or motor electrical operation.

On December 19, all 65 Rust tests, 38 JavaScript tests and 40 Python tests passed.
The release WASM build succeeded. The Python suite reported one upstream
Starlette warning about its HTTP test client.

Browser checks (December 19): both 3D viewers render with Waveshare meshes; pause
zeros haptic output; six-channel synthetic placement completes all three rest
periods at 250 Hz without interruptions and saves to IndexedDB; synthetic ZIP
import enables trained control; disabled finger mappings run without JS errors.
On the unified server, acquisition saved 1,745 synthetic samples and 174 generated
labels, exported ZIP, and the archive verifier checked all four files. Arm gain
settings survived reload through the new calibration API. Both MediaPipe models
ran successfully on a blank frame without requesting camera access. Tested flows
reported no JavaScript errors. A blank frame is a load/inference check, not proof
of tracking accuracy on a person.

A second test used the research recorder's default bipolar profile. A 31-second
synthetic session produced 7,935 samples and 793 generated labels. Its exported
ZIP selected bipolar wiring in the arm viewer and learned all four finger groups.
The synthetic thumb command moved the base from 0° to 29.1° while the shoulder,
elbow and gripper stayed fixed. The base held after release. An automated test
also feeds synthetic Cyton packets through the trained decoder for all four
groups. The recorder and ZIP demo now share the research signal generator.
