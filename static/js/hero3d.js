/* EcoLoopChain hero: the material loop as a real 3D scene.
   Canvas-2D perspective projection, no libraries, no build step, no assets.
   ~4 kB gzipped, works offline, pauses when hidden or scrolled away. */
(() => {
  const cv = document.getElementById("loop3d");
  if (!cv) return;
  const ctx = cv.getContext("2d", { alpha: true });
  if (!ctx) { cv.style.display = "none"; return; }

  const TAU = Math.PI * 2;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hero = cv.parentElement;

  const STATIONS = [
    { t: 0.00, label: "FACTORY", sub: "waste out" },
    { t: 0.34, label: "PROCESSOR", sub: "sort · wash · pelletise" },
    { t: 0.67, label: "MANUFACTURER", sub: "raw material in" },
  ];

  let W = 0, H = 0, DPR = 1, scale = 1, cx = 0, cy = 0;
  let time = 0, yaw = 0.13, pitch = 0.10, yawT = 0.13, pitchT = 0.10;
  let running = false, raf = 0, last = 0;

  // ---------------------------------------------------------------- sprites
  function glow(r, g, b, size = 32) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const x = c.getContext("2d");
    const gr = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gr.addColorStop(0, `rgba(255,255,255,0.95)`);
    gr.addColorStop(0.28, `rgba(${r},${g},${b},0.85)`);
    gr.addColorStop(0.62, `rgba(${r},${g},${b},0.20)`);
    gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = gr;
    x.fillRect(0, 0, size, size);
    return c;
  }
  const S_GREEN = glow(90, 235, 150);
  const S_MINT = glow(170, 255, 214);
  const S_AMBER = glow(255, 196, 92);

  // ---------------------------------------------------------------- geometry
  // A closed ring lying mostly in the XZ plane, squashed on Y so it reads as a
  // loop seen at an angle. Radius breathes very slightly so it never looks flat.
  function pt(t, out = {}) {
    const a = t * TAU;
    const wob = 1 + 0.05 * Math.sin(a * 3 + time * 0.6);
    out.x = Math.cos(a) * 1.0 * wob;
    out.y = (Math.sin(a) * 0.66 + 0.03 * Math.sin(a * 2 - time * 0.5)) * wob;
    out.z = Math.sin(a) * 0.52 * wob;
    return out;
  }

  const cam = { x: 0, y: 0, s: 1, z: 0 };
  function project(p) {
    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    let x = p.x * cyw + p.z * syw;
    let z = -p.x * syw + p.z * cyw;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const y = p.y * cp - z * sp;
    z = p.y * sp + z * cp;
    const f = 3.2;
    const s = f / (f + z + 2.3);           // always positive: nothing behind camera
    cam.x = cx + x * s * scale;
    cam.y = cy - y * s * scale;
    cam.s = s;
    cam.z = z;
    return cam;
  }

  // ---------------------------------------------------------------- particles
  let parts = [];
  function buildParticles(n) {
    parts = [];
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < n; i++) {
      parts.push({
        u: rnd(),
        speed: 0.020 + rnd() * 0.030,
        jr: (rnd() - 0.5) * 0.075,          // radial jitter
        jy: (rnd() - 0.5) * 0.10,           // vertical jitter
        size: 0.55 + rnd() * 0.75,
        mint: rnd() > 0.72,
      });
    }
  }

  const P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0 };

  function drawRing() {
    const SEG = 150;
    ctx.lineWidth = 1;
    for (let pass = 0; pass < 2; pass++) {           // far half first, near half on top
      for (let i = 0; i < SEG; i++) {
        if ((i / SEG) >= 0.5 !== (pass === 0)) continue;
        const a = project(pt(i / SEG, P));
        const ax = a.x, ay = a.y, az = a.z;
        const b = project(pt((i + 1) / SEG, Q));
        const depth = (az + 0.9) / 1.8;               // 0 far … 1 near
        ctx.strokeStyle = `rgba(126,226,171,${0.05 + depth * 0.16})`;
        ctx.lineWidth = 0.6 + depth * 1.5;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
  }

  function drawStations() {
    const up = { x: 0, y: 1, z: 0 };
    const labels = W >= 760;
    for (const st of STATIONS) {
      const c = pt(st.t, P);
      // tangent -> radial direction in the ring's plane
      const n1 = pt(st.t + 0.004, Q);
      let tx = n1.x - c.x, ty = n1.y - c.y, tz = n1.z - c.z;
      const tl = Math.hypot(tx, ty, tz) || 1;
      tx /= tl; ty /= tl; tz /= tl;
      let rx = ty * up.z - tz * up.y, ry = tz * up.x - tx * up.z, rz = tx * up.y - ty * up.x;
      const rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl; ry /= rl; rz /= rl;

      const pulse = 0.5 + 0.5 * Math.sin(time * 1.7 + st.t * 9);
      const R = 0.13 + pulse * 0.012;

      ctx.beginPath();
      const N = 34;
      let first = true, mid = null;
      for (let k = 0; k <= N; k++) {
        const a = (k / N) * TAU;
        const px = c.x + rx * Math.cos(a) * R;
        const py = c.y + ry * Math.cos(a) * R + Math.sin(a) * R;
        const pz = c.z + rz * Math.cos(a) * R;
        const s = project({ x: px, y: py, z: pz });
        if (first) { ctx.moveTo(s.x, s.y); first = false; } else ctx.lineTo(s.x, s.y);
        if (k === N / 2) mid = { x: s.x, y: s.y, z: s.z };
      }
      const ctr = project(c);
      const near = (ctr.z + 0.9) / 1.8;
      ctx.strokeStyle = `rgba(180,255,214,${0.18 + near * 0.45})`;
      ctx.lineWidth = 1 + near * 1.6;
      ctx.stroke();

      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.5 + pulse * 0.3;
      ctx.drawImage(S_MINT, ctr.x - 16, ctr.y - 16, 32, 32);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";

      if (!labels) continue;
      // label above the portal, with a short leader
      const lx = Math.max(70, Math.min(W - 70, ctr.x)), ly = Math.max(26, ctr.y - 26 - near * 12);
      ctx.strokeStyle = `rgba(190,255,220,${0.15 + near * 0.25})`;
      ctx.beginPath();
      ctx.moveTo(ctr.x, ctr.y - 12);
      ctx.lineTo(lx, ly + 6);
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.font = `700 ${11 + near * 1.5}px Inter, system-ui, sans-serif`;
      ctx.fillStyle = `rgba(232,255,240,${0.55 + near * 0.4})`;
      ctx.fillText(st.label, lx, ly);
      ctx.font = `500 9.5px Inter, system-ui, sans-serif`;
      ctx.fillStyle = `rgba(190,230,206,${0.35 + near * 0.35})`;
      ctx.fillText(st.sub, lx, ly + 12);
    }
  }

  function drawParticles() {
    ctx.globalCompositeOperation = "lighter";
    for (const p of parts) {
      const u = (p.u + time * p.speed) % 1;
      const b = pt(u, P);
      const j = 1 + p.jr;
      const s = project({ x: b.x * j, y: b.y + p.jy, z: b.z * j });
      const depth = Math.max(0, Math.min(1, (s.z + 0.9) / 1.8));
      const size = (3.4 + p.size * 5.5) * s.s;
      ctx.globalAlpha = 0.10 + depth * 0.55;
      const img = p.mint ? S_MINT : S_GREEN;
      ctx.drawImage(img, s.x - size / 2, s.y - size / 2, size, size);
    }

    // one bright "shipment" running the loop, with a short trail
    const head = (time * 0.055) % 1;
    for (let k = 0; k < 14; k++) {
      const u = (head - k * 0.0045 + 1) % 1;
      const b = pt(u, P);
      const s = project(b);
      const depth = Math.max(0, Math.min(1, (s.z + 0.9) / 1.8));
      const size = (k === 0 ? 26 : 16 - k) * s.s;
      ctx.globalAlpha = (k === 0 ? 0.95 : 0.32 * (1 - k / 14)) * (0.35 + depth * 0.65);
      ctx.drawImage(k === 0 ? S_AMBER : S_MINT, s.x - size / 2, s.y - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  // ---------------------------------------------------------------- frame
  function frame(now) {
    if (!running) return;
    const dt = Math.min((now - last) / 1000 || 0.016, 0.05);
    last = now;
    time += dt;
    yaw += (yawT - yaw) * 0.05;
    pitch += (pitchT - pitch) * 0.05;

    ctx.clearRect(0, 0, W, H);
    drawRing();
    drawParticles();
    drawStations();
    raf = requestAnimationFrame(frame);
  }

  function renderOnce() {
    yaw = yawT; pitch = pitchT;
    ctx.clearRect(0, 0, W, H);
    drawRing();
    drawParticles();
    drawStations();
  }

  function resize() {
    const r = hero.getBoundingClientRect();
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, Math.round(r.width));
    H = Math.max(1, Math.round(r.height));
    cv.width = Math.round(W * DPR);
    cv.height = Math.round(H * DPR);
    cv.style.width = W + "px";
    cv.style.height = H + "px";
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    cx = W * 0.715;
    cy = H * 0.50;
    scale = Math.min(W * 0.295, H * 0.86);
    if (W < 760) { cx = W * 0.56; cy = H * 0.74; scale = Math.min(W * 0.95, H * 0.54); }
    buildParticles(W < 760 ? 420 : 820);
    if (!running) renderOnce();
  }

  function start() {
    if (running || reduce) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  // pointer parallax (desktop only, and only while the hero is on screen)
  hero.addEventListener("pointermove", (e) => {
    if (reduce || matchMedia("(pointer:coarse)").matches) return;
    const r = hero.getBoundingClientRect();
    yawT = 0.13 + ((e.clientX - r.left) / r.width - 0.5) * 0.50;
    pitchT = 0.10 + ((e.clientY - r.top) / r.height - 0.5) * 0.30;
  });
  hero.addEventListener("pointerleave", () => { yawT = 0.13; pitchT = 0.10; });

  new ResizeObserver(resize).observe(hero);
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : start()));

  // only animate while the hero is visible; draw one frame either way
  new IntersectionObserver((es) => {
    for (const e of es) (e.isIntersecting ? start() : stop());
  }, { threshold: 0.02 }).observe(hero);

  // first paint of the page matters more than the animation: wait for idle
  const boot = () => { resize(); if (reduce) renderOnce(); };
  if (window.requestIdleCallback) requestIdleCallback(boot, { timeout: 900 });
  else setTimeout(boot, 60);
  addEventListener("load", boot);
})();
