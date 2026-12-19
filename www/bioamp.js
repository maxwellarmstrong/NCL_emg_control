// Eight BioAmp EXG Pills via firmware/BioAmpArm. Units are ADC counts.
import { SOSFilter } from './cyton-signal.js';

// Keep tags and UART settings in sync with BioAmpArm.ino. A low-amplitude
// ESP32 signal can fit in 10 bits, so guessing the board from levels is unsafe.
export const BOARDS = {
  mega: {
    tag: 0x4d, baudRate: 115200, max: 1023,
    pins: ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'],
  },
  esp32: {
    tag: 0x58, baudRate: 230400, max: 4095,
    pins: [1, 2, 4, 5, 6, 7, 8, 9].map(n => 'IO' + n),
  },
};
export const RATE = 500;
export const STALE_MS = 250;

export class BioAmpParser {
  tail = [];

  constructor(board = BOARDS.mega) {
    this.board = board;
  }

  push(bytes, receive) {
    // A frame takes 21 bytes. Advance one byte on errors so a truncated
    // packet cannot permanently shift the channel mapping.
    for (const byte of bytes) {
      this.tail.push(byte);
      if (this.tail.length < 21) continue;
      const p = this.tail;
      if (p[0] === 0xe7 && p[1] === this.board.tag && p.reduce((a, b) => a ^ b) === 0) {
        const raw = Array.from({ length: 8 }, (_, i) => p[4 + 2*i] + 256 * p[5 + 2*i]);
        if (raw.every(x => x <= this.board.max)) {
          receive(p[2] + 256 * p[3], raw);
          this.tail = [];
          continue;
        }
      }
      this.tail.shift();
    }
  }
}

// RBJ high-pass at 20 Hz and a notch at local mains frequency.
function section(hz, q, notch) {
  const w = 2 * Math.PI * hz / RATE;
  const c = Math.cos(w), a = Math.sin(w) / (2 * q), h = (1 + c) / 2;
  const b = notch ? [1, -2 * c, 1] : [h, -2 * h, h];
  return [...b, 1 + a, -2 * c, 1 - a];
}

export class BioAmpSignal {
  constructor(mains = 60, board = BOARDS.mega) {
    this.board = board;
    this.margin = Math.round(board.max * 0.002);
    this.filter = new SOSFilter([section(20, Math.SQRT1_2, false), section(mains, 5, true)], 8);
    this.last = -Infinity;
    this.samples = 0;
    this.raw = [];
    this.flex = [];
    this.reset('Waiting for BioAmpArm data');
  }

  reset(reason) {
    this.filter.reset();
    this.envelope = Array(8).fill(0);
    this.clean = 0;
    this.recording = null;
    this.reason = reason;
  }

  ready(now) {
    return now - this.last < STALE_MS && this.clean >= RATE / 2;
  }

  push(seq, raw, now) {
    if (raw.length !== this.raw.length) {
      this.rest = null;
      this.flex = [];
      this.reset('Settling');
    } else if (seq !== ((this.seq + 1) & 65535) || now - this.last >= STALE_MS) {
      this.reset('Stream interrupted');
    }
    this.seq = seq;
    this.raw = raw;
    this.last = now;
    this.samples++;
    const bad = raw.findIndex(x => x <= this.margin || x >= this.board.max - this.margin);
    if (bad >= 0) {
      this.reset(this.board.pins[bad] + ' at ADC limit · check wiring and electrodes');
      return;
    }
    const filtered = this.filter.process(raw);
    this.envelope = filtered.map((v, i) => this.envelope[i] + 0.025 * (Math.abs(v) - this.envelope[i]));
    this.clean++;
    if (this.recording) {
      this.recording.push(this.envelope);
      if (this.recording.length === RATE * 2) this.finish();
    }
  }

  // -1 records all baselines, then record one contraction per connected Pill.
  start(channel, now) {
    if (!this.ready(now) || this.recording || (channel >= 0 && !this.rest)) return;
    this.channel = channel;
    this.recording = [];
    this.feedback = '';
    if (channel < 0) {
      this.rest = null;
      this.flex = [];
    } else {
      this.flex[channel] = null;
    }
  }

  finish() {
    const levels = this.raw.map((_, i) => {
      const sorted = this.recording.map(v => v[i]).sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length * (this.channel < 0 ? 0.95 : 0.75))];
    });
    this.recording = null;
    const i = this.channel;
    if (i < 0) {
      this.rest = levels;
    } else if (levels[i] < Math.max(2 * this.rest[i], this.rest[i] + 1)) {
      this.feedback = 'Weak signal. Check placement and retry ' + this.board.pins[i] + '.';
    } else {
      this.flex[i] = levels[i];
    }
  }

  get calibrated() {
    return this.rest && this.raw.every((_, i) => this.flex[i] > this.rest[i]);
  }

  command(now, pair = 0) {
    if (!this.ready(now) || !this.calibrated || this.recording) return 0;
    const power = i => {
      if (i >= this.raw.length) return 0;
      const p = (this.envelope[i] - this.rest[i]) / (this.flex[i] - this.rest[i]);
      return Math.min(1, Math.max(0, (p - 0.15) / 0.85));
    };
    return power(2 * pair) - power(2 * pair + 1);
  }
}
