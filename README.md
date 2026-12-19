# EMG Arm

**Using BioAmp EXG Pills?** Start with the
[Mega 2560 R3 setup](#bioamp-exg-pill-with-arduino-mega-2560-r3) and open
[BioAmp mode](http://localhost:8080/#bioamp). The Cyton wiring and calibration
instructions below apply only to a Cyton.

## Start here

This is the default branch for the live EMG arm simulator. Use it to explore the 3D arm, try manual or simulated control, connect a Cyton board, calibrate, and work with the live-control workflow described below.

**Quick path:** follow [Build & run](#build--run), then open `http://localhost:8080` in Chrome or Edge. Use **Simulate** to learn the controls without a board. Connect the Cyton only after the page is running.

This branch focuses on the simulator. The other branches contain separate research work:

- [`codex/research-acquisition`](https://github.com/maxwellarmstrong/NCL_emg_control/tree/codex/research-acquisition) adds local EMG + camera recording and a research data pipeline.
- [`codex/classification-and-camera-movements`](https://github.com/maxwellarmstrong/NCL_emg_control/tree/codex/classification-and-camera-movements) builds on that pipeline and adds a paired-gesture CNN experiment. Its model is currently an offline experiment; it is not connected to live arm control.
- [`feature/emg-placement-lab-2026-10-31`](https://github.com/maxwellarmstrong/NCL_emg_control/tree/feature/emg-placement-lab-2026-10-31) is a separate six-channel electrode-placement lab and RoArm-M2-S simulator adaptation.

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

## BioAmp EXG Pill with Arduino Mega 2560 R3

The BioAmp panel defaults to a 5 V Mega 2560 R3 and eight analog inputs.
Each pair drives opposite directions of one joint on the simulated arm.
USB connects the Mega to the browser. No Cyton or motor controller is needed.

**Using an ESP32-S3 instead?** Follow the [ESP32-S3 instructions](#esp32-s3-alternative).
Never connect a 5 V Pill output directly to an ESP32 GPIO.

### 1. Upload the Mega firmware

Disconnect the Pills and electrodes. Open [BioAmpArm.ino](firmware/BioAmpArm/BioAmpArm.ino)
in Arduino IDE. Install **Arduino AVR Boards**, select **Arduino Mega or Mega 2560**
and **ATmega2560**, choose the USB port and upload. Close Serial Monitor and
Serial Plotter before connecting from the browser.

With Arduino CLI, the sketch defaults to the Mega. Replace PORT with the
Mega's port from the board list.

```sh
arduino-cli core install arduino:avr
arduino-cli board list
arduino-cli compile firmware/BioAmpArm
arduino-cli upload -p PORT firmware/BioAmpArm
```

### 2. Wire one Pill first

Unplug USB before wiring. Connect Mega **5V** and **GND** to separate
breadboard rails. Run the first Pill's **VCC** and **GND** to those rails
and **OUT** to **A0**. Check for breaks in the rails before adding more
Pills. Share only the power rails. Use one analog input per OUT.

The [5 V Mega](https://store.arduino.cc/products/arduino-mega-2560-rev3)
uses its supply as the default ADC reference. With the Pills on that same
supply, no voltage dividers or signal splitters are needed. For eight sites,
use eight three-lead cables and 24 compatible snap electrodes in the default
configuration. See the [Pill assembly and EMG placement guide](https://docs.upsidedownlabs.tech/hardware/bioamp/bioamp-exg-pill/index.html).
The board provides no electrical isolation.

### Channel mapping

| Pill | Mega input | ESP32-S3 GPIO via divider | Joint | Suggested muscle |
|---|---|---|---|---|
| 1 | A0 | 1 | Base yaw + | Pronator teres |
| 2 | A1 | 2 | Base yaw − | Brachioradialis |
| 3 | A2 | 4 | Base pitch + | Anterior deltoid |
| 4 | A3 | 5 | Base pitch − | Posterior deltoid |
| 5 | A4 | 6 | Elbow + | Biceps |
| 6 | A5 | 7 | Elbow − | Triceps |
| 7 | A6 | 8 | Wrist + | Wrist flexors |
| 8 | A7 | 9 | Wrist − | Wrist extensors |

### 3. Check one channel and calibrate

1. After the web build, run `python3 serve.py` and open
   [BioAmp mode](http://localhost:8080/#bioamp) in a Web Serial browser such as Chrome or Edge.
   For the first test select **Arduino Mega 2560 R3**, **A0 · test one Pill**,
   your local mains frequency and **Connect USB**.
   Look for about 500 samples/s. Unconnected inputs can show arbitrary numbers.
2. **Before attaching electrodes**, run the laptop on battery. Disconnect its
   charger, powered docks, external displays and any other mains-connected
   hardware. Keep motors and bench equipment disconnected. Remove electrodes
   before rewiring, charging or connecting test equipment.
3. For a first forearm test, use the Pill's IN+ and IN− on the same muscle,
   with REF on a nearby bony site as in the manufacturer guide. Never connect
   an electrode to board ground. Verify that the trace grows when you flex and
   settles when you relax. For multiple sites use each Pill's own three-lead
   cable. Don't join REF wires or use the Cyton shared-reference diagram.
4. Relax, click **Record rest** and hold still for two seconds. Flex the
   target muscle, click **Flex** and hold for two seconds. Repeat for each
   active input. Enable movement only after calibration. Relax to stop.
5. Disconnect, remove electrodes and power down before adding more Pills.
   Select the pair or all eight only when wired. Changing input count or mains
   frequency clears calibration. If the stream stalls, skips a scan or hits an
   ADC limit, movement turns off. Check the trace before enabling it again.

**Without hardware**, choose **Try demo**, click **Record rest**, then click
each **Flex** button to simulate calibration. Enable movement and hold Q/A,
W/S, E/D or R/F for the four joint pairs. Stopping the demo clears calibration.

**Signal format.** The Mega uses 115200 baud, tag `E7 4D` and 10-bit samples.
The ESP32-S3 uses 230400 baud, tag `E7 58` and 12-bit samples.
Each 21-byte scan contains the tag, a little-endian 16-bit counter, eight
little-endian 16-bit sample words and the XOR of the preceding 20 bytes.
The board scans sequentially at 500 scans/s. The browser shows raw counts
and uses a 20 Hz high-pass, a 50/60 Hz notch and a smoothed rectified envelope.
This mode uses its own calibration. Cyton ZIP models and finger grid calibration
are separate. Run `node --test tests/bioamp.test.mjs` with Node 22.7+.

### ESP32-S3 alternative

<details>
<summary>ESP32-S3 N16R8 firmware and input dividers</summary>

Choose **ESP32-S3** in the BioAmp panel and **IO1 · test one Pill** for
the first channel. Use eight 33 kΩ and eight 10 kΩ resistors (1%, ¼ W)
and eight 100 nF ceramic capacitors for the full setup.

### ESP32-S3 firmware

Leave electrodes and Pills disconnected for the upload. In Arduino IDE with
Espressif's ESP32 core 3.x, open [BioAmpArm.ino](firmware/BioAmpArm/BioAmpArm.ino).
For the N16R8 use **ESP32S3 Dev Module**, **16MB Flash**, **OPI PSRAM** and
**USB CDC On Boot → Disabled** for the UART/COM connector. Select the board's
USB serial port, upload, then close Serial Monitor and Plotter. Use this same
connector in the simulator. For the native USB connector use Hardware CDC and
JTAG with USB CDC On Boot enabled instead.

### ESP32-S3 wiring for 5 V Pills

For the March 2023 v1.0 boards, follow [Upside Down Labs' guidance for older
Pills](https://store.upsidedownlabs.tech/product/bioamp-exg-pill/). Use a verified
USB-derived 5 V rail with enough current for the eight Pills and the ESP32,
and a common circuit ground. Check the board's power pin labels and ratings.
Keep the power and signal leads short. **Remove any direct OUT-to-GPIO wire
before switching to 5 V.** Never feed 5 V to an ESP32 GPIO or its 3V3 pin.

The breadboard distributes power. Run one verified USB 5 V output to the
positive rail and one ESP GND to the negative rail. Connect every VCC to
positive and every GND to negative. Bridge breaks in each rail as needed.
N16R8 identifies memory capacity, so check the specific carrier's pinout
and output rating first. With electrodes off, verify the rail with the meter
as you add boards. Keep all eight OUT wires separate. No splitter, analog
multiplexer or external ADC is needed.

The electrodes sense a small voltage difference. The [powered amplifier and
filter](https://github.com/upsidedownlabs/BioAmp-EXG-Pill/blob/main/schematic.pdf)
produce a much larger signal centered near half the supply. An open electrode,
motion or interference can drive OUT near either rail. A resting meter reading
doesn't bound the peaks. Use this divider on each OUT, with the capacitor
close to the ESP32 input.

```text
Pill OUT ── 33 kΩ ──┬──── ESP32-S3 GPIO 1 (first channel)
                    ├──── 10 kΩ ─── GND
                    └──── 100 nF ── GND
```

The junction voltage is OUT × 10/43. At 2.50 V on OUT, expect about 0.58 V
at the GPIO. At 5 V, expect 1.16 V. Even at 5.25 V with the specified ±2%
resistor tolerances the worst case is about 1.26 V. This stays below the
[ESP32-S3 startup limit of 1.4 V for the low range](https://docs.espressif.com/projects/esp-hardware-design-guidelines/en/latest/esp32s3/schematic-checklist.html#adc)
without sequencing the power by hand. The tradeoff is less ADC range. The
100 nF capacitor reduces noise and forms a low-pass filter near 207 Hz with
the divider. It cannot prevent overvoltage or provide electrical isolation.

**Bench test before connecting any GPIO.** With no electrodes attached,
measure the VCC rail and the voltage at each divider junction relative to GND.
For a known test input, power down, leave the Pill OUT and GPIO disconnected,
and wire the 33 kΩ input to the verified 5 V rail. Power up and check for
about 1.16 V at the junction. Power down, remove the test wire, and only then
attach the Pill and GPIO. Check one channel before adding the rest.

**Optional resistor packs.** A Bourns 4116R-1-333LF (eight isolated
33 kΩ resistors) and a 4609X-101-103LF (eight bussed 10 kΩ resistors)
can replace all 16 loose resistors. Use a separate
breadboard section with A–E and F–J connected in strips on opposite sides
of the center gap. Verify the pin 1 marks against the
[DIP](https://www.bourns.com/docs/product-datasheets/4100r.pdf) and
[SIP](https://www.bourns.com/docs/product-datasheets/4600x.pdf) diagrams.

1. Straddle the center gap with the 33 kΩ DIP. Pins 1–8 go in E10–E17,
   pins 16–9 in F10–F17. Each resistor crosses the gap in its own row.
2. Put the 10 kΩ SIP in G9–G17 with common pin 1 at G9. Wire J9 to GND.
3. In each row 10–17, use A for that Pill's OUT, H for a capacitor to the
   ground rail, and J for the GPIO jumper. Use the GPIO order in the channel table
   above. Keep all eight signal rows separate. Check ground rail continuity
   with power off, including across any breadboard rail splits.

**Alternative with loose resistors for Pill 1.** Use an empty section where A–E of each
numbered row form one connected strip. Verify the strip and rail layout first.
Use one side of the center gap. The table shows the two endpoints of each part.

| Part | First end | Second end |
|---|---|---|
| OUT jumper | Pill 1 OUT | A6 |
| 33 kΩ resistor | B6 | B10 |
| 10 kΩ resistor | C10 | C14 |
| 100 nF capacitor (104) | D10 | D14 |
| Ground jumper | A14 | ESP32 GND rail |
| Signal jumper, after checking the voltage at row 10 | E10 | GPIO 1 |

Row 6 carries the full Pill output. Row 10 is the divided signal. Row 14 is
ground. When adding more Pills use a new set of rows for each divider.

</details>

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
