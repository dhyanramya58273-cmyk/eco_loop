/* EcoLoopChain — "One material, six lives".
   The landing animation: a single PET bottle is taken apart and rebuilt, on a
   dark studio stage. Scroll drives the transformation; the network beat in the
   middle is the plan being solved. No vehicles, no island — the material is the
   protagonist.

   Contract kept from the previous scene so the page shell still works:
   #jr-canvas, #jr-hud fields, .jr-card, #jr-act, .jr-tag, #jr-hero. */
import * as THREE from "/static/vendor/three.module.js";

const host = document.getElementById("jr-canvas");
const section = document.getElementById("jr");
if (host && section) start();

function start() {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const narrow = () => innerWidth < 860;

  // ---------------------------------------------------------------- renderer
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, narrow() ? 1.6 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  // A tiny studio rendered into a PMREM: gives the plastic real reflections.
  {
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x0b1512);
    const panel = (w, h, x, y, z, col, i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
      m.material.color.multiplyScalar(i);
      m.position.set(x, y, z); m.lookAt(0, 1.4, 0); env.add(m);
    };
    panel(7, 5, -6, 6, 3, 0xffffff, 3.2);      // key softbox
    panel(5, 3, 6, 4, -4, 0xbfe9ff, 1.6);      // cool fill
    panel(4, 2.5, 0, 7, -6, 0x8ef0b6, 1.4);    // green rim
    panel(12, 1.5, 0, -1, 0, 0x0d1a15, 1.0);   // dark floor
    const pm = new THREE.PMREMGenerator(renderer);
    pm.compileEquirectangularShader();
    scene.environment = pm.fromScene(env, 0.03).texture;
    pm.dispose();
  }
  scene.fog = new THREE.FogExp2(0x0b1210, 0.045);

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 120);
  const LOOK = new THREE.Vector3(0, 1.55, 0);

  // ---------------------------------------------------------------- light rig
  scene.add(new THREE.HemisphereLight(0xbfe9d3, 0x0a1310, 0.55));
  const key = new THREE.DirectionalLight(0xfff3e0, 2.6);
  key.position.set(5.5, 9, 6.5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0x9fd8ff, 1.1);
  fill.position.set(-7, 4, -3);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0x8ef0b6, 1.9);
  rim.position.set(-2, 5, -9);
  scene.add(rim);

  // ---------------------------------------------------------------- stage
  const C = {
    glass: 0xcfeee0, liquid: 0x35c07a, flake: 0xa8e6c2, strand: 0x4fe08d,
    pellet: 0x8ef0b6, steel: 0x2a3430, floor: 0x0e1613, edge: 0x35c07a,
  };

  // floor: a dark disc with a soft pool of light
  {
    const tex = (() => {
      const c = document.createElement("canvas");
      c.width = c.height = 256;
      const x = c.getContext("2d");
      const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
      g.addColorStop(0, "rgba(120,230,175,0.55)");
      g.addColorStop(0.45, "rgba(60,150,110,0.22)");
      g.addColorStop(1, "rgba(10,20,16,0)");
      x.fillStyle = g; x.fillRect(0, 0, 256, 256);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    const disc = new THREE.Mesh(new THREE.CircleGeometry(9, 64),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = -0.02;
    scene.add(disc);

    const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 3.66, 96),
      new THREE.MeshBasicMaterial({ color: C.edge, transparent: true, opacity: 0.22, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.005;
    scene.add(ring);
  }

  // ---------------------------------------------------------------- the bottle
  // real PET silhouette: foot, tapered body, shoulder, neck ring, thread
  const profile = [
    [0.00, 0.00], [0.34, 0.00], [0.46, 0.01], [0.52, 0.05], [0.55, 0.12],
    [0.56, 0.30], [0.57, 0.62], [0.585, 1.00], [0.59, 1.42], [0.58, 1.72],
    [0.545, 1.92], [0.47, 2.06], [0.38, 2.16], [0.30, 2.24], [0.255, 2.34],
    [0.245, 2.46], [0.275, 2.47], [0.275, 2.60], [0.235, 2.61], [0.235, 2.86],
    [0.275, 2.87], [0.275, 3.00], [0.20, 3.00], [0.00, 3.00],
  ].map(([x, y]) => new THREE.Vector2(x, y));

  const bottleMat = new THREE.MeshPhysicalMaterial({
    color: 0xe8fbf1, roughness: 0.07, metalness: 0.0,
    transmission: 1.0, thickness: 0.28, ior: 1.46,
    clearcoat: 1, clearcoatRoughness: 0.04,
    envMapIntensity: 1.5, transparent: true, opacity: 1,
    side: THREE.DoubleSide, depthWrite: false,
  });
  const bottle = new THREE.Mesh(new THREE.LatheGeometry(profile, 72), bottleMat);
  bottle.position.y = 0.05;
  scene.add(bottle);

  const bottleExtras = [];      // everything that must leave with the bottle
  // screw cap with knurling
  const capMat = new THREE.MeshStandardMaterial({ color: 0x2f7a52, roughness: 0.35, metalness: 0.1 });
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.26, 40, 1, false), capMat);
  cap.position.y = 3.12; cap.castShadow = true;
  scene.add(cap); bottleExtras.push(cap);
  for (let i = 0; i < 28; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.22, 0.02), capMat);
    const a = (i / 28) * Math.PI * 2;
    rib.position.set(Math.cos(a) * 0.288, 3.12, Math.sin(a) * 0.288);
    rib.rotation.y = -a;
    scene.add(rib); bottleExtras.push(rib);
  }

  // printed label band
  {
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 256;
    const x = c.getContext("2d");
    x.fillStyle = "#f6faf7"; x.fillRect(0, 0, 1024, 256);
    x.fillStyle = "#1f5f3a"; x.fillRect(0, 0, 1024, 26); x.fillRect(0, 230, 1024, 26);
    for (const cx of [256, 768]) {
      x.fillStyle = "#1f5f3a"; x.font = "700 50px Inter, system-ui, sans-serif";
      x.textAlign = "center";
      x.fillText("EcoLoopChain", cx, 118);
      x.font = "600 30px Inter, system-ui, sans-serif"; x.fillStyle = "#4d6b5c";
      x.fillText("100% rPET · food grade", cx, 168);
      x.fillStyle = "#2f9c62"; x.beginPath(); x.arc(cx + 210, 108, 26, 0, 6.283); x.fill();
    }
    x.textAlign = "left";
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const label = new THREE.Mesh(new THREE.CylinderGeometry(0.598, 0.598, 0.62, 72, 1, true),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0, side: THREE.DoubleSide }));
    label.position.y = 1.16;
    label.material.side = THREE.FrontSide;   // no mirrored text through the back
    label.rotation.y = 0.55 - Math.PI / 2;   // face the camera at the first frame
    scene.add(label); bottleExtras.push(label);
  }

  const liquidMat = new THREE.MeshPhysicalMaterial({
    color: C.liquid, roughness: 0.25, metalness: 0,
    transmission: 0.55, thickness: 1.2, ior: 1.34,
    emissive: C.liquid, emissiveIntensity: 0.12,
    transparent: true, opacity: 0.72, side: THREE.DoubleSide,
  });
  const liquid = new THREE.Mesh(new THREE.LatheGeometry(
    profile.filter((p) => p.y < 1.55).map((p) => new THREE.Vector2(p.x * 0.9, p.y)), 64), liquidMat);
  liquid.position.y = 0.05;
  scene.add(liquid);

  // ---------------------------------------------------------------- flakes
  const NF = narrow() ? 70 : 110;
  const flakes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.17, 0.02, 0.17),
    new THREE.MeshStandardMaterial({ color: C.flake, roughness: 0.3, metalness: 0.1, emissive: C.flake, emissiveIntensity: 0.08 }),
    NF);
  scene.add(flakes);
  const flakeData = [];
  {
    let seed = 91;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < NF; i++) {
      const a = rnd() * Math.PI * 2, r = 0.25 + rnd() * 0.55, y = rnd() * 3.0;
      const ang = rnd() * Math.PI * 2, rad = Math.sqrt(rnd()) * 0.85;
      flakeData.push({
        sx: Math.cos(a) * r, sy: y, sz: Math.sin(a) * r,       // on the bottle
        ex: Math.cos(ang) * rad, ey: 0.02 + rnd() * 0.34, ez: Math.sin(ang) * rad, // in the pile
        rx: (rnd() - 0.5) * 0.9, ry: rnd() * 6.28, rz: (rnd() - 0.5) * 0.9,
        spin: (rnd() - 0.5) * 6,
      });
    }
  }

  // ---------------------------------------------------------------- water sheet
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.2),
    new THREE.MeshStandardMaterial({
      color: 0xa8e6ff, transparent: true, opacity: 0.0, roughness: 0.05, metalness: 0.3,
      side: THREE.DoubleSide, depthWrite: false,
    }));
  water.position.set(-2.6, 1.4, 0);
  scene.add(water);

  // ---------------------------------------------------------------- strand
  const strandCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.5, 0.35, 0.6), new THREE.Vector3(-0.6, 1.9, -0.4),
    new THREE.Vector3(0.5, 2.6, 0.5), new THREE.Vector3(1.4, 1.4, -0.5),
    new THREE.Vector3(1.1, 0.35, 0.4),
  ]);
  const strandGeo = new THREE.TubeGeometry(strandCurve, 220, 0.055, 10, false);
  const strand = new THREE.Mesh(strandGeo, new THREE.MeshStandardMaterial({
    color: C.strand, emissive: C.strand, emissiveIntensity: 0.85, roughness: 0.35, metalness: 0.2,
  }));
  scene.add(strand);
  const strandIndexCount = strandGeo.index.count;

  // ---------------------------------------------------------------- pellets
  const NP = narrow() ? 60 : 96;
  const pellets = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.082, 12, 10),
    new THREE.MeshStandardMaterial({ color: C.pellet, emissive: C.pellet, emissiveIntensity: 0.28, roughness: 0.28, metalness: 0.15 }),
    NP);
  scene.add(pellets);
  const pelletData = [];
  {
    let n = 0;
    for (let gx = 0; gx < 5 && n < NP; gx++) {
      for (let gy = 0; gy < 4 && n < NP; gy++) {
        for (let gz = 0; gz < 5 && n < NP; gz++) {
          pelletData.push({ x: (gx - 2) * 0.245, y: 0.13 + gy * 0.215, z: (gz - 2) * 0.245 });
          n++;
        }
      }
    }
  }

  // ---------------------------------------------------------------- network beat
  const NET = { nodes: [], edges: [], winner: [] };
  {
    const specs = ["waste", "gate", "proc", "depot", "maker", "alt"].map((id, i) => ({
      id, r: 3.15, a: -Math.PI / 2 + i * (Math.PI * 2 / 6),
    }));
    for (const s of specs) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 14),
        new THREE.MeshStandardMaterial({ color: C.pellet, emissive: C.pellet, emissiveIntensity: 0.9, transparent: true, opacity: 0 }));
      m.position.set(Math.cos(s.a) * s.r, 1.35, Math.sin(s.a) * s.r);
      scene.add(m);
      NET.nodes.push(m);
    }
    const links = [["waste", "gate"], ["gate", "proc"], ["proc", "depot"], ["depot", "maker"], ["waste", "alt"], ["alt", "maker"], ["proc", "maker"]];
    const idx = Object.fromEntries(specs.map((s, i) => [s.id, i]));
    const good = new Set(["waste>gate", "gate>proc", "proc>depot", "depot>maker"]);
    const edgeGeo = new THREE.CylinderGeometry(1, 1, 1, 7, 1, true);
    edgeGeo.translate(0, 0.5, 0);                       // grows from its base
    const up = new THREE.Vector3(0, 1, 0);
    for (const [a, b] of links) {
      const pa = NET.nodes[idx[a]].position, pb = NET.nodes[idx[b]].position;
      const win = good.has(`${a}>${b}`);
      const dir = new THREE.Vector3().subVectors(pb, pa);
      const len = dir.length();
      const m = new THREE.Mesh(edgeGeo, new THREE.MeshStandardMaterial({
        color: win ? 0x9dffc4 : 0x8fb3a2,
        emissive: win ? 0x6ff0a8 : 0x2f4a3e,
        emissiveIntensity: win ? 0.9 : 0.3,
        roughness: 0.4, metalness: 0.1,
        transparent: true, opacity: 0,
      }));
      m.position.copy(pa);
      m.quaternion.setFromUnitVectors(up, dir.clone().normalize());
      m.userData.len = len;
      m.userData.r = win ? 0.055 : 0.018;
      m.scale.set(m.userData.r, 0.001, m.userData.r);
      scene.add(m);
      (win ? NET.winner : NET.edges).push(m);
    }
  }

  // ---------------------------------------------------------------- dust
  {
    const N = 220, pos = new Float32Array(N * 3);
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (rnd() - 0.5) * 14;
      pos[i * 3 + 1] = rnd() * 7;
      pos[i * 3 + 2] = (rnd() - 0.5) * 14;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({
      color: 0xbfe9d3, size: 0.045, transparent: true, opacity: 0.35, depthWrite: false,
    })));
  }

  // ---------------------------------------------------------------- UI refs
  const CARDS = [...document.querySelectorAll(".jr-card")];
  const hud = {
    km: document.getElementById("jr-km"),
    t: document.getElementById("jr-t"),
    co2: document.getElementById("jr-co2"),
    mode: document.getElementById("jr-mode"),
    bar: document.getElementById("jr-bar"),
  };
  const heroTag = document.getElementById("jr-hero");
  const actBox = document.getElementById("jr-act");
  const actTitle = document.getElementById("jr-act-title");
  const actRows = document.getElementById("jr-act-rows");

  const MODES = ["WASTE", "QUALITY GATE", "RECOVERY", "PLAN", "DISPATCH", "RAW MATERIAL"];
  const BEATS = 6;
  const TAGS = [...document.querySelectorAll(".jr-tag")].map((el) => ({
    el, x: +el.dataset.x, y: +el.dataset.y, z: +el.dataset.z,
  }));

  const ACT = [
    { title: "Batch registered", rows: [
      "One PET bottle, 21.8 t of scrap behind it",
      "Generator confirms the material category",
      "Lab report attached: 1.0% contamination",
      "Batch B-0054 published"] },
    { title: "Quality gate · AI check", rows: [
      "Every flake scanned on the belt",
      "Contamination 1.0% — limit 3.0%",
      "Moisture 1.2% — limit 2.0%",
      "PASS · ReMA/ISRI-based spec"] },
    { title: "Recovery · wash and melt", rows: [
      "Cold wash removes labels and caps",
      "Dried and melted at 265 °C",
      "Extruded into one continuous strand",
      "68% of the input mass survives"] },
    { title: "Matching · OR-Tools", rows: [
      "NetworkX: 6 suppliers, 7 routes",
      "OR-Tools prices every combination",
      "Cheapest viable route found",
      "Plan PL-9C2D · ₹64,750 per usable tonne"] },
    { title: "Dispatch · cut and packed", rows: [
      "Strand chopped into pellets",
      "Weighed: 14.8 t of usable pellets",
      "QR passport issued per load",
      "Buyer and sellers approve"] },
    { title: "Raw material in", rows: [
      "Pellets delivered to the bottler",
      "Scanned at the gate, accepted",
      "Blown back into a new bottle",
      "27 t CO₂e avoided"] },
  ];
  let actIdx = -1;

  // ---------------------------------------------------------------- scroll
  let p = 0, pSmooth = 0, t0 = performance.now(), last = t0, drew = false;
  let VW = innerWidth, VH = innerHeight;
  const _v = new THREE.Vector3();

  function progress() {
    const r = section.getBoundingClientRect();
    const total = section.offsetHeight - innerHeight;
    return Math.max(0, Math.min(1, -r.top / Math.max(1, total)));
  }
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const band = (x, a, b, f = 0.045) => Math.min(smooth(a - f, a, x), 1 - smooth(b, b + f, x));

  function layout() {
    const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    VW = w; VH = h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- frame
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  const eul = new THREE.Euler();

  function frame(now) {
    const raw = (now - last) / 1000;
    const dt = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.05) : 0.016;
    last = now;
    const time = (now - t0) / 1000;

    p = progress();
    if (!Number.isFinite(p)) p = 0;
    pSmooth += (p - pSmooth) * (1 - Math.exp(-7 * dt));
    if (!Number.isFinite(pSmooth)) pSmooth = 0;

    const beat = Math.min(BEATS - 1, Math.floor(pSmooth * BEATS + 0.0001));
    const lp = clamp01(pSmooth * BEATS - beat);        // 0..1 inside the beat
    const t = pSmooth;

    // ---- camera: slow orbit, gentle push in
    const orbit = 0.55 + t * 1.15 + (reduce ? 0 : Math.sin(time * 0.12) * 0.05);
    const dist = 8.4 - t * 0.8 + 1.7 * band(t, 0.50, 0.665, 0.04);   // pull back for the graph
    const height = 3.2 + t * 1.5;
    camera.position.set(Math.sin(orbit) * dist, height, Math.cos(orbit) * dist);
    camera.lookAt(LOOK);

    // ---- bottle: beats 0 and 5
    const bottleIn = Math.max(band(t, -0.1, 0.135, 0.035), band(t, 0.905, 1.2, 0.05));
    bottleMat.opacity = bottleIn;
    liquidMat.opacity = 0.72 * bottleIn;
    bottle.visible = liquid.visible = bottleIn > 0.01;
    cap.visible = bottle.visible;
    for (const m of bottleExtras) m.visible = bottle.visible;
    bottle.rotation.y = liquid.rotation.y = t * 1.4;
    const pop = beat === 5 ? 0.6 + 0.4 * lp : 1;         // grows back at the end
    bottle.scale.setScalar(pop);
    liquid.scale.setScalar(pop);

    // ---- flakes: beats 1 and 2, plus the tail of 0
    const flakeEnv = band(t, 0.15, 0.44, 0.04);
    flakes.visible = flakeEnv > 0.01;
    if (flakes.visible) {
      const burst = smooth(0.15, 0.26, t);               // fly out of the bottle
      const settle = smooth(0.185, 0.30, t);              // land in a pile
      for (let i = 0; i < NF; i++) {
        const d = flakeData[i];
        const scat = Math.sin(Math.PI * burst) * 0.42;
        const x = d.sx + (d.ex - d.sx) * settle + Math.cos(d.rx) * scat;
        const y = d.sy + (d.ey - d.sy) * settle + Math.sin(d.ry) * scat * 0.5 + Math.sin(time * 1.6 + d.rx) * 0.02;
        const z = d.sz + (d.ez - d.sz) * settle + Math.sin(d.rz) * scat;
        eul.set(d.rx + burst * d.spin, d.ry + burst * 1.4, d.rz);
        q.setFromEuler(eul);
        m4.compose(new THREE.Vector3(x, y, z), q, sc.set(1, 1, 1));
        flakes.setMatrixAt(i, m4);
      }
      flakes.instanceMatrix.needsUpdate = true;
      flakes.material.opacity = flakeEnv;
      flakes.material.transparent = true;
    }

    // ---- water sweep: beat 2
    const waterEnv = band(t, 0.30, 0.42, 0.04);
    water.material.opacity = 0.16 * waterEnv;
    water.visible = waterEnv > 0.01;
    if (water.visible) {
      water.position.x = -2.6 + smooth(0.30, 0.42, t) * 5.2;
      water.position.y = 1.5;
    }

    // ---- strand: beats 2 and 3
    const strandEnv = band(t, 0.42, 0.70, 0.05);
    strand.visible = strandEnv > 0.01;
    if (strand.visible) {
      const draw = smooth(0.42, 0.56, t);
      strand.geometry.setDrawRange(0, Math.max(0, Math.floor(strandIndexCount * draw)));
      strand.rotation.y = Math.sin(time * 0.4) * 0.06;
      const dim = band(t, 0.50, 0.665, 0.04);
      strand.scale.setScalar(1 - 0.22 * dim);
      const pulse = 0.75 + Math.sin(time * 2.4) * 0.25;
      strand.material.emissiveIntensity = (0.45 + pulse * 0.5) * (1 - 0.35 * band(t, 0.50, 0.66, 0.04));
    }

    // ---- network: beat 3
    const netEnv = band(t, 0.50, 0.665, 0.035);
    NET.nodes.forEach((n, i) => {
      n.material.opacity = netEnv * smooth(0.50 + i * 0.010, 0.545 + i * 0.010, t);
      n.visible = n.material.opacity > 0.01;
      n.scale.setScalar(0.7 + Math.sin(time * 2 + i) * 0.08);
    });
    const grow = (l, i, base, rate, dim) => {
      const g = smooth(base + i * rate, base + i * rate + 0.05, t);
      l.material.opacity = netEnv * dim;
      l.scale.y = Math.max(0.001, l.userData.len * g);
      l.visible = netEnv > 0.01 && g > 0.01;
    };
    NET.edges.forEach((l, i) => grow(l, i, 0.535, 0.008, 0.45));
    NET.winner.forEach((l, i) => grow(l, i, 0.545, 0.014, 1));

    // ---- pellets: beats 4 and 5
    const pelletEnv = band(t, 0.68, 0.94, 0.05);
    pellets.visible = pelletEnv > 0.01;
    if (pellets.visible) {
      const drop = smooth(0.68, 0.80, t);
      for (let i = 0; i < NP; i++) {
        const d = pelletData[i];
        const rise = (1 - drop) * (1.6 + (i % 5) * 0.18);
        m4.compose(new THREE.Vector3(d.x, d.y + rise, d.z), q.identity(), sc.set(1, 1, 1));
        pellets.setMatrixAt(i, m4);
      }
      pellets.instanceMatrix.needsUpdate = true;
      pellets.material.opacity = pelletEnv;
      pellets.material.transparent = true;
      pellets.rotation.y = t * 0.6;
    }

    // ---- HUD + cards
    if (hud.km) hud.km.textContent = String(Math.round(t * 42)).padStart(3, "0");
    if (hud.t) hud.t.textContent = (t * 18).toFixed(1);
    if (hud.co2) hud.co2.textContent = (t * 27).toFixed(1);
    if (hud.bar) hud.bar.style.transform = `scaleX(${t})`;
    if (hud.mode) hud.mode.textContent = MODES[beat];
    CARDS.forEach((c, i) => c.classList.toggle("on", i === beat));

    // ---- load tag rides whatever the material currently is
    if (heroTag) {
      _v.set(0, 3.55, 0).project(camera);
      const hx = (_v.x * 0.5 + 0.5) * VW, hy = (-_v.y * 0.5 + 0.5) * VH - 26;
      heroTag.style.transform = `translate(-50%,-100%) translate(${hx.toFixed(1)}px,${hy.toFixed(1)}px)`;
      heroTag.style.opacity = _v.z < 1 ? "1" : "0";
    }

    // ---- in-world tags
    TAGS.forEach((tag, ti) => {
      _v.set(tag.x, tag.y, tag.z).project(camera);
      const sx = (_v.x * 0.5 + 0.5) * VW, sy = (-_v.y * 0.5 + 0.5) * VH;
      const on = ti === beat && _v.z < 1 && sx > 40 && sx < VW - 40 && sy > 70 && sy < VH - 70;
      tag.el.style.transform = `translate(-50%,-100%) translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`;
      tag.el.style.opacity = on ? "1" : "0";
    });

    // ---- checklist
    if (beat !== actIdx) {
      actIdx = beat;
      const a = ACT[beat];
      if (actTitle) actTitle.textContent = a.title;
      if (actRows) actRows.innerHTML = a.rows.map((r) => `<li><em>✓</em><span>${r}</span></li>`).join("");
    }
    if (actRows) {
      const a = ACT[beat];
      const shown = Math.min(a.rows.length, Math.floor(lp * (a.rows.length + 0.35)) + 1);
      [...actRows.children].forEach((li, i) => li.classList.toggle("on", i < shown));
    }
    if (actBox) actBox.style.opacity = t > 0.02 && t < 0.985 ? "1" : "0";

    renderer.render(scene, camera);
    if (!drew) {                       // first frame is up: let the loader go
      drew = true;
      setTimeout(() => window.__ldDone && window.__ldDone(), 320);
    }
    requestAnimationFrame(frame);
  }

  globalThis.__jr = { scene, camera, bottle, liquid, flakes, water, strand, pellets, NET };
  addEventListener("resize", layout);
  layout();
  requestAnimationFrame(frame);
  document.addEventListener("visibilitychange", () => { last = performance.now(); });
}
