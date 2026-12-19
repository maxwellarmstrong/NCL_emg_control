import { BioAmpParser, BioAmpSignal, BOARDS, RATE, STALE_MS } from './bioamp.js';

export function bioAmpPanel(names, keyHeld) {
  const el = id => document.getElementById('exg-' + id);
  const connect = el('connect'), drive = el('drive'), rest = el('rest');
  const selector = el('board'), count = el('count'), demo = el('demo');
  let board, signal, reader, latest, history, timestamp, rows, demoTimer;

  function record(i) {
    drive.checked = false;
    signal.start(i, performance.now());
  }

  function clear() {
    drive.checked = false;
    drive.disabled = rest.disabled = true;
    signal = new BioAmpSignal(Number(el('mains').value), board);
    history = [];
    latest = 0;
    timestamp = performance.now();
    el('rate').textContent = '0';
    el('channels').replaceChildren();
    rows = Array.from({ length: Number(count.value) }, (_, i) => {
      const row = document.createElement('div');
      const label = board.pins[i] + ' · ' + names[Math.floor(i / 2)] + (i % 2 ? ' −' : ' +');
      row.textContent = label;
      const canvas = document.createElement('canvas');
      canvas.width = 270;
      canvas.height = 96;
      canvas.title = 'Last second of raw samples, 0–' + board.max + ' ADC counts';
      const value = document.createElement('span');
      value.className = 'mono';
      value.textContent = '—';
      const button = document.createElement('button');
      button.className = 'small';
      button.textContent = 'Flex';
      button.disabled = true;
      button.setAttribute('aria-label', 'Flex ' + label);
      button.onclick = () => record(i);
      row.append(canvas, value, button);
      el('channels').append(row);
      return { value, button, ctx: canvas.getContext('2d') };
    });
  }

  function selectBoard() {
    board = BOARDS[selector.value];
    const mega = board === BOARDS.mega;
    el('mega').hidden = !mega;
    el('esp32').hidden = mega;
    el('wiring-title').textContent = mega ? 'Wiring · Mega A0–A7' : 'Wiring · ESP32-S3 dividers';
    count.options[0].textContent = board.pins[0] + ' · test one Pill';
    count.options[1].textContent = board.pins.slice(0, 2).join('–') + ' · one pair';
    el('status').textContent = 'Disconnected';
    clear();
  }

  selectBoard();
  selector.onchange = selectBoard;
  count.onchange = el('mains').onchange = clear;
  rest.onclick = () => record(-1);

  function receive(seq, raw, now) {
    signal.push(seq, raw.slice(0, rows.length), now);
    if (!signal.ready(now)) drive.checked = false;
    history.push(raw);
    if (history.length > RATE) history.shift();
  }

  // Practice on the same filters and calibration without a USB device.
  // During calibration the selected Flex button generates the contraction.
  demo.onclick = () => {
    if (demoTimer) {
      clearInterval(demoTimer);
      demoTimer = null;
      el('status').textContent = 'Disconnected';
    } else {
      const start = performance.now();
      let seq = 0;
      demoTimer = setInterval(() => {
        const now = performance.now();
        const end = Math.floor((now - start) * RATE / 1000);
        seq = Math.max(seq, end - RATE / 5); // drop backlog after tab suspension
        while (seq < end) {
          const raw = board.pins.map((_, i) => {
            const flex = signal.recording ? signal.channel === i : keyHeld(i);
            const wave = Math.sin(2 * Math.PI * (83 + i) * seq / RATE);
            return Math.round(board.max * (0.5 + wave * (flex ? 0.18 : 0.004)));
          });
          receive(seq++ & 65535, raw, now);
        }
      }, 20);
    }
    connect.disabled = selector.disabled = !!demoTimer;
    demo.textContent = demoTimer ? 'Stop demo' : 'Try demo';
    demo.setAttribute('aria-pressed', String(!!demoTimer));
    clear();
  };

  connect.onclick = async () => {
    if (reader) {
      connect.disabled = true;
      drive.checked = false;
      await reader.cancel().catch(() => {});
      return;
    }
    if (!navigator.serial) {
      el('status').textContent = 'Open localhost in Chrome or Edge for USB serial.';
      return;
    }
    connect.disabled = selector.disabled = demo.disabled = true;
    let port, message = 'Disconnected';
    try {
      port = await navigator.serial.requestPort();
      await port.open({ baudRate: board.baudRate, bufferSize: 16384 });
      reader = port.readable.getReader();
      connect.textContent = 'Disconnect';
      connect.disabled = false;
      clear();
      const parser = new BioAmpParser(board);
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const now = performance.now();
        parser.push(value, (seq, raw) => receive(seq, raw, now));
      }
    } catch (err) {
      if (err.name !== 'NotFoundError') message = err.message + ' Close Serial Monitor and retry.';
    } finally {
      reader?.releaseLock();
      reader = null;
      clear();
      await port?.close().catch(() => {});
      connect.textContent = 'Connect USB';
      connect.disabled = selector.disabled = demo.disabled = false;
      el('status').textContent = message;
    }
  };

  function draw(now) {
    const ready = signal.ready(now);
    const recording = signal.recording;
    rest.disabled = !ready || !!recording;
    drive.disabled = !ready || !signal.calibrated;
    if (drive.disabled) drive.checked = false;
    let guide = 'Relax and click Record rest. Stay still for two seconds.';
    if (signal.rest) guide = demoTimer
      ? 'Click Flex on each row to simulate a two-second contraction.'
      : 'Flex each muscle separately. Click its Flex button and hold for two seconds.';
    if (signal.calibrated) guide = demoTimer
      ? 'Enable movement. Hold Q/A, W/S, E/D or R/F for the active joints. Release to stop.'
      : 'Calibrated. Enable movement, then flex to move and relax to stop.';
    if (recording && ready) {
      const pin = board.pins[signal.channel];
      guide = pin ? (demoTimer ? 'Simulating ' : 'Hold the flex on ') + pin : 'Stay relaxed';
      guide += ' · ' + (2 - recording.length / RATE).toFixed(1) + ' s';
    }
    el('guide').textContent = signal.feedback || guide;
    if (!reader && !demoTimer) return;
    if (now - timestamp >= 1000) {
      el('rate').textContent = Math.round((signal.samples - latest) * 1000 / (now - timestamp));
      latest = signal.samples;
      timestamp = now;
    }
    el('status').textContent = !signal.samples ? 'Waiting for data. Check board selection and BioAmpArm firmware.'
      : now - signal.last >= STALE_MS ? 'Stream stopped · check USB'
      : !ready ? signal.reason : (demoTimer ? 'Demo' : 'Live') + ' · raw ADC counts (0–' + board.max + ')';
    rows.forEach(({ button, value, ctx }, i) => {
      button.disabled = !ready || !!recording || !signal.rest;
      button.textContent = signal.flex[i] ? 'Redo' : 'Flex';
      button.classList.toggle('done', !!signal.flex[i]);
      value.textContent = signal.raw[i] ?? '—';
      const { width, height } = ctx.canvas;
      ctx.clearRect(0, 0, width, height);
      ctx.beginPath();
      ctx.lineWidth = 3;
      ctx.strokeStyle = i % 2 ? '#f2851f' : '#33d9ff';
      history.forEach((row, j) => ctx.lineTo(j * width / RATE, height * (1 - row[i] / board.max)));
      ctx.stroke();
    });
  }

  return {
    draw,
    get demo() { return !!demoTimer; },
    get busy() { return !!reader || connect.disabled; },
    input(now, i) { return drive.checked ? signal.command(now, i) * 0.5 : 0; },
  };
}
