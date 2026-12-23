/* Publication filter */
(() => {
  const buttons = document.querySelectorAll("[data-filter]");
  buttons.forEach(b => b.addEventListener("click", () => {
    buttons.forEach(x => x.setAttribute("aria-pressed", x === b));
    document.querySelectorAll(".year").forEach(year => {
      let any = false;
      year.querySelectorAll("li").forEach(li => {
        li.hidden = b.dataset.filter !== "all" && li.dataset.topic !== b.dataset.filter;
        any = any || !li.hidden;
      });
      year.hidden = !any;
    });
  }));
})();

/* Pitch demo: a source-filter synthesiser with a draggable pitch contour */
(() => {
  const scope = document.getElementById("scope");
  if (!scope) return;
  const canvas = document.getElementById("spec"), g = canvas.getContext("2d");
  const play = document.getElementById("play");
  const LO = 80, HI = 280, TOP = 3600, DUR = 1.8;
  const pitch = [135, 205, 160, 185, 230, 105];
  const xs = pitch.map((_, i) => 0.04 + 0.92 * i / (pitch.length - 1));
  // Formant frequencies for aa, ee, oo, held and then glided between
  const F = [[0, 730, 1090, 2440], [.27, 730, 1090, 2440], [.39, 270, 2290, 3010],
             [.61, 270, 2290, 3010], [.73, 300, 870, 2240], [1, 300, 870, 2240]];
  const BW = [90, 130, 190], AMP = [1, .6, .35];
  let playhead = -1, ctx = null, osc = null;

  const y = hz => 1 - (.1 + .8 * (hz - LO) / (HI - LO));
  function f0(t) {
    if (t <= xs[0]) return pitch[0];
    for (let i = 1; i < xs.length; i++) if (t <= xs[i]) {
      const u = (t - xs[i - 1]) / (xs[i] - xs[i - 1]);
      return pitch[i - 1] + (pitch[i] - pitch[i - 1]) * (1 - Math.cos(Math.PI * u)) / 2;
    }
    return pitch[pitch.length - 1];
  }
  function formants(t) {
    let i = 1;
    while (i < F.length - 1 && t > F[i][0]) i++;
    const a = F[i - 1], b = F[i], u = Math.min(1, (t - a[0]) / (b[0] - a[0]));
    return [1, 2, 3].map(k => a[k] + (b[k] - a[k]) * u);
  }

  function draw() {
    const w = scope.clientWidth, h = scope.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = "#283593";
    for (let x = 0; x < w; x += 2) {
      const t = x / w, p = f0(t), fm = formants(t);
      for (let hz = p; hz < TOP; hz += p) {
        let e = .05;
        for (let k = 0; k < 3; k++) e += AMP[k] / (1 + ((hz - fm[k]) / (BW[k] * 1.7)) ** 2);
        g.globalAlpha = Math.min(.8, e * .75);
        g.fillRect(x, h - hz / TOP * h - 1.75, 2, 3.5);
      }
    }
    g.globalAlpha = 1;
    for (const [color, width] of [["#fff", 7], ["#c43d3d", 3]]) {
      g.beginPath();
      for (let x = 0; x <= w; x += 3) g.lineTo(x, y(f0(x / w)) * h);
      g.strokeStyle = color; g.lineWidth = width; g.stroke();
    }
    if (playhead >= 0) { g.fillStyle = "#171b3d"; g.fillRect(playhead * w, 0, 2, h); }
  }

  const knobs = pitch.map((_, i) => {
    const k = document.createElement("button");
    k.type = "button"; k.className = "knob";
    k.setAttribute("role", "slider");
    k.setAttribute("aria-orientation", "vertical");
    k.setAttribute("aria-label", `Pitch point ${i + 1} of ${pitch.length}`);
    k.setAttribute("aria-valuemin", LO); k.setAttribute("aria-valuemax", HI);
    k.style.left = xs[i] * 100 + "%";
    k.addEventListener("pointerdown", e => k.setPointerCapture(e.pointerId));
    k.addEventListener("pointermove", e => {
      if (!k.hasPointerCapture(e.pointerId)) return;
      const r = scope.getBoundingClientRect();
      set(i, LO + (HI - LO) * ((1 - (e.clientY - r.top) / r.height) - .1) / .8);
    });
    k.addEventListener("keydown", e => {
      const step = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5 }[e.key];
      if (step) { e.preventDefault(); set(i, pitch[i] + step); }
    });
    scope.append(k);
    return k;
  });
  function place(i) {
    knobs[i].style.top = y(pitch[i]) * 100 + "%";
    knobs[i].setAttribute("aria-valuenow", Math.round(pitch[i]));
    knobs[i].setAttribute("aria-valuetext", Math.round(pitch[i]) + " hertz");
  }
  function set(i, hz) { pitch[i] = Math.max(LO, Math.min(HI, hz)); place(i); draw(); }

  play.addEventListener("click", async () => {
    if (osc) { osc.stop(); return; }
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    await ctx.resume();
    if (osc) return;
    const t0 = ctx.currentTime + .05, N = 200;
    const o = osc = ctx.createOscillator(), out = ctx.createGain();
    o.type = "sawtooth";
    o.frequency.setValueCurveAtTime(Float32Array.from({ length: N }, (_, i) => f0(i / (N - 1))), t0, DUR);
    out.gain.setValueAtTime(0, ctx.currentTime);
    out.gain.setValueAtTime(0, t0);
    out.gain.linearRampToValueAtTime(.5, t0 + .06);
    out.gain.setValueAtTime(.5, t0 + DUR - .2);
    out.gain.linearRampToValueAtTime(0, t0 + DUR);
    for (let k = 0; k < 3; k++) {
      const f = ctx.createBiquadFilter(), a = ctx.createGain();
      f.type = "bandpass"; a.gain.value = AMP[k];
      const curve = Array.from({ length: N }, (_, i) => formants(i / (N - 1))[k]);
      f.frequency.setValueCurveAtTime(Float32Array.from(curve), t0, DUR);
      f.Q.setValueCurveAtTime(Float32Array.from(curve, v => v / BW[k]), t0, DUR);
      o.connect(f).connect(a).connect(out);
    }
    out.connect(ctx.destination);
    o.onended = () => { osc = null; playhead = -1; play.textContent = "Play"; out.disconnect(); draw(); };
    o.start(t0); o.stop(t0 + DUR);
    play.textContent = "Stop";
    (function tick() {
      if (osc !== o) return;
      playhead = Math.max(0, Math.min(1, (ctx.currentTime - t0) / DUR));
      draw(); requestAnimationFrame(tick);
    })();
  });

  pitch.forEach((_, i) => place(i));
  new ResizeObserver(draw).observe(scope);
  draw();
})();
