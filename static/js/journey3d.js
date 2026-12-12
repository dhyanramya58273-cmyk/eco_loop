/* EcoLoopChain — "The loop in motion".
   Scroll-driven 3D diorama: a stylised isometric world where one factory's waste
   travels the recovery route and comes back as raw material.
   Procedural geometry only (no .glb, no textures, no assets), three.js vendored
   locally, orthographic camera, one shadow-casting light. */
import * as THREE from "/static/vendor/three.module.js";

const host = document.getElementById("jr-canvas");
const section = document.getElementById("jr");
if (host && section) start();

function start() {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const narrow = () => innerWidth < 860;

  // ---------------------------------------------------------------- renderer
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, narrow() ? 1.6 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !narrow();
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xdceff5, 62, 150);

  const CAM_DIR = new THREE.Vector3(0.74, 1.02, 1.0).normalize();
  const CAM_DIST = 60;
  const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 400);

  // ---------------------------------------------------------------- lights
  scene.add(new THREE.HemisphereLight(0xf7fcff, 0x9dc0a8, 1.35));
  const sun = new THREE.DirectionalLight(0xfff2dc, 1.85);
  sun.position.set(-28, 46, 26);
  sun.castShadow = !narrow();
  if (sun.castShadow) {
    sun.shadow.mapSize.set(2048, 2048);
    const s = sun.shadow.camera;
    s.left = -52; s.right = 52; s.top = 52; s.bottom = -52; s.near = 1; s.far = 160;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.025;
    sun.shadow.radius = 4;
  }
  scene.add(sun, sun.target);
  // cool bounce from the opposite side so shadowed faces are not dead flat
  const fill = new THREE.DirectionalLight(0xd0e4f4, 0.7);
  fill.position.set(34, 22, -30);
  scene.add(fill);

  // ---------------------------------------------------------------- texture helpers
  // Tiny procedural canvas textures: no files, no downloads, and they break up
  // the flat-shaded look that made the island read as cardboard.
  function speckle(base, dark, light, count, size = 256) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const x = c.getContext("2d");
    x.fillStyle = base; x.fillRect(0, 0, size, size);
    let seed = 1337;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++) {
      x.globalAlpha = 0.03 + rnd() * 0.09;
      x.fillStyle = rnd() > 0.45 ? dark : light;
      const r = 0.6 + rnd() * (size / 90);
      x.beginPath(); x.arc(rnd() * size, rnd() * size, r, 0, Math.PI * 2); x.fill();
    }
    x.globalAlpha = 1;
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const GRASS_TEX = speckle("#ffffff", "#8fae80", "#f4ffe8", 1400);
  GRASS_TEX.repeat.set(85, 85);
  const SAND_TEX = speckle("#ffffff", "#c2ad86", "#fff8e6", 900);
  SAND_TEX.repeat.set(46, 8);

  function radialTex(inner, outer) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, inner);
    g.addColorStop(0.55, outer);
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  const AO_TEX = radialTex("rgba(18,34,24,0.42)", "rgba(18,34,24,0.12)");
  const AO_MAT = new THREE.MeshBasicMaterial({ map: AO_TEX, transparent: true, depthWrite: false, opacity: 0.55 });

  // ---------------------------------------------------------------- palette
  const C = {
    grass: 0xcbe4c2, grass2: 0xbcdbb2, sand: 0xe9dcbe, water: 0x86cbe6,
    road: 0xdadee2, roadEdge: 0xc6ced4, line: 0xf7fafc,
    wall: 0xf3f5f3, wall2: 0xe4e9e5, roof: 0x3a7052, roof2: 0x4d6b58,
    metal: 0xc9d3d6, dark: 0x37423c, green: 0x2d7a4f, green2: 0x4fb277,
    trunk: 0x8a6a4b, leaf: 0x74b97e, leaf2: 0x5da169,
    olive: 0x8f9c5a, glass: 0xbcd8e4,
  };
  const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: o.r ?? 0.85, metalness: o.m ?? 0.02, ...o });
  const box = (w, h, d, m) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

  // ---------------------------------------------------------------- the route
  const route = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-30, 0, -3), new THREE.Vector3(-20, 0, 5), new THREE.Vector3(-10, 0, 1),
    new THREE.Vector3(0, 0, -5), new THREE.Vector3(10, 0, -1), new THREE.Vector3(19, 0, 5),
    new THREE.Vector3(28, 0, 1), new THREE.Vector3(37, 0, -4), new THREE.Vector3(45, 0, -1),
  ], false, "catmullrom", 0.35);

  // ribbon road: sample the curve, offset left/right by half width
  function ribbon(curve, width, y, colour, offset = 0) {
    const N = 260, pos = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, p = curve.getPointAt(t), tg = curve.getTangentAt(t);
      const nx = -tg.z, nz = tg.x, l = Math.hypot(nx, nz) || 1;
      const ox = (nx / l) * offset, oz = (nz / l) * offset;
      pos.push(p.x + (nx / l) * width / 2 + ox, y, p.z + (nz / l) * width / 2 + oz);
      pos.push(p.x - (nx / l) * width / 2 + ox, y, p.z - (nz / l) * width / 2 + oz);
      // wound so the top face points up: (0,2,1) / (1,2,3)
      if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(
      Array.from({ length: (N + 1) * 2 }, () => [0, 1, 0]).flat(), 3));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mat(colour, { r: 0.95, side: THREE.DoubleSide }));
    m.receiveShadow = true;
    return m;
  }
  const roadWide = ribbon(route, 7.0, 0.012, 0xa9b4bf), roadInner = ribbon(route, 5.8, 0.02, C.road);
  const edgeL = ribbon(route, 0.13, 0.026, 0xf4f8fa, 2.62), edgeR = ribbon(route, 0.13, 0.026, 0xf4f8fa, -2.62);
  scene.add(roadWide, roadInner, edgeL, edgeR);

  // short driveways so the road actually arrives at the waste yard and the loading dock
  const dockEnd = new THREE.Vector3(40.4, 0, -5.75);
  const dockStart = route.getPointAt(0.97).clone().setY(0);
  const spurDock = new THREE.QuadraticBezierCurve3(dockStart,
    dockStart.clone().lerp(dockEnd, 0.5).add(new THREE.Vector3(1.0, 0, 0.4)), dockEnd);
  scene.add(ribbon(spurDock, 4.2, 0.011, 0xa9b4bf), ribbon(spurDock, 3.2, 0.019, C.road));
  globalThis.__jr = { scene, camera, route, roadWide, roadInner };
  globalThis.__THREE = THREE;

  // centre dashes
  {
    const dash = new THREE.BoxGeometry(0.22, 0.01, 1.3);
    const dm = mat(C.line, { r: 1 });
    const total = 90;
    const inst = new THREE.InstancedMesh(dash, dm, total);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < total; i++) {
      const t = (i + 0.5) / total;
      const p = route.getPointAt(t), tg = route.getTangentAt(t);
      q.setFromAxisAngle(up, Math.atan2(tg.x, tg.z));
      m4.compose(new THREE.Vector3(p.x, 0.028, p.z), q, new THREE.Vector3(1, 1, 1));
      inst.setMatrixAt(i, m4);
    }
    scene.add(inst);
  }

  // ---------------------------------------------------------------- island
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), mat(C.water, { r: 0.28, m: 0.12 }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.75;
  scene.add(sea);

  const beach = new THREE.Mesh(new THREE.CylinderGeometry(65.5, 66.5, 1.2, 72), mat(C.sand, { r: 1, map: SAND_TEX }));
  beach.position.y = -0.95;
  beach.receiveShadow = true;
  scene.add(beach);

  const ground = new THREE.Mesh(new THREE.CylinderGeometry(63, 63.6, 1.6, 72), mat(C.grass, { r: 1, map: GRASS_TEX }));
  ground.position.y = -0.8;
  ground.receiveShadow = true;
  scene.add(ground);



  // ---------------------------------------------------------------- builders
  function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

  function shed(w, h, d, wall = C.wall, roof = C.roof) {
    const g = new THREE.Group();
    const body = box(w, h, d, mat(wall, { r: 0.9 }));
    body.position.y = h / 2; body.castShadow = true; body.receiveShadow = true; g.add(body);
    const cap = box(w * 1.04, 0.35, d * 1.04, mat(roof, { r: 0.7 }));
    cap.position.y = h + 0.17; cap.castShadow = true; g.add(cap);
    // one even ribbon of glazing on both long faces, with a sill line under it
    const paneMat = new THREE.MeshStandardMaterial({ color: 0x9dc0cf, roughness: 0.12, metalness: 0.5 });
    const cols = Math.max(3, Math.round(w / 2.1));
    const cellW = w / cols;
    for (const side of [1, -1]) {
      for (let c = 0; c < cols; c++) {
        const pane = box(cellW * 0.62, Math.min(0.85, h * 0.24), 0.07, paneMat);
        pane.position.set(-w / 2 + (c + 0.5) * cellW, h * 0.58, side * (d / 2 + 0.03));
        g.add(pane);
      }
      const sill = box(w * 0.96, 0.09, 0.09, mat(0xdfe6e4, { r: 0.7 }));
      sill.position.set(0, h * 0.44, side * (d / 2 + 0.04));
      g.add(sill);
    }
    // base plinth: a thin dark band that grounds the building
    const plinth = box(w * 1.02, 0.28, d * 1.02, mat(0xc9cfcb, { r: 0.95 }));
    plinth.position.y = 0.14; plinth.receiveShadow = true; g.add(plinth);
    // roof kit
    const vent = box(w * 0.16, 0.35, d * 0.18, mat(C.metal, { r: 0.6, m: 0.3 }));
    vent.position.set(w * 0.22, h + 0.52, 0); vent.castShadow = true; g.add(vent);
    const ac = box(w * 0.2, 0.28, d * 0.22, mat(0xe8edec, { r: 0.8 }));
    ac.position.set(-w * 0.2, h + 0.49, d * 0.1); ac.castShadow = true; g.add(ac);
    return g;
  }
  function silo(r, h, colour = C.metal) {
    const g = new THREE.Group();
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), mat(colour, { r: 0.55, m: 0.25 }));
    c.position.y = h / 2; c.castShadow = true; c.receiveShadow = true; g.add(c);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 1.05, r * 0.8, 20), mat(C.roof2, { r: 0.7 }));
    cap.position.y = h + r * 0.4; cap.castShadow = true; g.add(cap);
    return g;
  }
  function chimney(h) {
    const g = new THREE.Group();
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.15, h, 18), mat(0xeceeed, { r: 0.9 }));
    c.position.y = h / 2; c.castShadow = true; g.add(c);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.7, 18), mat(C.green, { r: 0.8 }));
    band.position.y = h - 0.9; g.add(band);
    return g;
  }
  function pile(r, h) {
    const p = new THREE.Mesh(new THREE.ConeGeometry(r, h, 14), mat(C.olive, { r: 1 }));
    p.position.y = h / 2; p.castShadow = true; p.receiveShadow = true;
    return p;
  }
  const FOOTPRINTS = [];
  function place(obj, x, z, rotY = 0) {
    obj.position.x = x; obj.position.z = z; obj.rotation.y = rotY; obj.userData.kind = "building"; scene.add(obj);
    obj.updateMatrixWorld(true);
    const fb = new THREE.Box3().setFromObject(obj);
    FOOTPRINTS.push({ minX: fb.min.x - 1.6, maxX: fb.max.x + 1.6, minZ: fb.min.z - 1.6, maxZ: fb.max.z + 1.6 });
    // contact occlusion blob: cheap, and it is what stops buildings looking pasted on
    const bb = new THREE.Box3().setFromObject(obj);
    const sx = Math.max(2, bb.max.x - bb.min.x), sz = Math.max(2, bb.max.z - bb.min.z);
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(sx * 1.55, sz * 1.55), AO_MAT);
    ao.rotation.x = -Math.PI / 2;
    ao.rotation.z = -rotY;
    ao.position.set(x, 0.03, z);
    scene.add(ao);
    return obj;
  }
  const ZONE_SPRITES = [];   // unused: the DOM tags carry the place names
  function zoneLabel(text, x, z) {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 128;
    const x2 = c.getContext("2d");
    x2.fillStyle = "rgba(255,255,255,0.94)";
    roundRect(x2, 8, 30, 496, 68, 34); x2.fill();
    x2.fillStyle = "#1f5f3a";
    x2.font = "700 40px Inter, system-ui, sans-serif";
    x2.textAlign = "center"; x2.textBaseline = "middle";
    x2.fillText(text, 256, 65);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    sp.position.set(x, 9.5, z);
    sp.scale.set(7.2, 1.8, 1);
    sp.userData.pos = new THREE.Vector3(x, 9.5, z);
    scene.add(sp);
    ZONE_SPRITES.push(sp);
    return sp;
  }
  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  // ---------------------------------------------------------------- the four stops
  // 01 waste generator
  place(shed(13, 4.6, 8.5, C.wall2, C.roof2), -27, -14.5, 0.22);
  place(shed(7, 3.4, 6, C.wall, C.roof), -33.5, 9.5, -0.35);
  place(chimney(11), -22.5, -21.5);
  place(pile(2.2, 2.6), -16.6, -12.2);
  place(pile(1.7, 2.0), -14.6, -10.6);
  place(pile(1.5, 1.7), -17.6, -9.2);

  // 02 sorting & washing
  place(shed(11, 4.2, 9, C.wall, C.roof), -1, -15, -0.1);
  place(silo(1.6, 6.5), 5.6, -14);
  place(silo(1.6, 6.5), 8.7, -14.4);
  {
    const belt = box(8, 0.35, 1.6, mat(C.metal, { r: 0.6, m: 0.3 }));
    belt.position.set(-1.2, 2.4, -8.2); belt.castShadow = true; scene.add(belt);
    for (const lx of [-4.6, 1.8]) {
      const leg = box(0.25, 2.4, 0.25, mat(C.metal, { r: 0.7 }));
      leg.position.set(lx - 1.2, 1.2, -8.2); leg.castShadow = true; scene.add(leg);
    }
  }

  // 03 pelletiser
  place(shed(10, 5.2, 8, C.wall, C.roof2), 19, 14.5, 0.12);
  place(silo(1.9, 8), 25, 16);
  place(silo(1.9, 8), 28, 14.9);
  place(silo(1.4, 5.5), 23.5, 18.1);

  // 04 manufacturer
  place(shed(16, 5.6, 11, C.wall, C.roof), 40, -12.5, -0.08);
  {
    const dock = box(16, 0.6, 2.5, mat(C.metal, { r: 0.7 }));
    dock.position.set(40, 4.1, -6.6); dock.castShadow = true; scene.add(dock);
    for (let i = 0; i < 4; i++) {
      const door = box(2.4, 3.4, 0.3, mat(0xdfe6e3, { r: 0.9 }));
      door.position.set(34 + i * 4, 1.9, -6.8); scene.add(door);
    }
  }

  // ---------------------------------------------------------------- trees
  // Two species with real silhouettes: leafy trees are a tapered trunk plus a
  // three-lobe canopy, firs are three stacked tiers. Faceted, so they catch light
  // instead of reading as smooth lollipops.
  {
    const rnd = rng(29);
    const n = narrow() ? 54 : 96;
    const leafy = [], firs = [];
    let guard = 0;
    while (leafy.length + firs.length < n && guard < 6000) {
      guard++;
      const x = -52 + rnd() * 104, z = -34 + rnd() * 64;
      const d = distanceToRoute(x, z);
      if (d <= 9 || d >= 50 || Math.hypot(x, z) >= 54 || inFootprint(x, z)) continue;
      const item = {
        x, z,
        s: 0.62 + rnd() * 0.82,
        rot: rnd() * 6.28,
        t: rnd(),
        lean: (rnd() - 0.5) * 0.07,
      };
      (rnd() < 0.3 ? firs : leafy).push(item);
    }

    const total = leafy.length + firs.length;
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.085, 0.17, 1.3, 7), mat(0x6d5540, { r: 1 }), total);
    const crowns = new THREE.InstancedMesh(new THREE.SphereGeometry(1.0, 14, 11),
      mat(C.leaf, { r: 0.95 }), leafy.length);
    const lobes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.66, 12, 9),
      mat(C.leaf2, { r: 0.95 }), leafy.length * 2);
    const tiers = new THREE.InstancedMesh(new THREE.ConeGeometry(1.0, 1.5, 14),
      mat(0x3f7a54, { r: 0.95 }), firs.length * 3);
    trunks.castShadow = crowns.castShadow = lobes.castShadow = tiers.castShadow = true;

    const tint = new THREE.Color();
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    const yUp = new THREE.Vector3(0, 1, 0);
    let ti = 0, li = 0, fi = 0;

    const trunk = (it) => {
      q.setFromAxisAngle(yUp, it.rot);
      m4.compose(new THREE.Vector3(it.x, 0.65 * it.s, it.z), q, sc.set(it.s, it.s, it.s));
      trunks.setMatrixAt(ti++, m4);
    };

    leafy.forEach((it, i) => {
      trunk(it);
      // main crown, slightly squashed and rotated off-axis
      q.setFromAxisAngle(yUp, it.rot);
      m4.compose(new THREE.Vector3(it.x, (1.15 + 0.72) * it.s, it.z), q,
                 sc.set(it.s * (0.95 + it.t * 0.2), it.s * (0.9 + it.t * 0.28), it.s * (0.95 + it.t * 0.2)));
      crowns.setMatrixAt(i, m4);
      tint.setHSL(0.26 + it.t * 0.05, 0.28 + it.t * 0.16, 0.40 + it.t * 0.10);
      crowns.setColorAt(i, tint);

      // two lobes, offset around the crown so the canopy has a broken edge
      for (let k = 0; k < 2; k++) {
        const a = it.rot + k * 2.6 + it.t * 3.0;
        const rr = (0.42 + it.t * 0.24) * it.s;
        const lift = (1.35 + k * 0.42 + it.t * 0.3) * it.s;
        q.setFromAxisAngle(yUp, a);
        m4.compose(new THREE.Vector3(it.x + Math.cos(a) * rr, lift, it.z + Math.sin(a) * rr), q,
                   sc.set(it.s * 0.78, it.s * 0.7, it.s * 0.78));
        lobes.setMatrixAt(li, m4);
        tint.setHSL(0.25 + it.t * 0.06, 0.26 + it.t * 0.16, 0.35 + it.t * 0.10);
        lobes.setColorAt(li, tint);
        li++;
      }
    });

    firs.forEach((it) => {
      trunk(it);
      for (let k = 0; k < 3; k++) {
        const sc0 = 1.0 - k * 0.26;
        q.setFromAxisAngle(yUp, it.rot + k * 0.5);
        m4.compose(new THREE.Vector3(it.x, (0.95 + k * 0.78) * it.s, it.z), q,
                   sc.set(it.s * sc0, it.s * (0.9 + it.t * 0.25), it.s * sc0));
        tiers.setMatrixAt(fi, m4);
        tint.setHSL(0.32 + it.t * 0.04, 0.24 + it.t * 0.14, 0.32 + it.t * 0.08 + k * 0.02);
        tiers.setColorAt(fi, tint);
        fi++;
      }
    });

    for (const im of [crowns, lobes, tiers]) if (im.instanceColor) im.instanceColor.needsUpdate = true;
    scene.add(trunks, crowns, lobes, tiers);
  }

  function distanceToRoute(x, z) {
    let best = 1e9;
    for (let i = 0; i <= 220; i++) {
      const p = route.getPointAt(i / 220);
      best = Math.min(best, Math.hypot(p.x - x, p.z - z));
    }
    return best;
  }
  function inFootprint(x, z) {
    for (const f of FOOTPRINTS) if (x > f.minX && x < f.maxX && z > f.minZ && z < f.maxZ) return true;
    return false;
  }

  // ---------------------------------------------------------------- trucks
  // A proper articulated rig: cab with glazing and lights, chassis, fuel tank,
  // exhaust stack, ribbed trailer, ten wheels, contact shadow and headlight pool.
  const TM = {
    glass: new THREE.MeshStandardMaterial({ color: 0x1f2f38, roughness: 0.08, metalness: 0.55 }),
    dark: mat(0x2a302e, { r: 0.7 }),
    tyre: mat(0x1c211f, { r: 0.98 }),
    rim: mat(0xc2cacc, { r: 0.3, m: 0.8 }),
    chrome: mat(0xd9dfe1, { r: 0.22, m: 0.9 }),
    light: new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0c2, emissiveIntensity: 1.6, roughness: 0.35 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x7d1a17, emissive: 0xe03a2c, emissiveIntensity: 1.3, roughness: 0.45 }),
    amber: new THREE.MeshStandardMaterial({ color: 0xffb44a, emissive: 0xffa32a, emissiveIntensity: 0.9, roughness: 0.5 }),
  };

  // soft radial sprites (radialTex is defined near the top)
  const SHADOW_TEX = radialTex("rgba(12,26,18,0.55)", "rgba(12,26,18,0.18)");
  const GLOW_TEX = radialTex("rgba(255,238,190,0.75)", "rgba(255,226,150,0.12)");

  function wheel(r = 0.44, w = 0.34) {
    const g = new THREE.Group();
    const tyre = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 16), TM.tyre);
    tyre.rotation.x = Math.PI / 2;
    tyre.castShadow = true;
    g.add(tyre);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 12), TM.rim);
    rim.rotation.x = Math.PI / 2;
    g.add(rim);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.18, r * 0.18, w + 0.06, 8), TM.chrome);
    hub.rotation.x = Math.PI / 2;
    g.add(hub);
    return g;
  }

  function truck(cargoColour) {
    const g = new THREE.Group();
    const wheels = [];
    const add = (m, x, y, z, cast = true) => {
      m.position.set(x, y, z);
      if (cast) m.castShadow = true;
      g.add(m);
      return m;
    };
    const bodyMat = mat(cargoColour, { r: 0.52, m: 0.08 });
    const ribMat = mat(new THREE.Color(cargoColour).lerp(new THREE.Color(0xffffff), 0.34).getHex(), { r: 0.55 });
    const capMat = mat(new THREE.Color(cargoColour).lerp(new THREE.Color(0xffffff), 0.16).getHex(), { r: 0.5 });

    // chassis rails + cross member
    add(box(8.9, 0.16, 0.14, TM.dark), -1.9, 0.62, 0.52, false);
    add(box(8.9, 0.16, 0.14, TM.dark), -1.9, 0.62, -0.52, false);

    // ---- cab: fleet colour, wrapped glazing, sun visor, chrome bumper
    const cabMat = mat(new THREE.Color(cargoColour).lerp(new THREE.Color(0xffffff), 0.06).getHex(),
                       { r: 0.4, m: 0.16 });
    add(box(2.05, 1.72, 2.3, cabMat), 1.3, 1.62, 0);
    add(box(1.15, 0.42, 2.26, cabMat), 0.4, 2.66, 0);                                 // sleeper hump
    const screen = add(box(0.12, 0.86, 2.06, TM.glass), 2.29, 1.98, 0);
    screen.rotation.z = -0.12;                                                        // raked windscreen
    add(box(0.62, 0.74, 2.1, TM.glass), 1.0, 2.0, 0);                                 // wrap-around glass
    add(box(1.0, 0.52, 0.07, TM.glass), 1.55, 1.98, 1.17);                            // door glass
    add(box(1.0, 0.52, 0.07, TM.glass), 1.55, 1.98, -1.17);
    const visor = add(box(0.5, 0.09, 2.14, cabMat), 2.16, 2.46, 0);
    visor.rotation.z = -0.22;                                                         // sun visor over the screen
    add(box(0.14, 0.46, 1.44, TM.dark), 2.34, 1.12, 0);                               // grille
    add(box(0.06, 0.4, 1.3, TM.chrome), 2.4, 1.12, 0);                                // grille chrome
    add(box(0.4, 0.34, 2.34, TM.chrome), 2.36, 0.66, 0);                              // bumper
    add(box(0.1, 0.26, 0.56, TM.dark), 2.38, 1.0, 0.8);                               // headlight housing
    add(box(0.1, 0.26, 0.56, TM.dark), 2.38, 1.0, -0.8);
    add(box(0.09, 0.19, 0.44, TM.light), 2.42, 1.0, 0.8);                             // headlights
    add(box(0.09, 0.19, 0.44, TM.light), 2.42, 1.0, -0.8);
    add(box(0.34, 0.14, 0.3, TM.amber), 2.3, 2.5, 0.9, false);                        // roof beacons
    add(box(0.34, 0.14, 0.3, TM.amber), 2.3, 2.5, -0.9, false);
    add(box(0.55, 0.14, 0.14, TM.chrome), 2.05, 2.3, 1.24, false);                    // mirror arms
    add(box(0.55, 0.14, 0.14, TM.chrome), 2.05, 2.3, -1.24, false);
    add(box(0.1, 0.5, 0.22, TM.dark), 2.28, 2.24, 1.36, false);                       // mirror heads
    add(box(0.1, 0.5, 0.22, TM.dark), 2.28, 2.24, -1.36, false);
    add(box(0.18, 0.5, 0.5, TM.dark), 0.55, 1.0, 1.18, false);                        // steps
    add(box(0.18, 0.5, 0.5, TM.dark), 0.55, 1.0, -1.18, false);
    const deflector = add(box(1.0, 0.12, 2.1, cabMat), 0.05, 3.02, 0);
    deflector.rotation.z = 0.3;                                                       // roof fairing
    const stack = add(new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.5, 10), TM.chrome), 0.15, 2.2, -1.18, false);
    stack.rotation.z = 0.04;
    const tank = add(new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 1.25, 14), TM.chrome), 0.35, 0.72, 1.02);
    tank.rotation.z = Math.PI / 2;

    // ---- trailer
    add(box(5.9, 2.45, 2.5, bodyMat), -3.15, 1.95, 0);
    add(box(5.94, 0.12, 2.54, capMat), -3.15, 3.2, 0);                                // roof cap
    add(box(5.86, 0.16, 2.46, TM.dark), -3.15, 0.74, 0, false);                       // underbody
    for (let k = 0; k < 5; k++) {                                                     // side ribs, same colour family
      const x = -0.85 - k * 1.05;
      add(box(0.08, 2.32, 2.53, ribMat), x, 1.95, 0, false);
    }
    add(box(0.13, 2.26, 0.09, TM.dark), -6.1, 1.95, 0, false);                        // rear door split
    add(box(0.1, 2.24, 2.36, capMat), -6.14, 1.95, 0);                              // rear doors
    add(box(0.16, 0.16, 2.36, TM.chrome), -6.2, 0.62, 0, false);                      // underride bar
    add(box(0.1, 0.24, 0.3, TM.tail), -6.24, 0.92, 0.9, false);                       // tail lights
    add(box(0.1, 0.24, 0.3, TM.tail), -6.24, 0.92, -0.9, false);
    add(box(0.1, 0.14, 0.22, TM.amber), -5.95, 3.14, 1.16, false);                    // marker lights
    add(box(0.1, 0.14, 0.22, TM.amber), -5.95, 3.14, -1.16, false);
    add(box(5.7, 0.06, 0.03, mat(0xf6e6b0, { r: 0.4, m: 0.3 })), -3.15, 0.9, 1.27, false);  // reflective strip
    add(box(5.7, 0.06, 0.03, mat(0xf6e6b0, { r: 0.4, m: 0.3 })), -3.15, 0.9, -1.27, false);
    for (const z of [0.62, -0.62]) {                                                  // landing legs
      add(box(0.14, 0.7, 0.14, TM.dark), -4.35, 0.35, z, false);
    }
    for (const z of [1.2, -1.2]) {                                                    // mudflaps
      add(box(0.08, 0.4, 0.44, TM.dark), -6.0, 0.28, z, false);
    }

    // ---- wheels: 2 steer + 4 drive + 4 trailer
    const axles = [[1.55, 1.12], [-0.35, 1.12], [-1.35, 1.12], [-4.2, 1.12], [-5.15, 1.12]];
    for (const [x, z] of axles) {
      for (const side of [1, -1]) {
        const w = wheel();
        w.position.set(x, 0.44, z * side);
        g.add(w);
        wheels.push(w);
      }
    }

    // contact shadow + headlight pool (cheap, and they ground the rig on the road)
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 3.0),
      new THREE.MeshBasicMaterial({ map: SHADOW_TEX, transparent: true, depthWrite: false, opacity: 0.34 }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(-1.9, 0.05, 0);
    g.add(shadow);
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 1.9),
      new THREE.MeshBasicMaterial({ map: GLOW_TEX, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: 0.13 }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(3.5, 0.055, 0);
    g.add(pool);

    return { g, wheels };
  }

  const ROUTE_LEN = route.getLength();
  const trucks = [
    { ...truck(C.green), u: 0.05, sp: 0.055, lane: 1.15, phase: 0 },
    { ...truck(0x2f6f9e), u: 0.52, sp: 0.045, lane: -1.15, phase: 2.1 },
    { ...truck(0xd8a13a), u: 0.78, sp: 0.05, lane: 1.15, phase: 4.2 },
  ];
  for (const t of trucks) { t.yaw = null; scene.add(t.g); }

  // ---------------------------------------------------------------- dust
  {
    const N = 260, pos = new Float32Array(N * 3);
    const rnd = rng(7);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = -55 + rnd() * 120;
      pos[i * 3 + 1] = 1 + rnd() * 16;
      pos[i * 3 + 2] = -30 + rnd() * 55;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const dust = new THREE.Points(g, new THREE.PointsMaterial({
      color: 0xffffff, size: 0.22, transparent: true, opacity: 0.28, depthWrite: false, sizeAttenuation: true,
    }));
    scene.add(dust);
    scene.userData.dust = dust;
  }

  // ---------------------------------------------------------------- scroll + camera
  const CARDS = [...document.querySelectorAll(".jr-card")];
  const hud = {
    km: document.getElementById("jr-km"),
    t: document.getElementById("jr-t"),
    co2: document.getElementById("jr-co2"),
    mode: document.getElementById("jr-mode"),
    bar: document.getElementById("jr-bar"),
  };
  const MODES = ["WASTE", "QUALITY GATE", "RECOVERY", "RAW MATERIAL"];

  // in-world labels: DOM chips pinned to 3D anchors, projected every frame
  const TAGS = [...document.querySelectorAll(".jr-tag")].map((el) => ({
    el, x: +el.dataset.x, y: +el.dataset.y, z: +el.dataset.z,
  }));

  // live checklist: four rows per section, lighting up as the scroll advances
  const ACT = [
    { title: "New batch being listed", rows: [
      "Photo uploaded from the yard",
      "AI vision: Plastic (PET) 92%",
      "Lab report read: contamination 1.0%",
      "Batch B-0054 published · 21.8 t"] },
    { title: "Quality gate · AI check", rows: [
      "Load B-0054 scanned at the gate",
      "Contamination 1.0% — limit 3.0%",
      "Moisture 1.2% — limit 2.0%",
      "PASS · ReMA/ISRI-based spec"] },
    { title: "Matching & route plan", rows: [
      "NetworkX: 3 compatible suppliers",
      "OR-Tools: cheapest mix chosen",
      "Plan PL-9C2D · 3-stage pathway",
      "Buyer and 2 sellers approved"] },
    { title: "Delivery & passport", rows: [
      "QR passport scanned at the gate",
      "Origin, tonnes and evidence checked",
      "Load accepted · 18.0 t usable",
      "Closed · 27 t CO2e avoided"] },
  ];
  const actBox = document.getElementById("jr-act");
  const actTitle = document.getElementById("jr-act-title");
  const actRows = document.getElementById("jr-act-rows");
  let actIdx = -1;

  function setActivity(idx, local) {
    const a = ACT[Number.isFinite(idx) ? Math.min(3, Math.max(0, idx)) : 0];
    if (!a) return;
    if (idx !== actIdx) {
      actIdx = idx;
      if (actTitle) actTitle.textContent = a.title;
      if (actRows) actRows.innerHTML = a.rows.map((r) => `<li><em>✓</em><span>${r}</span></li>`).join("");
    }
    if (actRows) {
      const shown = Math.min(a.rows.length, Math.floor(Math.max(0, Math.min(1, local || 0)) * (a.rows.length + 0.35)) + 1);
      [...actRows.children].forEach((li, i) => li.classList.toggle("on", i < shown));
    }
  }
  const target = new THREE.Vector3();
  const _dock = new THREE.Vector3(41.5, 1.8, -9.2);
  let p = 0, pSmooth = 0, t0 = performance.now(), last = t0, VW = innerWidth, VH = innerHeight;
  const _v = new THREE.Vector3();

  function progress() {
    const r = section.getBoundingClientRect();
    const total = section.offsetHeight - innerHeight;
    return Math.max(0, Math.min(1, -r.top / Math.max(1, total)));
  }

  function layout() {
    const w = host.clientWidth || innerWidth, h = host.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    VW = w; VH = h;
    const aspect = w / h;
    const d = narrow() ? 20 : 17.5;
    camera.left = -d * aspect; camera.right = d * aspect; camera.top = d; camera.bottom = -d;
    camera.updateProjectionMatrix();
  }

  function frame(now) {
    const raw = (now - last) / 1000;
    const dt = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.05) : 0.016;
    last = now;
    const time = (now - t0) / 1000;

    p = progress();
    if (!Number.isFinite(p)) p = 0;
    pSmooth += (p - pSmooth) * (1 - Math.exp(-7 * dt));   // framerate-independent ease
    if (!Number.isFinite(pSmooth)) pSmooth = 0;

    // camera rides the route at a fixed isometric angle
    const u = 0.02 + pSmooth * 0.96;
    const pt = route.getPointAt(Math.min(0.999, Math.max(0.001, u)));
    const desired = _v.set(pt.x, 1.2, pt.z);
    const endB = Math.max(0, Math.min(1, (pSmooth - 0.74) / 0.26));   // 0 → 1 over the last stretch
    if (endB > 0) desired.lerp(_dock, endB * 0.85);                    // ease onto the loading dock
    target.lerp(desired, 1 - Math.exp(-9 * dt));
    // a very slow handheld drift keeps the frame alive without moving the composition
    camera.position.copy(target).addScaledVector(CAM_DIR, CAM_DIST);
    camera.position.x += Math.sin(time * 0.19) * 0.14;
    camera.position.y += Math.sin(time * 0.15 + 1.1) * 0.09;
    camera.position.z += Math.cos(time * 0.17) * 0.14;
    camera.zoom = 1 + Math.sin(time * 0.18) * 0.006;   // barely-there push-in
    camera.updateProjectionMatrix();
    camera.lookAt(target);
    sun.target.position.copy(target);
    sun.position.copy(target).add(new THREE.Vector3(-28, 46, 26));

    // trucks follow the road; the load near the camera gets a slight lift so it reads
    if (!reduce) {
      for (const t of trucks) {
        t.u = (t.u + t.sp * dt) % 1;
        const q = route.getPointAt(t.u), tg = route.getTangentAt(t.u);
        const nx = -tg.z, nz = tg.x, l = Math.hypot(nx, nz) || 1;
        t.g.position.set(q.x + (nx / l) * t.lane, 0.02 + Math.sin(time * 6.5 + t.phase) * 0.012,
                         q.z + (nz / l) * t.lane);

        // heading eases into the curve instead of snapping, and the body leans through it
        const want = Math.atan2(tg.x, tg.z) - Math.PI / 2;
        if (t.yaw === null) t.yaw = want;
        let d = ((want - t.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        t.yaw += d * Math.min(1, dt * 5);
        t.g.rotation.y = t.yaw;

        const tg2 = route.getTangentAt((t.u + 0.006) % 1);
        let turn = ((Math.atan2(tg2.x, tg2.z) - Math.atan2(tg.x, tg.z) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        t.g.rotation.z = Math.max(-0.045, Math.min(0.045, -turn * 0.9));

        // wheels roll at the right rate for the distance covered
        const spin = (t.sp * ROUTE_LEN) / 0.44 * dt;
        for (const w of t.wheels) w.rotation.z -= spin;
      }
      const dust = scene.userData.dust;
      dust.rotation.y = time * 0.02;
      dust.position.y = Math.sin(time * 0.4) * 0.6;
    }

    // HUD
    const km = Math.round(pSmooth * 42);
    if (hud.km) hud.km.textContent = String(km).padStart(3, "0");
    if (hud.t) hud.t.textContent = (pSmooth * 18).toFixed(1);
    if (hud.co2) hud.co2.textContent = (pSmooth * 27).toFixed(1);
    if (hud.bar) hud.bar.style.transform = `scaleX(${pSmooth})`;
    const idx = Number.isFinite(pSmooth) ? Math.min(3, Math.max(0, Math.floor(pSmooth * 4 + 0.0001))) : 0;
    if (hud.mode) hud.mode.textContent = MODES[idx];
    CARDS.forEach((c, i) => c.classList.toggle("on", i === idx));

    // world labels ride their anchors
    const v = _v;
    TAGS.forEach((tag, ti) => {
      v.set(tag.x, tag.y, tag.z).project(camera);
      const sx = (v.x * 0.5 + 0.5) * VW, sy = (-v.y * 0.5 + 0.5) * VH;
      const dist = Math.hypot(tag.x - target.x, tag.z - target.z);
      // only the top-right corner belongs to the HUD + checklist; lower right is free
      const inPanel = sx > VW - (VW < 1100 ? 60 : 330) && sy < 440;
      const vis = ti === idx && v.z < 1 && sx > 60 && sx < VW - 40 && sy > 80 && sy < VH - 70 && dist < 30 && !inPanel;
      tag.el.style.transform = `translate(-50%,-100%) translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px)`;
      tag.el.style.opacity = vis ? String(Math.min(1, (30 - dist) / 7).toFixed(2)) : "0";
    });

    // only the current section's zone pill is up, so the label always matches the card
    ZONE_SPRITES.forEach((sp, i) => {
      v.copy(sp.userData.pos).project(camera);
      const sx = (v.x * 0.5 + 0.5) * VW;
      const sy = (-v.y * 0.5 + 0.5) * VH;
      const clear = i === idx && v.z < 1 && !(sx > VW - (VW < 1100 ? 70 : 330) && sy < 440);
      sp.visible = clear;
      sp.material.opacity = clear ? 1 : 0;
    });

    // checklist ticks through the current section
    const local = Math.max(0, Math.min(1, pSmooth * 4 - idx));
    setActivity(idx, local);
    if (actBox) actBox.style.opacity = pSmooth > 0.02 && pSmooth < 0.985 ? "1" : "0";

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }

  addEventListener("resize", () => { layout(); });
  layout();
  if (reduce) { p = progress(); pSmooth = p; renderer.render(scene, camera); }
  requestAnimationFrame(frame);

  // pause the loop when the tab is hidden (a demo laptop stays cool on stage)
  document.addEventListener("visibilitychange", () => { last = performance.now(); });
}
