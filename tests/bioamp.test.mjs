import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARDS, BioAmpParser, BioAmpSignal, RATE } from '../www/bioamp.js';

test('parse fragmented and batched records, ignoring other sketches and invalid ADC values', () => {
  const parser = new BioAmpParser(BOARDS.esp32);
  const got = [];
  function frame(seq, first) {
    const bytes = [0xe7, 0x58, seq & 255, seq >> 8, first & 255, first >> 8];
    for (let i = 1; i < 8; i++) bytes.push(i, 2);
    return [...bytes, bytes.reduce((x, y) => x ^ y)];
  }
  const first = frame(65535, 512);
  const corrupt = frame(2, 222);
  corrupt[4] ^= 1;
  for (const chunk of [[8, 9, ...first.slice(0, 7)], first.slice(7, 9),
    [...first.slice(9), ...corrupt, ...frame(1, 4096), ...first.slice(0, 20), ...frame(0, 4020)]]) {
    parser.push(new Uint8Array(chunk), (...args) => got.push(args));
  }
  const rest = [513, 514, 515, 516, 517, 518, 519];
  assert.deepEqual(got, [[65535, [512, ...rest]], [0, [4020, ...rest]]]);
  assert.equal(parser.tail.length, 0);
});

test('Mega frames use a separate tag and ten-bit counts', () => {
  const parser = new BioAmpParser();
  const got = [];
  const receive = (...args) => got.push(args);
  // First scan captured from the compiled sketch in AVR emulation.
  const scan = Uint8Array.of(231, 77, 0, 0, 0, 0, 1, 0, 123, 0, 255, 0, 0, 1, 0, 2, 0, 3, 255, 3, 211);
  new BioAmpParser(BOARDS.esp32).push(scan, receive);
  const esp = scan.slice();
  esp[1] = 0x58;
  esp[20] ^= scan[1] ^ esp[1];
  parser.push(esp, receive);
  const invalid = scan.slice();
  invalid[5] = 4;
  invalid[20] ^= 4;
  parser.push(invalid, receive);
  assert.deepEqual(got, []);
  parser.push(scan, receive);
  assert.deepEqual(got, [[0, [0, 1, 123, 255, 256, 512, 768, 1023]]]);
});

function fixture(n, board = BOARDS.mega) {
  const signal = new BioAmpSignal(60, board);
  let t = 0;
  const now = () => t * 1000 / RATE;
  function feed(count, active = -1) {
    for (let i = 0; i < count; i++, t++) {
      const wave = Math.sin(2 * Math.PI * 85 * t / RATE);
      signal.push((65500 + t) & 65535,
        Array.from({ length: n }, (_, j) => 512 + Math.round(wave * (j === active ? 80 : 3))), now());
    }
  }
  feed(RATE);
  assert.ok(signal.ready(now()));
  signal.start(-1, now());
  feed(RATE * 2);
  return { signal, feed, now };
}

test('one Pill needs distinct rest and flex, stops at rest, on a stall or clipping', () => {
  const { signal, feed, now } = fixture(1);
  signal.start(0, now());
  feed(RATE * 2);
  assert.ok(!signal.calibrated);
  signal.start(0, now());
  feed(RATE * 2, 0);
  assert.ok(signal.command(now()) > 0.9);
  assert.equal(signal.command(now() + 250), 0);
  feed(RATE);
  assert.equal(signal.command(now()), 0);
  feed(RATE, 0);
  signal.push(signal.seq + 1, [1023], now());
  assert.equal(signal.command(now()), 0);
  assert.match(signal.reason, /ADC limit/i);
});

test('two Pills command opposite directions and require a continuous stream', () => {
  const { signal, feed, now } = fixture(2);
  signal.start(0, now());
  feed(RATE * 2, 0);
  assert.equal(signal.command(now()), 0);
  signal.start(1, now());
  feed(RATE * 2, 1);
  assert.ok(signal.command(now()) < -0.9);
  feed(RATE, 0);
  assert.ok(signal.command(now()) > 0.9);
  signal.push(signal.seq + 2, [510, 512], now());
  assert.equal(signal.command(now()), 0);
  assert.equal(signal.ready(now()), false);
});

for (const [name, board] of Object.entries(BOARDS)) {
  test(`${name} drives four joint pairs independently and stops at the ADC limit`, () => {
    checkEightChannels(board);
  });
}

function checkEightChannels(board) {
  const { signal, feed, now } = fixture(8, board);
  for (let i = 0; i < 8; i++) {
    signal.start(i, now());
    feed(RATE * 2, i);
  }
  assert.ok(signal.calibrated);
  for (let i = 0; i < 8; i++) {
    feed(RATE, i);
    for (let j = 0; j < 4; j++) {
      const v = signal.command(now(), j);
      if (j !== Math.floor(i / 2)) assert.equal(v, 0);
      else assert.ok(i % 2 ? v < -0.9 : v > 0.9);
    }
  }
  signal.push(signal.seq + 1, [...Array(7).fill(512), board.max], now());
  assert.equal(signal.command(now(), 3), 0);
  assert.match(signal.reason, /ADC limit/i);
}
