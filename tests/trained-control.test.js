import test from 'node:test';
import assert from 'node:assert/strict';
import {LiveControl, Calibration, Features} from '../www/trained-control.js';
import {CytonSimulator} from '../www/simulator.js';
import {syntheticEmg, syntheticFlexion} from '../www/acquire/core.js';

const model = {profile: {sos: [[1,0,0,1,0,0]], warmup_seconds: 0, sample_rate_hz: 250}};

test('ZIP controller ignores disabled joints, clamps sums and stops on stale samples', () => {
  const control = new LiveControl(model);
  control.last = 1000;
  control.command = [0.7, 0.6, -0.4, 0.5];
  assert.deepEqual(control.inputs(1100, [0,0,1,-1]), [1,-0.4,0,0]);
  assert.deepEqual(control.inputs(1100, [undefined,NaN,10,-1]), [0,0,0,0]);
  assert.deepEqual(control.inputs(1251, [0,0,1,2]), [0,0,0,0]);
  control.reset();
  assert.deepEqual(control.inputs(1100, [0,0,1,2]), [0,0,0,0]);
});


test('research recordings and simulated Cyton packets agree on all four finger groups', (t) => {
  // Deterministic noise and a DC blocker keep this check independent of camera files.
  let seed = 42;
  t.mock.method(Math, 'random', () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  });
  const profile = {sos: [[1,-1,0,1,-0.85,0]], warmup_seconds: 1, sample_rate_hz: 250};
  const features = new Features(profile);
  const fit = new Calibration();
  for (let i = 0; i < 30 * 250; i++) {
    const seconds = i / 250;
    const flexion = syntheticFlexion(seconds);
    const {x} = features.push({index:i, t_ms:i*4, uv:syntheticEmg(seconds, flexion)});
    if (x) fit.add(x, flexion);
  }
  const learned = {...fit.finish(), profile};
  assert.ok(learned.patterns.every(Boolean));
  for (let finger = 0; finger < 4; finger++) {
    const sim = new CytonSimulator({differential:true});
    const decoder = new LiveControl(learned);
    const totals = [0,0,0,0];
    for (let ms = 0; ms <= 4000; ms += 20) {
      sim.setFingerLevel(finger, ms >= 1500 ? 1 : 0);
      decoder.feed(sim.pump(ms,true),ms);
      if (ms >= 2400) decoder.command.forEach((v,i) => totals[i] += v);
    }
    assert.equal(totals.indexOf(Math.max(...totals)), finger);
    assert.ok(totals[finger] > 40);
  }
});
