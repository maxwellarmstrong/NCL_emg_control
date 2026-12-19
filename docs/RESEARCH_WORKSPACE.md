# EMG Arm

## Start here

This is the newest research branch. It contains the acquisition and camera-labeling tools, plus an experimental 1D CNN that predicts a prompted movement class and camera-measured motion amount from EMG windows.

**Quick path:** follow [Install and run the acquisition app](#install-and-run-the-acquisition-app) to record data. To create and train the paired-movement model, follow [Gesture CNN experiment](../gesture_cnn/README.md). Start with synthetic recordings only to check the data flow; use real, session-separated recordings for meaningful evaluation.

**Important boundary:** the gesture CNN currently trains and predicts offline. Its output is not yet loaded into or used to control the live simulator. The model's camera targets are supervision labels, and its arm angles are monocular estimates. See [RESEARCH.md](../RESEARCH.md) for recording limits and methodology.

The earlier [`codex/research-acquisition`](https://github.com/maxwellarmstrong/NCL_emg_control/tree/codex/research-acquisition) branch contains the acquisition pipeline before the paired-gesture CNN additions. The separate [`feature/emg-placement-lab-2026-10-31`](https://github.com/maxwellarmstrong/NCL_emg_control/tree/feature/emg-placement-lab-2026-10-31) branch is a RoArm and electrode-placement experiment.

## Finger-decoding research workspace

The research workspace adds a local acquisition app and a Python learning pipeline
for continuous finger-motion decoding. The existing Rust/WASM arm simulator is
still available separately. [RESEARCH.md](../RESEARCH.md) contains the full equipment
list, recording protocol, synchronization assumptions, model architecture, and RL
experiment plan.

### What was added

| Area | Implementation |
|---|---|
| Acquisition web app | Eight-channel EMG traces; Cyton Web Serial connection; 250 Hz and 2 kHz synthetic streams; guided movement cues; recording controls and session library |
| Camera supervision | Local hand + arm tracking in a worker; shoulder/elbow/wrist overlay and arm angles; open/closed finger calibration; independent hand/arm quality flags |
| Local recorder | FastAPI backend; raw EMG, timestamps, landmarks, calibration and settings saved to disk; retry-safe batches; ZIP export; train/validation/test assignment per recording |
| Biosignal preprocessing | Shared causal Butterworth SOS filters in Python and JavaScript; optional narrow mains notch; startup, gap, clipping and suspicious-timing exclusion |
| CNN and baselines | Temporal CNN with continuous flexion, simultaneous activation and isolated-finger classification heads; training-only normalization; session-separated evaluation; LDA and random-forest baselines |
| RL starter | Gymnasium residual-control environment; bounded actions and simulated joint limits; PPO/SAC training and comparison with zero residual |
| Dependencies and checks | Python project and CPU dependency lock, npm lock, local model download and launch scripts, filter diagnostics, Python and JavaScript tests |

### Install and run the acquisition app

The tested environment is **Windows x64, Python 3.12, Node.js/npm and CPU PyTorch**.
From the repository root:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements-lock.txt
npm ci
.\.venv\Scripts\python.exe scripts/download_models.py
powershell -File scripts/start-lab.ps1
```

Open <http://localhost:8081> in **Chrome or Edge**. On subsequent runs, only the last
command is needed. Select **Synthetic demo** to try the complete recording workflow
without electrodes or camera access. For real data, connect the Cyton, enable the
camera, and capture open and closed calibration poses before recording.

Keep your **shoulder, elbow, wrist and fingers** in frame and select **Side**.
The camera now runs Hand Landmarker and Pose Landmarker Lite on the same frame.
It displays elbow flexion (0° = straight) and the upper-arm angle relative to the
torso when the hip is visible. Arm tracking works without finger calibration;
occluded arms are marked unavailable. Both version-1 models are downloaded by
`scripts/download_models.py`. After updating an existing installation, rerun that
script, restart the recorder, and reload the browser.

Arm landmarks, visibility scores and angles are saved in the `arm` object of each
`vision.jsonl` frame, with validity independent of the finger label. These are
monocular estimates, not calibrated motion capture. The CNN still predicts five
finger targets; arm-output training and forearm pronation/supination are future
work. See [camera measurements](../RESEARCH.md#arm-tracking).

Open the app through that HTTP address, rather than double-clicking
`www/acquire/index.html`. A direct HTML file now shows a styled preview and a
launch link; recording, camera tracking and live controls require the local server.

The server binds to this computer's loopback address. Raw EMG and landmarks are
saved under `data/sessions/`; camera video is not saved. Recordings, generated
artifacts, downloaded models and installed dependencies are excluded from Git.

### Data storage, backup and existing placement work

The Session Library shows the exact local directory. **Download ZIP** creates an
additional browser download; the original stays on disk. **Download completed
recordings** archives completed sessions with per-file SHA-256 checksums.
`EMG_DATA_DIR` selects a dedicated data folder shared across code checkouts; the
server, dataset, import and archive tools all honor it.

The existing `feature/emg-placement-lab-2026-10-31` branch keeps trials in browser
IndexedDB. Export its recording/comparison-set JSON, then use **Import placement-lab
JSON** to preserve those trials in the research app's local archive. Raw samples,
channel mappings, stage/retry boundaries and cues are retained. Placement cues
are explicitly excluded from camera-supervised finger datasets.

```powershell
.\.venv\Scripts\python.exe -m emg_research.storage backup --output artifacts/backups/session-set-01.zip
.\.venv\Scripts\python.exe -m emg_research.storage verify artifacts/backups/session-set-01.zip
.\.venv\Scripts\python.exe -m emg_research.storage restore artifacts/backups/session-set-01.zip --data-dir D:\EMG\restored
```

The restore directory is an example. Keep a verified backup on an independent
private device/service; a copy on the same disk does not protect against disk loss.
No cloud upload is automatic. See [storage and repository integration](docs/INTEGRATION.md)
for the reviewed branches, formats, configuration and remaining controller work.

### Filtering and hardware limits

**The standard Cyton USB radio streams at 250 Hz.** Its research waveform filter
uses **20–100 Hz**. The **20–450 Hz** profile requires native **2 kHz** acquisition
and is currently available only for synthetic development. Upsampling Cyton data
does not restore the missing bandwidth. See the
[OpenBCI sample-rate documentation](https://docs.openbci.com/Cyton/CytonSDK/#sample-rate).

Both profiles use persistent causal SOS state and an optional 50/60 Hz notch
(Q=30). They do not apply common-average subtraction or the original simulator's
rectified control envelope. Tests verify filter stability, frequency response,
and agreement between the browser and SciPy. These are validated starting
profiles; the best cutoffs and notch settings still need evaluation on real
training/validation recordings.

The ADC also has a nominal −3 dB bandwidth of about **65 Hz at 250 SPS**, so the
software passband is not a flat hardware response. Filter diagnostics include
the nominal ADC response identified in the placement branch's research.
[TI ADS1299 datasheet](https://www.ti.com/lit/ds/symlink/ads1299.pdf)

Each waveform now has **positive, zero and negative µV ticks**. **Shared auto** is
the default so channel amplitudes are comparable. Choose **Fixed** to hold one
range across channels, or **Auto · each channel** to inspect weaker signals.
Off-scale traces are flagged and clipped within their own row; changing the
axis never changes recordings or CNN input. Min/max plotting preserves brief
peaks instead of skipping every Nth sample.

Segmentation retains **200 ms trailing windows / 50 ms scheduled hops**. Counter
gaps, time gaps, clipping and uncertain timing reset preprocessing; a full second
of clean recovery is excluded. The live predictor and dataset builder use the
same rules. Amber traces show settling and paths break at rejected/missing data.
Long acquisition gaps no longer emit duplicate windows from stale samples. Rebuild
datasets and retrain existing models to use preprocessing version 2.

### Build datasets and train

Record complete, calibrated sessions assigned to each of **Training**, **Validation**
and **Held-out test**, then run:

```powershell
.\.venv\Scripts\python.exe -m emg_research.dataset --sessions data/sessions --output artifacts/dataset.npz
.\.venv\Scripts\python.exe -m emg_research.train --data artifacts/dataset.npz --output artifacts/model.pt --epochs 30
```

The dataset builder creates 200 ms windows with 50 ms scheduled updates and
rejects invalid signal/label intervals. Whole recordings remain in one split;
overlapping windows must never be randomly divided across splits. Synthetic
recordings are excluded by default. Reload the app after training to enable
**Compare a trained CNN**. Predictions are displayed but do not drive an actuator.

Add `--require-arm` to the dataset command when every finger-training window must
also have valid arm tracking. This rejects arm occlusions across the whole window
and excludes older recordings without arm data; it does not add arm prediction
targets. Leave it off for existing finger-only recordings.

For RL infrastructure experiments:

```powershell
.\.venv\Scripts\python.exe -m emg_research.rl --algorithm ppo --steps 2048 --output artifacts/rl-ppo
.\.venv\Scripts\python.exe -m emg_research.rl --algorithm sac --steps 2048 --output artifacts/rl-sac
```

The current RL environment uses a synthetic decoder surrogate. Connecting a frozen
EMG model, a five-finger simulator, and real closed-loop experiments is future work.
The [research guide](../RESEARCH.md#reinforcement-learning-direction) distinguishes
continuous residual control from the cited paper's offline AWAC classifier adaptation.

### Validation and next steps

```powershell
.\.venv\Scripts\python.exe -m pytest -q
npm test
.\.venv\Scripts\python.exe scripts/filter_report.py
```

The initial implementation passed **20 Python tests and four JavaScript tests**,
including filter parity, recording retries, session split checks, model/RL
interfaces, and a training → checkpoint → prediction API round trip. Browser
checks covered synthetic recording/export at both rates and local MediaPipe
worker loading. The 2 kHz test export contained 109,829 unique, ordered samples,
matching its saved metadata. Four-epoch CNN training and short PPO/SAC runs also
completed on synthetic data.

The storage/integration follow-up passed **33 Python tests and four JavaScript
tests**, adding verified backup/restore, placement import and wiring checks.
Compatibility was also checked against the placement branch's own JavaScript
record validator. See [integration validation](docs/INTEGRATION.md#validation).

The arm/plot follow-up passed **38 Python tests and nine JavaScript tests**,
including browser/SciPy parity across counter gaps, time gaps and clipping;
occlusion-aware segmentation; arm-frame persistence; angle geometry; numeric
axis scaling; and peak-preserving plot bins. Both local camera models ran in
Chrome against a blank frame and Google's pose test photo, detecting both arms
in the latter. Browser checks covered the three scale modes.
Optional positive pose detection can be reproduced with:

```powershell
.\.venv\Scripts\python.exe scripts/download_models.py --test-fixtures
```

Then open <http://localhost:8081/assets/vision-smoke.html> and choose **Check official
pose fixture**. The test photo is downloaded from Google's MediaPipe test assets,
verified against its upstream SHA-256, and ignored by Git.

**Real Cyton acquisition, real camera-label quality, human decoding accuracy, and
end-to-end latency still need validation.** Timestamps are browser-clock estimates,
not hardware synchronization. Next steps are to collect separate real sessions,
estimate EMG/camera delay from training data, compare filters and model baselines,
then integrate the frozen decoder into simulation for RL experiments.

### Research code map

```text
www/acquire/              acquisition UI, packet parser, live filters, hand + arm trackers
emg_research/server.py    local recording/export and prediction API
emg_research/signal.py    filter profiles and causal preprocessing
emg_research/dataset.py   alignment, quality checks and training windows
emg_research/model.py     temporal CNN and checkpoint loading
emg_research/train.py     training, baselines and held-out-session evaluation
emg_research/rl.py        residual-control simulation and PPO/SAC runners
emg_research/synthetic.py reproducible synthetic recording generator
emg_research/placement.py placement-export validation and import
emg_research/storage.py   archive manifests, verification and restoration
scripts/                 launch, model download and filter diagnostics
tests/                   Python and JavaScript checks
```

## Original arm simulator

Drive a simulated 4-axis wall-mounted robot arm with forearm/upper-arm muscle
signals from an OpenBCI Cyton. The arm sticks straight out of the wall. Its base
is a two-axis gimbal: yaw (left/right), then pitch (up/down). After that come an
elbow and a wrist, which both bend in the arm's plane, and a gripper on the end. Kinematics, rendering (WebGL2) and the EMG signal chain are Rust
compiled to WASM; the page talks to the Cyton dongle directly via Web Serial.

## Build & run

One-time setup (Windows):

```powershell
winget install Rustlang.Rustup
rustup target add wasm32-unknown-unknown
cargo install wasm-pack
```

Build and serve:

```powershell
wasm-pack build --target web --out-dir www/pkg --no-typescript
python serve.py          # serves www/ on :8080 with caching disabled
```

Open <http://localhost:8080> in **Chrome or Edge** (Web Serial needs a Chromium
browser and a secure context; `localhost` counts).

Tests (parser, filters, pipeline, kinematics): `cargo test`

## Using it

- **Manual**: Q/A base yaw, W/S base pitch, E/D elbow, R/F wrist, or drag the sliders.
  Drag the 3D view to orbit, scroll to zoom.
- **Simulate**: generates a fake Cyton byte stream (DC offsets, 60 Hz hum, noise)
  that goes through the real parser and filters. Holding a joint key "contracts"
  the channel mapped to it, so you can try calibration and mapping with no hardware.
- **Connect**: pick the dongle's COM port. The page resets the board, configures all 8
  channels for EMG (gain 24, bias on, SRB2 per the **Electrodes** setting) and starts streaming.

### First session with electrodes

1. Plug in the dongle (switch on **GPIO6**), turn the Cyton on (**PC** position).
2. Connect, then check that **Packets/s ≈ 250** and the channel bars sit near zero at rest.
3. Click **Full calibration** (about a minute). A guide over the 3D view walks
   through each step with a countdown, a progress bar, a live level meter and
   audio cues: first relax completely (rest floor), then for each muscle **GET
   READY → PULSE → RELAX**. A pulse is light *intention*: tense as if about to
   make the movement, but keep the arm still. That level becomes full speed, so
   later pulses drive the arm without real movement. The schedule runs on the
   board's sample clock, so the cue and the recorded window always line up.
   Each phase shows a live signal check, and that check decides when the phase
   advances:
   - **Rest:** counts only still seconds. All electrodes need contact, and a jump
     on any channel reads as movement.
   - **Pulse:** counts only seconds where the cued muscle is at least 2× its rest.
   - **Relax:** waits until every channel is back near rest.

   The countdown pauses while the signal isn't clean, and only clean samples are
   recorded. A dead electrode can be passed with **Skip this step**. At
   the end each muscle gets a pulse-to-rest ratio; redo a weak one with its
   **Pulse** button.
4. Tune **Threshold** (dead-zone) and **Gain**. Pulsing the + muscle of a pair
   moves the joint one way, the − muscle the other; co-contraction cancels.
   Joints use hysteresis: they start at the threshold and stop at half of it.

## Train the live arm from a research ZIP

In the research acquisition app, record a **Training** session at 250 Hz with the
camera calibrated. Include several seconds relaxed with the hand open, then curl
one finger at a time and return to rest between curls. Download the completed ZIP.
In this simulator, open **Control source → Training recording** and select that ZIP.
Training runs locally in a browser worker. It accepts individual and multi-session
exports, uses completed training sessions, and checks the imported files against
the archive's SHA-256 manifest. Use the same participant, hand, electrodes and
channel order for training and live use.

The simulator displays which finger patterns it learned and selects the recorded
wiring. Click **Connect** for live Cyton control. A light curl drives the assigned
joint backward, a firm curl drives it forward, and relaxing stops it. The finger
grid selectors assign thumb, index, middle and ring/little to arm joints. Only
the strongest finger controls a joint at any moment. Speed scales its command.
To switch back, select Manual or EMG. Reloading clears the calibration; import
the ZIP again to restore it. Synthetic 250 Hz recordings are for Simulate only.

Training aligns 200 ms windows of filtered eight-channel EMG to valid camera
flexion labels using the recorded label delay. The decoder estimates resting
noise and an activation pattern for each isolated curl. Live control uses the
same filter and features, updates every 40 ms, and smooths commands before
sending them to the original arm. A sample gap, clipping or stale stream clears
or suppresses motion until fresh data is available.

## Finger grid mode

**Control scheme → Finger grid** swaps muscle pairs for 8 electrodes in a 2×4 grid
on the underside of the forearm, which is usually hairless (diagram: `www/finger-grid.svg`,
also under **Electrode guide**).

- **Grid placement:**
  - Upper row (CH1–4): a quarter of the way from the elbow crease to the wrist.
  - Middle row (CH5–8): halfway down.
  - Each row runs from the thumb side to the pinky side, with gel centres about 2 cm apart.
  - The order within a row (or even across rows) doesn't matter. Nothing in the decoder
    is tied to a position: calibration learns each finger's pattern from whatever site
    is on which channel. Recalibrate after moving electrodes.
  - With large pads (e.g. 3M Red Dot), trim or overlap the foam, but the gel spots must
    not touch. Tape over the grid.
- **Wiring:** either option works.
  - Single row (10 pads): REF on the elbow point.
  - Pairs (17 pads): two pads per site along the forearm.
- **Each finger drives one joint.** Defaults (change them in the panel):
  - Thumb → base yaw
  - Index → base pitch
  - Middle → elbow
  - Ring + little → wrist
- **Simple bands (the default for now):** power under ¼ of the ceiling holds, ¼ to ½
  drives −, and over ½ drives + with no upper cap. There's a little hysteresis (back to
  rest under 0.2, back to − under 0.45), and real movements are *not* rejected. Turn
  **Simple bands** off in the panel for the adaptive bands below.
- **Adaptive bands:** how firmly you tense the finger picks the direction. Power runs
  from 0 (rest) to 1 (the ceiling, where the finger really starts to move):

  | Power | Joint |
  |---|---|
  | rest, plus a buffer | holds |
  | faint (around the finger's level) | − direction, once the level has settled for 0.15 s, so a rise to + never twitches − |
  | firmer (above the split) | + direction, after 0.1 s above it, so overshooting on the way to faint doesn't flick + |
  | above the ceiling | every joint holds: that's a real hand movement, not a command |

- **The stasis band** sits just above your measured resting noise (its 99th percentile
  plus a small margin, at least 4% of the ceiling).
- **Arm posture:** raising the forearm tenses the flexors under the grid a little, and
  without help that resting tone reads as finger tension.
  - Calibration records rest in three postures: limp on the table, forearm raised with
    the elbow down, and arm held up unsupported. Each raised posture becomes a pattern
    of its own.
  - A slow fit (averaged over 0.5 s, with the finger patterns in it too) works out
    which posture the arm is in. That posture's baseline is taken out before the finger
    powers are measured.
  - Each finger's noise floor blends between the floors measured in each posture.
  - The panel shows the posture the decoder sees (e.g. "forearm raised 89%").
  - Raised postures can be skipped; the limp one can't, since everything is measured
    against it.
- **Decoding:** each finger's power comes from a non-negative fit of all four finger
  patterns across the grid. A finger leaking onto its neighbours' electrodes doesn't
  move their joints, and electrodes that lose contact are left out of the fit.

**Calibrate + train** (about 4–5 min) runs two phases. All meters are averaged over
about 0.25 s so they don't jitter.

1. **Phase 1, round by round** (full-screen guide with a power bar). Each round goes
   through every finger before the next round starts:
   - **Round 1, strong flex** (a real movement): learns what each finger looks like.
   - **Round 2, half strength:** sets each finger's ceiling (the softest part of that
     flex). Every finger's strong pattern is known by now, so if a different finger
     is the one lighting up, the guide names it ("Index is stronger: keep the other
     fingers loose") and doesn't record.
   - **Round 3, faint:** tension only, in a box from just above your resting noise
     up to 30% of the ceiling. The same wrong-finger check applies. The round
     re-learns the finger's pattern only if it still looks more like that finger
     than any other; otherwise the results mark it "mixed" and leave the pattern alone.
2. **Phase 2, per finger** (a small meter over the 3D view, so the arm stays visible):
   - 8 trials alternate faint (−) and firmer (+).
   - The meter's centre line is the target level. The fill grows red to the right
     when you're over it and green to the left when you're under; each end is the
     edge of that band.
   - Bring it to the centre and hold for a second, while only that finger's joint moves.
   - **The targets stay put; the decoder learns you.** It watches where your faint
     and firm attempts really average (raw power over each trial's last second) and
     remaps that finger's power axis, so your typical faint lands mid −-band and
     your typical firm mid +-band.
     - The remap moves halfway toward what it saw the first time, then ⅓, ¼, ⅕ …,
       so it settles on your average rather than chasing you.
     - It carries over between **Train only** sessions until you recalibrate.
   - **Never ambiguous:** the remap keeps your faint and firm at least twice your
     own wobble apart (and at least 60% of the faint level), and it never stretches
     resting noise (1.3× the noise floor) over the rest line.
   - **Wobble filter:** the more fast jitter you have on a finger relative to the
     band width, the more that finger is smoothed. That runs from 60 ms up to at
     most 200 ms of extra lag. Slow drift doesn't count, since smoothing can't remove it.
   - The results show where you held each direction ("you held") and the smoothing
     each finger got.
   - (Adaptive bands) both targets always fit under the ceiling. In a noisy posture
     or on a weak finger they squeeze together, but the + band never disappears.

The results list each finger's faintest level, how often that faint tension read as
the right finger ("isolated"), training hits, and the final faint level.
**Redo** on a finger's row recalibrates just that finger. **Train only** practises
again.

**Drift home when idle** (Joints panel, on by default): under EMG control, a joint
with no command for 1.5 s eases back to the home pose at up to 6°/s.

## Electrode placement (default mapping)

![Electrode placement and Cyton wiring](www/electrodes.svg)

The same diagram is in the app under **OpenBCI Cyton → Electrode guide**.

The Cyton's silkscreen labels both header rows N1P…N8P. The **bottom** row is each
channel's negative input, the **top** row its positive input. Pick the matching
**Electrodes** option in the app before clicking Connect:

- **Single row · shared REF** (default, standard 10-lead cable): one electrode on each
  muscle belly → **bottom** pin of its channel; **REF** on the elbow point (olecranon)
  → **bottom SRB** pin; **BIAS** on the wrist bone (ulnar styloid) → **bottom BIAS**
  pin. Top row stays empty. The page turns SRB2 on (`x n 060110X`).
- **Pairs · top + bottom** (if you have leads for both rows): two electrodes ~2 cm
  apart along each muscle → top and bottom pin of the same channel; BIAS on bone;
  SRB unconnected. SRB2 off (`x n 060100X`). Pairs reject crosstalk from
  neighbouring muscles better.

| Joint     | + channel                | − channel                    |
|-----------|--------------------------|------------------------------|
| Base yaw  | CH1 pronator teres       | CH2 brachioradialis          |
| Base pitch| CH3 anterior deltoid     | CH4 posterior deltoid        |
| Elbow     | CH5 biceps               | CH6 triceps                  |
| Wrist     | CH7 wrist flexors        | CH8 wrist extensors          |

You can reassign any channel to any joint direction in the **Mapping** table.

## Signal chain (per channel, 250 Hz)

Raw µV → 4th-order Butterworth high-pass 20 Hz → **common-average reference**
(single-row mode: subtract the mean of the channels with contact, cancelling the
hum and noise the shared REF puts on all of them) → wide notches (Q 5, each applied
twice) at mains and its 2nd harmonic → full-wave rectify → 5 Hz low-pass (envelope)
→ normalise between the rest floor and the pulse level (90th percentiles of
each recording) → `input = hysteresis(a+ − a−, threshold) × gain` → joint velocity.

Channels whose input is railed (electrode off) are shown as **off**, left out of
the common average, and read as zero.

### Decoder: pattern vs. per channel

- **Pattern · all channels** (default once calibrated): each sample is explained
  as a non-negative mix of the calibrated movement patterns (synergy
  decomposition by NNLS).
  - Channels are scaled by their resting noise, and offline electrodes are left
    out of the fit.
  - Each movement gets its own intensity (1 = the calibrated pulse), and
    crosstalk is part of each pattern instead of reading as another movement.
  - **Compound movements:** up to two movements drive their joints at once. The
    weaker one only counts if it reaches 35% of the stronger; below that it's
    treated as crosstalk.
  - Opposite movements on one joint net out. A pattern split between, say,
    wrist flexors and extensors gives a small net movement, not the wrong one.
  - Each movement engages at the threshold and holds down to half of it.
  - The **Mapping** table decides which movement drives which joint direction.
  - The overlay over the 3D view shows the movements in play and their intensity.
  - The calibration results list how often each movement was recognised on
    held-out data, and which ones get mixed up.
- **Per channel**: each joint follows its own pair of channels, as before.

**Offline electrodes:** once calibrated, a channel that loses contact is
estimated from the working ones, and shown with a `~` and a dashed bar.
1. The working channels give each movement's probability.
2. The missing channel is then predicted from how it varied with the others,
   within each movement, during calibration.

Both decoders keep running on the estimate. Calibration never uses estimates.

Why: on a single-row setup the 60 Hz hum came in at about 290 µV, identical on
every channel. The board's clock puts it at about 59.9 Hz, where a narrow notch
barely works. The common average plus wide notches brought the resting envelope
from about 42 µV down to 2–4 µV.

## Troubleshooting

- **"No response from the board"**: wrong COM port, or the dongle switch is on RESET.
- **"Dongle answered but the board did not"**: Cyton off or out of range; try
  power-cycling both.
- **Data lags about half a second, or arrives in bursts / choppy**: set the FTDI latency
  timer to 1 ms (Device Manager → COM port → Port Settings → Advanced), then replug the
  dongle. The Windows default of 16 ms never expires on a continuous stream, so the driver
  waits for a full 4 KB transfer, which is about 480 ms of Cyton data. The setting is per
  dongle, so a new dongle needs it again.
- **Bars high at rest**: check skin prep/gel and that BIAS (and REF in single-row
  mode) are attached on bone; recalibrate rest.
- **Board never answers / BOARD_NOT_READY in the OpenBCI GUI, but the dongle reports
  "System is Up"**: the Cyton's main firmware is missing or non-standard. Reflash
  the official Cyton firmware (v3.1.2) through the dongle. To enter the bootloader,
  hold PROG while switching the board OFF → PC; the blue LED blinks.
- **Mains**: switch to 50 Hz outside North America.

## Layout

```
src/arm.rs            wall mount, joint limits, velocity integration, forward kinematics
src/render/           WebGL2 renderer, meshes, orbit camera, arm → parts
src/emg/cyton.rs      33-byte packet parser (resync, drop counting, µV scaling)
src/emg/filter.rs     biquads
src/emg/pipeline.rs   envelope, guided calibration, decoder / channel-pair → joint commands
src/emg/decoder.rs    synergy (NNLS) decoder, offline-channel imputer, cross-validation report
src/emg/finger.rs     finger grid: per-finger power, rest/faint/firmer bands, phase 1 + 2 coach
src/lib.rs            wasm-bindgen API used by the page
www/                  index.html, main.js (UI), serial.js (Web Serial), simulator.js
```
