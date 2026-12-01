/* engine.js - Three.js city, buildings, roads, sky, lighting, particles, camera.
   Forward direction in the whole game = -Z. World is recycled around the player (endless road). */
(function () {
  const T = THREE;
  const RW = (window.RW = window.RW || {});
  const $ = (id) => document.getElementById(id);
  RW.$ = $;

  // ---------- small helpers ----------
  RW.rand = (a, b) => a + Math.random() * (b - a);
  RW.rint = (a, b) => Math.floor(RW.rand(a, b + 1));
  RW.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  RW.lerp = (a, b, t) => a + (b - a) * t;
  RW.damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
  RW.pick = (a) => a[Math.floor(Math.random() * a.length)];
  RW.elapsed = () => (RW.plan ? (Date.now() - RW.plan.startEpoch) / 1000 : 0);
  RW.event = (type, extra) => {                       // send event marker to server (used by Shorts cutter)
    try { fetch('/event', { method: 'POST', body: JSON.stringify(Object.assign({ type, t: RW.elapsed() }, extra || {})) }).catch(() => {}); } catch (e) {}
  };
  RW.player = { pos: new T.Vector3(), yaw: 0, v: 0, score: 0, coins: 0, money: 0, clues: 0 };
  RW.at = (o, x, y, z) => { o.position.set(x, y, z); return o; };   // set position on a new mesh and return it
  RW.shadowize = (o, cast, recv) => o.traverse((m) => { if (m.isMesh) { m.castShadow = cast !== false; m.receiveShadow = !!recv; } });

  // ---------- HUD (HTML overlay, crisp text) ----------
  RW.hud = {
    set(id, t) { const e = $(id); if (e) e.textContent = t; },
    html(id, h) { const e = $(id); if (e) e.innerHTML = h; },
    show(id, on) { const e = $(id); if (e) e.style.display = on ? 'block' : 'none'; },
    toast(m, ms) {
      const e = $('toast'); if (!e) return;
      e.textContent = m; e.classList.add('on'); clearTimeout(RW._tt);
      RW._tt = setTimeout(() => e.classList.remove('on'), ms || 2200);
    },
    mission(frac, label, time) {
      const f = $('mfill'); if (f) f.style.width = Math.round(RW.clamp(frac, 0, 1) * 100) + '%';
      this.set('mlabel', label || 'MISSION'); this.set('mtime', time || '');
    }
  };

  // ---------- palettes ----------
  const PAL = {
    day:    { top: '#3f8fe8', mid: '#8fc5f5', bot: '#eaf6ff', fog: '#d6ebff', amb: .5, hemiS: '#bfe0ff', hemiG: '#8a6b4a', hemi: .6, sun: 1.0, sunCol: '#fff6e0', lamp: 0, stars: 0, cloud: '#ffffff', night: false },
    sunset: { top: '#4a3a8a', mid: '#e8708a', bot: '#ffb27a', fog: '#f3b08a', amb: .45, hemiS: '#ffb3a0', hemiG: '#6a4a4a', hemi: .5, sun: .85, sunCol: '#ff9a5a', lamp: .6, stars: 0, cloud: '#ffc2a0', night: false },
    night:  { top: '#050818', mid: '#14183a', bot: '#2a2a5a', fog: '#161a3a', amb: .3, hemiS: '#4a5aa0', hemiG: '#1a1a2a', hemi: .45, sun: .35, sunCol: '#9fb4ff', lamp: 1, stars: 1, cloud: '#2a2f55', night: true }
  };

  function skyTexture(p) {
    const c = document.createElement('canvas'); c.width = 4; c.height = 256;
    const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, p.top); gr.addColorStop(.3, p.mid); gr.addColorStop(.5, p.bot); gr.addColorStop(1, p.bot);
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    return new T.CanvasTexture(c);
  }

  // ---------- init ----------
  RW.initEngine = function (cfg, city) {
    RW.cfg = cfg; RW.city = city;
    RW.low = cfg.graphics === 'low';
    RW.fx = {
      shadows: cfg.shadows === 'on' && !RW.low,
      particles: cfg.particles === 'on' && !RW.low,
      headlight: cfg.headlight === 'on' && !RW.low,
      tex: cfg.canvas_textures !== 'off'
    };
    const r = (RW.renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' }));
    r.setPixelRatio(1); r.setSize(1280, 720, false);
    r.shadowMap.enabled = RW.fx.shadows; r.shadowMap.type = T.PCFSoftShadowMap;
    RW.scale = 1;
    RW.setScale = (f) => { RW.scale = f; r.setSize(Math.round(1280 * f), Math.round(720 * f), false); };

    const scene = (RW.scene = new T.Scene());
    scene.fog = new T.Fog('#d6ebff', 70, 340);
    const cam = (RW.camera = new T.PerspectiveCamera(60, 16 / 9, 0.1, 1500));
    scene.add(cam);

    // lights: ambient + hemisphere + sun(directional with shadows)
    RW.amb = new T.AmbientLight('#ffffff', .5); scene.add(RW.amb);
    RW.hemi = new T.HemisphereLight('#bfe0ff', '#8a6b4a', .6); scene.add(RW.hemi);
    const sun = (RW.sun = new T.DirectionalLight('#fff6e0', 1)); scene.add(sun, sun.target);
    if (RW.fx.shadows) {
      sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.0006;
      const sc = sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 260;
    }

    // sky dome + stars + sun/moon + clouds
    RW.sky = new T.Mesh(new T.SphereGeometry(900, 16, 12), new T.MeshBasicMaterial({ side: T.BackSide, fog: false, depthWrite: false }));
    RW.sky.renderOrder = -10; scene.add(RW.sky);
    const sp = new Float32Array(250 * 3);
    for (let i = 0; i < 250; i++) { const a = Math.random() * 6.283, e = Math.random() * 1.3 + .1; sp[i * 3] = Math.cos(a) * Math.cos(e) * 800; sp[i * 3 + 1] = Math.sin(e) * 800; sp[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 800; }
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(sp, 3));
    RW.stars = new T.Points(sg, new T.PointsMaterial({ color: '#ffffff', size: 2, sizeAttenuation: false, fog: false })); RW.stars.frustumCulled = false; scene.add(RW.stars);
    RW.sunMesh = new T.Mesh(new T.SphereGeometry(32, 12, 8), new T.MeshBasicMaterial({ color: '#fff3c0', fog: false })); scene.add(RW.sunMesh);
    RW.cloudMat = new T.MeshBasicMaterial({ color: '#ffffff', fog: false, transparent: true, opacity: .88 });
    RW.clouds = [];
    for (let i = 0; i < 12; i++) {
      const c = new T.Group();
      for (let k = 0; k < 3; k++) { const m = new T.Mesh(new T.SphereGeometry(RW.rand(10, 18), 7, 5), RW.cloudMat); m.scale.y = .4; m.position.set(k * 14 - 14, RW.rand(-2, 2), RW.rand(-4, 4)); c.add(m); }
      c.position.set(RW.rand(-260, 260), RW.rand(60, 95), -RW.rand(0, 700)); scene.add(c); RW.clouds.push(c);
    }

    buildWorld(city);
    RW.world.setMode('city');
    initFX();
    RW.rainOn = false;
    RW.applyPalette(city.time || 'day');
  };

  // ---------- palette switching (day / sunset / night) ----------
  RW.applyPalette = function (name) {
    const city = RW.city, p = Object.assign({}, PAL[name] || PAL.day, (city.pal && city.pal[name]) || {});
    RW.mode = name; RW.pal = p;
    const sc = RW.scene;
    sc.fog.color.set(p.fog); sc.fog.near = RW.rainOn ? 40 : 70; sc.fog.far = RW.rainOn ? 190 : (p.fogFar || 340);
    RW.renderer.setClearColor(p.fog);
    RW.amb.intensity = p.amb; RW.hemi.color.set(p.hemiS); RW.hemi.groundColor.set(p.hemiG); RW.hemi.intensity = p.hemi;
    RW.sun.color.set(p.sunCol); RW.sun.intensity = p.sun;
    const d = (name === 'night' ? [-.3, .6, -.6] : city.sunDir || [.4, .7, -.5]);
    RW.sunDir = new T.Vector3(d[0], d[1], d[2]).normalize();
    if (RW.sky.material.map) RW.sky.material.map.dispose();
    RW.sky.material.map = skyTexture(p); RW.sky.material.needsUpdate = true;
    RW.stars.visible = p.stars > 0;
    RW.sunMesh.material.color.set(name === 'night' ? '#dfe6ff' : p.sunCol); RW.sunMesh.scale.setScalar(name === 'night' ? .6 : 1);
    RW.cloudMat.color.set(p.cloud);
    RW.world.setLamps(p.lamp);
    RW.night = !!p.night;
    if (RW.onPalette) RW.onPalette(name);
  };
  RW.toggleNight = () => RW.applyPalette(RW.mode === 'night' ? (RW.city.time === 'night' ? 'day' : RW.city.time || 'day') : 'night');
  RW.setRain = (on) => { RW.rainOn = on; if (RW.rain) RW.rain.visible = on && RW.fx.particles; RW.applyPalette(RW.mode); if (RW.sfx) RW.sfx.rain(on); };

  // ---------- model builders ----------
  const lam = (c, o) => new T.MeshLambertMaterial(Object.assign({ color: c }, o || {}));
  const box = (w, h, d, m, x, y, z) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x || 0, y || 0, z || 0); return o; };
  const cyl = (rt, rb, h, seg, m, x, y, z) => { const o = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x || 0, y || 0, z || 0); return o; };
  const sph = (r, m, x, y, z, sw, sh) => { const o = new T.Mesh(new T.SphereGeometry(r, sw || 7, sh || 6), m); o.position.set(x || 0, y || 0, z || 0); return o; };

  RW.makeCar = function (color) {
    const g = new T.Group(), body = lam(color), glass = lam('#1c2733'), black = lam('#111');
    g.add(box(1.9, .7, 4.2, body, 0, .65, 0));
    g.add(box(1.6, .62, 2.1, glass, 0, 1.3, .25));
    for (const sx of [-1, 1]) for (const sz of [-1.35, 1.35]) { const w = cyl(.36, .36, .25, 10, black, sx * .95, .36, sz); w.rotation.z = Math.PI / 2; g.add(w); }
    const hl = new T.MeshBasicMaterial({ color: '#fff6c0' }), tl = new T.MeshBasicMaterial({ color: '#ff2a2a' });
    g.add(box(.4, .15, .08, hl, -.65, .75, -2.12), box(.4, .15, .08, hl, .65, .75, -2.12), box(.4, .15, .08, tl, -.65, .75, 2.12), box(.4, .15, .08, tl, .65, .75, 2.12));
    RW.shadowize(g, true, false);
    g.userData.hw = 1.0; g.userData.hl = 2.2;
    return g;
  };

  const BIKES = {
    hero:   { c: '#c0392b', tank: '#e74c3c' },
    pulsar: { c: '#1b1b1f', tank: '#1e4fd0' },
    ninja:  { c: '#18a33a', tank: '#2ecc40', fat: 1.15 },
    r15:    { c: '#1b2a8a', tank: '#2a54ff', fat: 1.05 },
    vespa:  { c: '#f2e6c9', tank: '#f2e6c9', scoot: true },
    harley: { c: '#1a1a1a', tank: '#2b2b2b', chrome: true, fat: 1.3 }
  };
  RW.makeBike = function (key) {
    const B = BIKES[key] || BIKES.hero, g = new T.Group();
    const body = lam(B.c), tank = lam(B.tank), dark = lam('#111'), seat = lam('#1a1410'), chrome = new T.MeshLambertMaterial({ color: '#b8bcc4' });
    const tireTex = RW.fx && RW.fx.tex ? RW.tex.tire() : null;
    const tireSide = new T.MeshLambertMaterial(tireTex ? { map: tireTex } : { color: '#151515' });
    function wheel() {
      const w = new T.Group(), t = new T.Mesh(new T.CylinderGeometry(.38, .38, .14, 16), [tireSide, dark, dark]);
      t.rotation.z = Math.PI / 2; w.add(t);
      for (let k = 0; k < 3; k++) { const s = box(.05, .68, .04, chrome); s.rotation.x = k * Math.PI / 3; w.add(s); }
      return w;
    }
    const f = B.fat || 1;
    g.add(box(.28 * f, .35, 1.4, body, 0, .75, .05));
    g.add(box(.36 * f, .28, .7, tank, 0, 1.05, -.25));
    g.add(box(.3, .12, .65, seat, 0, .98, .5));
    const fork = cyl(.04, .04, .85, 6, chrome, 0, .62, -.92); fork.rotation.x = -.25; g.add(fork);
    g.add(box(.8, .06, .06, dark, 0, 1.18, -.8));
    g.add(box(.2, .2, .1, new T.MeshBasicMaterial({ color: '#fff6c0' }), 0, .98, -1.02));
    g.add(box(.14, .08, .06, new T.MeshBasicMaterial({ color: '#ff2a2a' }), 0, .95, 1.0));
    const ex = cyl(.06 * f, .06 * f, .8, 8, B.chrome ? chrome : dark, .22, .4, .55); ex.rotation.x = Math.PI / 2; g.add(ex);
    if (B.scoot) { g.add(box(.5, .9, .12, body, 0, .75, -.8)); g.add(box(.5, .45, 1.2, body, 0, .55, .3)); }
    if (B.chrome) { g.add(sph(.22, chrome, 0, .55, .0)); }
    const wf = wheel(), wr = wheel(); wf.position.set(0, .38, -1.0); wr.position.set(0, .38, .95); g.add(wf, wr);
    g.userData.wheels = [wf, wr];
    g.userData.exhaust = new T.Vector3(.22, .4, 1.0);
    const sl = new T.SpotLight('#fff1c7', 0, 30, .5, .4, 1);        // headlight lights the road ahead
    sl.position.set(0, .95, -1.0); const tg = new T.Object3D(); tg.position.set(0, .3, -14); g.add(sl, tg); sl.target = tg;
    g.userData.headlight = sl;
    RW.shadowize(g, true, false);
    return g;
  };

  // ---------- world (city layers) ----------
  const L = 480;                 // recycle window length
  function buildWorld(city) {
    const scene = RW.scene, G = new T.Group(); scene.add(G);
    const tm = (fn, fb, rep) => { const m = new T.MeshLambertMaterial(RW.fx.tex ? { map: fn() } : { color: fb }); if (m.map && rep) m.map.repeat.set(rep[0], rep[1]); return m; };
    const key = city.key, st = RW.tex.ST[key] || RW.tex.ST.dhaka, bldX = city.bldX || 14;
    const groups = [], inst = [], lamps = [], dyn = {};

    // ground / road / sidewalks (follow the player, snapped to texture size so nothing slides)
    const gType = city.ground || 'concrete';
    const gMat = tm(() => RW.tex[gType](), '#6a7a5a', [25, 35]);
    const ground = new T.Mesh(new T.PlaneGeometry(500, 700), gMat); ground.rotation.x = -Math.PI / 2; ground.position.y = -.02; ground.receiveShadow = true; G.add(ground);
    const road = new T.Mesh(new T.PlaneGeometry(14, 600), tm(() => RW.tex.road(), '#2e2f33', [1, 25])); road.rotation.x = -Math.PI / 2; road.position.y = .03; road.receiveShadow = true; G.add(road);
    const swMat = tm(() => RW.tex.paving(), '#9b9b9b', [.5, 100]);
    const swL = new T.Mesh(new T.BoxGeometry(3, .3, 600), swMat), swR = swL.clone(); swL.position.set(-8.5, .15, 0); swR.position.set(8.5, .15, 0);
    swL.receiveShadow = swR.receiveShadow = true; G.add(swL, swR);

    // buildings: 3 height classes, InstancedMesh, windows live in the texture (few polygons)
    const CLS = [{ h: 10, rows: 4 }, { h: 18, rows: 7 }, { h: 30, rows: 11 }], W = city.bldW || [.3, .4, .3], per = 45;
    const meshes = CLS.map((c, i) => {
      const facade = tm(() => RW.tex.building(key, c.rows, 4, 7 + i), st.base), roof = tm(() => RW.tex.roof(st.roof), st.roof);
      const geo = new T.BoxGeometry(10, c.h, 10); geo.translate(0, c.h / 2, 0);
      const m = new T.InstancedMesh(geo, [facade, facade, roof, roof, facade, facade], per * 2);
      m.frustumCulled = false; m.castShadow = RW.fx.shadows; m.receiveShadow = false; G.add(m); return m;
    });
    const stripMesh = st.neon ? new T.InstancedMesh(new T.BoxGeometry(.3, 1, .3), new T.MeshBasicMaterial({ color: '#ffffff' }), per * 2) : null;
    let stripN = 0;
    if (stripMesh) { stripMesh.frustumCulled = false; G.add(stripMesh); }
    const cnt = [0, 0, 0], bData = [], dummy = new T.Object3D(), col = new T.Color();
    for (const side of [-1, 1]) {
      for (let k = 0; k < per; k++) {
        if (Math.random() > (city.bldDensity == null ? 1 : city.bldDensity)) continue;
        const rr = Math.random(), ci = rr < W[0] ? 0 : rr < W[0] + W[1] ? 1 : 2;
        const d = { side, ci, mesh: meshes[ci], idx: cnt[ci]++, sx: RW.rand(.8, 1.3), sy: RW.rand(.85, 1.25), sz: RW.rand(.7, .92), dz: -(k + .5) * (L / per), z: 0, x: 0 };
        d.mesh.setColorAt(d.idx, col.setHSL(Math.random(), .12, .75 + Math.random() * .25));
        if (stripMesh && ci > 0) { d.strip = stripN++; stripMesh.setColorAt(d.strip, col.set(Math.random() < .5 ? '#ff3df0' : '#2fd8ff')); }
        bData.push(d);
      }
    }
    meshes.forEach((m, i) => { m.count = cnt[i]; if (m.instanceColor) m.instanceColor.needsUpdate = true; });
    if (stripMesh) stripMesh.count = stripN;
    if (stripMesh && stripMesh.instanceColor) stripMesh.instanceColor.needsUpdate = true;
    function placeB(d) {
      d.x = d.side * (bldX + 5 * d.sx + (d.jit = d.jit == null ? RW.rand(0, 2) : d.jit));
      dummy.position.set(d.x, 0, d.z); dummy.scale.set(d.sx, d.sy, d.sz); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); d.mesh.setMatrixAt(d.idx, dummy.matrix);
      if (d.strip !== undefined) {
        dummy.position.set(d.x - d.side * 5 * d.sx, CLS[d.ci].h * d.sy / 2, d.z + 4.4 * d.sz); dummy.scale.set(1, CLS[d.ci].h * d.sy, 1); dummy.updateMatrix(); stripMesh.setMatrixAt(d.strip, dummy.matrix);
      }
    }

    // trees (pine = 3 cones, palm = 6 leaves + coconuts, normal = 3 spheres, bush clusters)
    const leafCols = city.leaf || ['#2f7d32', '#3c8f3a', '#2a6f30'];
    const trunk = lam('#6b4a2e'), pineM = [lam('#1f5a2a'), lam('#246b30'), lam('#2b7a37')], leafM = leafCols.map((c) => lam(c)), palmM = lam('#3f9a3a'), cocoM = lam('#5a3a1a');
    function tree(kind) {
      const g = new T.Group();
      if (kind === 'pine') {
        g.add(cyl(.15, .22, 1.8, 6, trunk, 0, .9, 0));
        [[1.6, 2.2, 2.2], [1.25, 1.9, 3.4], [.9, 1.6, 4.5]].forEach((c, i) => g.add(cyl(0, c[0], c[1], 7, pineM[i], 0, c[2], 0)));
      } else if (kind === 'palm') {
        const tr = cyl(.18, .28, 6, 6, trunk, 0, 3, 0); tr.rotation.z = .12; g.add(tr);
        const top = new T.Group(); top.position.set(-.72, 5.96, 0); g.add(top);
        for (let k = 0; k < 6; k++) { const arm = new T.Group(); arm.rotation.y = k * Math.PI / 3; const lf = box(.55, .08, 3.2, palmM, 0, 0, 1.6); lf.rotation.x = .5; arm.add(lf); top.add(arm); }
        top.add(sph(.22, cocoM, .2, -.3, .2, 6, 5), sph(.22, cocoM, -.2, -.3, -.15, 6, 5));
      } else if (kind === 'bush') {
        for (let k = 0; k < 4; k++) g.add(sph(RW.rand(.4, .65), RW.pick(leafM), RW.rand(-.5, .5), .45, RW.rand(-.5, .5), 6, 5));
      } else {
        g.add(cyl(.2, .28, 2.2, 6, trunk, 0, 1.1, 0));
        g.add(sph(1.2, leafM[0], 0, 3, 0), sph(.95, RW.pick(leafM), .7, 2.6, .3), sph(.95, RW.pick(leafM), -.6, 2.7, -.3));
      }
      RW.shadowize(g, true, false); return g;
    }
    const addG = (o, dz, jit) => { G.add(o); groups.push({ o, dz, jit }); };
    const kinds = city.trees || ['normal'];
    for (let i = 0; i < 44; i++) { const side = i % 2 ? 1 : -1, jit = () => side * RW.rand(10.4, 12.4), o = tree(RW.pick(kinds)); o.position.x = jit(); addG(o, -(i / 44) * L - RW.rand(0, 8), jit); }

    // street lamps (glowing bulb; only 5 nearest get a PointLight - performance)
    const bulb = new T.MeshBasicMaterial({ color: '#8a8a8a' }), pole = lam('#2a2a2e');
    for (let i = 0; i < 30; i++) {
      const side = i % 2 ? 1 : -1, g = new T.Group();
      g.add(cyl(.08, .1, 6, 6, pole, 0, 3, 0), box(.9, .08, .08, pole, -side * .4, 6, 0), sph(.2, bulb, -side * .8, 5.95, 0, 6, 5));
      g.position.set(side * 7.4, 0, 0); g.userData.bulbY = 6; addG(g, -(i >> 1) * (L / 15) - 2, null); lamps.push(g);
    }
    const lampLights = [];
    for (let i = 0; i < 5; i++) { const pl = new T.PointLight('#ffd9a0', 0, 28, 2); pl.visible = false; scene.add(pl); lampLights.push(pl); }

    // street props: cones, barriers, fences, benches
    const orange = lam('#ff7a1a'), white = lam('#f4f4f4'), red = lam('#c8312b'), wood = lam('#7a5a3a');
    function prop(k) {
      const g = new T.Group();
      if (k === 0) { g.add(cyl(.02, .25, .7, 8, orange, 0, .35, 0), cyl(.13, .17, .12, 8, white, 0, .3, 0)); }
      else if (k === 1) { g.add(box(1.6, .4, .15, white, 0, .55, 0), box(1.6, .15, .16, red, 0, .55, 0), box(.1, .5, .1, wood, -.7, .25, 0), box(.1, .5, .1, wood, .7, .25, 0)); }
      else if (k === 2) { for (let i = 0; i < 4; i++) g.add(box(.08, 1, .08, wood, i * .8, .5, 0)); g.add(box(2.4, .08, .05, wood, 1.2, .8, 0), box(2.4, .08, .05, wood, 1.2, .4, 0)); }
      else { g.add(box(1.4, .1, .45, wood, 0, .5, 0), box(1.4, .45, .08, wood, 0, .8, -.2), box(.1, .5, .4, pole, -.6, .25, 0), box(.1, .5, .4, pole, .6, .25, 0)); }
      RW.shadowize(g, true, false); return g;
    }
    for (let i = 0; i < 26; i++) { const side = i % 2 ? 1 : -1, jit = () => side * RW.rand(7.6, 9.4), o = prop(i % 4); o.position.x = jit(); o.rotation.y = Math.PI / 2 * (i % 2); addG(o, -RW.rand(0, L), jit); }

    // billboards / neon signs on poles
    const sg = city.signs;
    if (sg) {
      for (let i = 0; i < (sg.n || 8); i++) {
        const side = i % 2 ? 1 : -1, c = sg.colors[i % sg.colors.length], g = new T.Group();
        const tx = RW.fx.tex ? RW.tex.sign(sg.texts[i % sg.texts.length], c) : null;
        g.add(new T.Mesh(new T.PlaneGeometry(5.6, 1.4), new T.MeshBasicMaterial(tx ? { map: tx } : { color: c })));
        const back = box(5.9, 1.7, .1, new T.MeshBasicMaterial({ color: c }), 0, 0, -.07); g.add(back);
        g.add(box(.15, 5, .15, pole, 0, -3.4, -.1));
        g.position.set(side * 13, 6.4, 0); g.rotation.y = -side * Math.PI / 2; addG(g, -(i / (sg.n || 8)) * L - RW.rand(0, 20), null);
      }
    }

    // city extras
    const ex = city.extras || [];
    if (ex.includes('tea')) {                                   // Sylhet tea garden: rows of small bushes
      const bm = new T.InstancedMesh(new T.SphereGeometry(.7, 6, 4), lam('#2f8f3a'), 1500); bm.frustumCulled = false; bm.count = 0; G.add(bm);
      const tdata = [];
      for (const side of [-1, 1]) for (let row = 0; row < 5; row++) for (let z = 0; z < L; z += 3.5) tdata.push({ idx: bm.count++, x: side * (17 + row * 3.2), dz: -z, z: 0 });
      inst.push({ mesh: bm, data: tdata, place(d) { dummy.position.set(d.x, .4, d.z); dummy.scale.set(1.2, .6, 1.2); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); bm.setMatrixAt(d.idx, dummy.matrix); } });
    }
    if (ex.includes('hills') || ex.includes('dunes')) {         // flattened spheres = hills / dunes
      const hm = lam(ex.includes('dunes') ? '#dcb870' : '#3a8a3a'), n = ex.includes('dunes') ? 12 : 10;
      for (let i = 0; i < n; i++) { const side = i % 2 ? 1 : -1, R = RW.rand(22, 34), h = sph(R, hm, 0, 0, 0, 10, 6); h.scale.y = ex.includes('dunes') ? .28 : .3; const jit = () => side * RW.rand(52, 90); h.position.x = jit(); addG(h, -(i / n) * L, jit); }
    }
    if (ex.includes('cactus')) {
      const cm = lam('#3f7a3a');
      for (let i = 0; i < 12; i++) { const side = i % 2 ? 1 : -1, g = new T.Group(); g.add(cyl(.25, .3, 2.4, 7, cm, 0, 1.2, 0), cyl(.15, .15, .9, 6, cm, .5, 1.6, 0), cyl(.15, .15, .7, 6, cm, -.5, 1.3, 0)); const jit = () => side * RW.rand(14, 34); g.position.x = jit(); RW.shadowize(g, true, false); addG(g, -RW.rand(0, L), jit); }
    }
    if (ex.includes('eiffel')) {                                // low-poly Eiffel tower, far away
      const e = new T.Group(), m = lam('#6b4a2e');
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const leg = box(1.2, 26, 1.2, m, sx * 5.5, 12.5, sz * 5.5); leg.rotation.z = sx * .2; leg.rotation.x = -sz * .2; e.add(leg); }
      e.add(box(14, 1.2, 14, m, 0, 14, 0), box(8, 1.2, 8, m, 0, 26, 0), cyl(.8, 2.2, 12, 4, m, 0, 32, 0), cyl(.05, .35, 9, 4, m, 0, 42, 0));
      e.scale.setScalar(2.4); RW.shadowize(e, false, false); scene.add(e); dyn.eiffel = e;
    }

    RW.world = {
      G, groups, inst, lamps, lampLights, bData, meshes, stripMesh, ground, road, swL, swR, dyn, modes: {}, _lt: 0,
      reset(pz) {
        const top = pz + 30;
        for (const g of groups) g.o.position.z = top + g.dz;
        for (const d of bData) { d.z = top + d.dz; placeB(d); }
        for (const i of inst) { for (const d of i.data) { d.z = top + d.dz; i.place(d); } i.mesh.instanceMatrix.needsUpdate = true; }
        meshes.forEach((m) => (m.instanceMatrix.needsUpdate = true)); if (stripMesh) stripMesh.instanceMatrix.needsUpdate = true;
      },
      update(pz, dt) {
        const lim = pz + 30;
        for (const g of groups) if (g.o.position.z > lim) { g.o.position.z -= L; if (g.jit) g.o.position.x = g.jit(); }
        let dirty = false;
        for (const d of bData) if (d.z > lim) { d.z -= L; d.jit = null; placeB(d); dirty = true; }
        if (dirty) { meshes.forEach((m) => (m.instanceMatrix.needsUpdate = true)); if (stripMesh) stripMesh.instanceMatrix.needsUpdate = true; }
        for (const i of inst) { let dd = false; for (const d of i.data) if (d.z > lim) { d.z -= L; i.place(d); dd = true; } if (dd) i.mesh.instanceMatrix.needsUpdate = true; }
        ground.position.z = Math.round((pz - 250) / 20) * 20;
        road.position.z = swL.position.z = swR.position.z = Math.round((pz - 240) / 24) * 24;
        if (dyn.eiffel) dyn.eiffel.position.set(-95, 0, pz - 320);
        // 5 nearest lamps get real lights
        this._lt -= dt; if (this._lt <= 0) {
          this._lt = .3;
          const near = lamps.filter((l) => l.position.z < pz + 12).sort((a, b) => Math.abs(a.position.z - pz) - Math.abs(b.position.z - pz)).slice(0, 5);
          lampLights.forEach((pl, i) => { if (near[i]) pl.position.set(near[i].position.x * .9, 6, near[i].position.z); });
        }
      },
      setLamps(v) {
        bulb.color.set(v > 0 ? '#fff2b0' : '#8a8a8a');
        lampLights.forEach((pl) => { pl.intensity = 1.4 * v; pl.visible = v > 0 && !RW.low && RW.fx.headlight !== false; });
      },
      setMode(m) {
        RW.worldMode = m; G.visible = m === 'city';
        for (const k in this.modes) this.modes[k].visible = k === m;
        if (dyn.eiffel) dyn.eiffel.visible = m === 'city';
        lampLights.forEach((pl) => { if (m !== 'city') pl.visible = false; });
        if (m === 'city') this.setLamps(RW.pal ? RW.pal.lamp : 0);
      }
    };
    // initial layout (reset handles groups + instanced data)
    RW.world.reset(0);
  }

  // ---------- traffic ----------
  RW.traffic = {
    cars: [], dir: -1, lanes: [-3.5, 0, 3.5],
    init(n, colors, dir) {
      this.cars.forEach((c) => RW.scene.remove(c)); this.cars = []; this.dir = dir || -1;
      for (let i = 0; i < n; i++) { const c = RW.makeCar(colors[i % colors.length]); c.userData.lane = 0; c.userData.v = 10; RW.scene.add(c); this.cars.push(c); }
      this.reset(RW.player.pos.z);
    },
    reset(pz) { this.cars.forEach((c) => this.spawn(c, pz, true)); },
    spawn(car, pz, initial) {
      let lane, z, tries = 0, ok;
      do {
        lane = RW.pick(this.lanes); z = pz - (initial ? RW.rand(60, 380) : RW.rand(160, 380));
        ok = this.cars.every((o) => o === car || o.userData.lane !== lane || Math.abs(o.position.z - z) > 30);
      } while (!ok && ++tries < 12);
      car.userData.lane = lane; car.userData.v = this.dir < 0 ? RW.rand(7, 12) : RW.rand(12, 18);
      car.position.set(lane, 0, z); car.rotation.y = this.dir < 0 ? 0 : Math.PI; car.visible = true;
    },
    update(dt, pz) {
      for (const c of this.cars) { c.position.z += this.dir * c.userData.v * dt; if (c.position.z > pz + 25) this.spawn(c, pz, false); }
    },
    hide() { this.cars.forEach((c) => (c.visible = false)); }
  };

  // ---------- particles / weather ----------
  function initFX() {
    const cam = RW.camera, F = (RW.fxs = {});
    const mkPts = (n, mat) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); const p = new T.Points(g, mat); p.frustumCulled = false; return p; };
    // rain
    F.rain = RW.rain = mkPts(500, new T.PointsMaterial({ color: '#b8c8e0', size: 2, sizeAttenuation: false, transparent: true, opacity: .7 }));
    const rp = F.rain.geometry.attributes.position.array;
    for (let i = 0; i < 500; i++) { rp[i * 3] = RW.rand(-20, 20); rp[i * 3 + 1] = RW.rand(-10, 12); rp[i * 3 + 2] = -RW.rand(2, 35); }
    F.rain.visible = false; cam.add(F.rain);
    // speed lines (camera space)
    const lg = new T.BufferGeometry(), lp = new Float32Array(50 * 6);
    F.lineData = [];
    for (let i = 0; i < 50; i++) { const a = Math.random() * 6.283, r = RW.rand(2.4, 7); F.lineData.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * .6, z: -RW.rand(2, 35) }); }
    lg.setAttribute('position', new T.BufferAttribute(lp, 3));
    F.lines = new T.LineSegments(lg, new T.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0 })); F.lines.frustumCulled = false; F.lines.visible = false; cam.add(F.lines);
    // confetti (colored points)
    const cg = new T.BufferGeometry(); cg.setAttribute('position', new T.BufferAttribute(new Float32Array(100 * 3), 3));
    const cc = new Float32Array(100 * 3), colr = new T.Color();
    for (let i = 0; i < 100; i++) { colr.setHSL(Math.random(), 1, .6); cc[i * 3] = colr.r; cc[i * 3 + 1] = colr.g; cc[i * 3 + 2] = colr.b; }
    cg.setAttribute('color', new T.BufferAttribute(cc, 3));
    F.conf = new T.Points(cg, new T.PointsMaterial({ size: 6, sizeAttenuation: false, vertexColors: true })); F.conf.frustumCulled = false; F.conf.visible = false; F.confT = 0; cam.add(F.conf);
    // exhaust smoke sprites
    const pt = RW.fx.tex ? RW.tex.puff() : null; F.smoke = []; F.smokeT = 0;
    for (let i = 0; i < 14; i++) { const s = new T.Sprite(new T.SpriteMaterial({ map: pt, color: '#cfcfcf', transparent: true, opacity: 0, depthWrite: false })); s.visible = false; s.userData.life = 0; RW.scene.add(s); F.smoke.push(s); }
    // headlight dust
    F.dust = mkPts(40, new T.PointsMaterial({ color: '#fff6d8', size: 2, sizeAttenuation: false, transparent: true, opacity: .55 })); F.dust.visible = false;
    const dp = F.dust.geometry.attributes.position.array;
    for (let i = 0; i < 40; i++) { const z = -RW.rand(2, 22); dp[i * 3] = RW.rand(-1, 1) * (-z) * .25; dp[i * 3 + 1] = RW.rand(.2, 1.6); dp[i * 3 + 2] = z; }
    // crash / muzzle flash light
    F.flash = new T.PointLight('#ff8a3a', 0, 18, 2); F.flashT = 0; RW.scene.add(F.flash);
  }
  RW.fx_ = {
    confetti() { if (!RW.fx.particles) return; const F = RW.fxs; F.confT = 4; F.conf.visible = true; const p = F.conf.geometry.attributes.position.array; for (let i = 0; i < 100; i++) { p[i * 3] = RW.rand(-7, 7); p[i * 3 + 1] = RW.rand(3, 9); p[i * 3 + 2] = -RW.rand(8, 24); } },
    crash(pos) { const F = RW.fxs; F.flash.position.set(pos.x, 1.5, pos.z); F.flashT = .2; RW.cam.shake = 1.0; },
    smoke(world) { if (!RW.fx.particles) return; const F = RW.fxs; for (const s of F.smoke) if (s.userData.life <= 0) { s.position.copy(world); s.userData.life = .9; s.scale.setScalar(.3); s.visible = true; break; } },
    dustOn(parent, on) { const d = RW.fxs.dust; if (parent && d.parent !== parent) parent.add(d); d.visible = !!on && RW.fx.particles; }
  };

  // ---------- camera ----------
  RW.cam = { shake: 0, lean: 0, ready: false, base: new T.Vector3(), tmp: new T.Vector3(), look: new T.Vector3(), fov: 60 };
  RW.follow = function (dt, pos, yaw, speed, turn, o) {
    o = o || {}; const C = RW.cam, off = o.off || [0, 3, 7], lk = o.look || [0, 1.3, -8], c = Math.cos(yaw), s = Math.sin(yaw);
    const rot = (v) => [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c], a = rot(off), b = rot(lk);
    C.tmp.set(pos.x + a[0], pos.y + a[1], pos.z + a[2]);
    if (!C.ready || o.snap) { C.base.copy(C.tmp); C.ready = true; } else C.base.lerp(C.tmp, 1 - Math.exp(-(o.k || 5) * dt));
    RW.camera.position.copy(C.base);
    if (C.shake > 0) { RW.camera.position.x += (Math.random() - .5) * C.shake * .6; RW.camera.position.y += (Math.random() - .5) * C.shake * .4; C.shake = Math.max(0, C.shake - dt * 3); }
    C.look.set(pos.x + b[0], pos.y + b[1], pos.z + b[2]); RW.camera.lookAt(C.look);
    C.lean = RW.damp(C.lean, -turn * .05, 4, dt); RW.camera.rotateZ(C.lean);
    const tf = 60 + RW.clamp(speed / 160, 0, 1) * 15; C.fov = RW.damp(C.fov, tf, 3, dt);   // FOV grows with speed
    if (Math.abs(RW.camera.fov - C.fov) > .05) { RW.camera.fov = C.fov; RW.camera.updateProjectionMatrix(); }
  };

  // ---------- per-frame environment update ----------
  RW.updateEnv = function (dt) {
    const P = RW.player, cam = RW.camera, F = RW.fxs, t = performance.now() / 1000;
    if (RW.worldMode === 'city') { RW.world.update(P.pos.z, dt); RW.traffic.update(dt, P.pos.z); }
    RW.sky.position.copy(cam.position); RW.stars.position.copy(cam.position);
    RW.sunMesh.position.copy(cam.position).addScaledVector(RW.sunDir, 700);
    RW.sun.position.set(Math.round(P.pos.x) + RW.sunDir.x * 100, RW.sunDir.y * 100, Math.round(P.pos.z) + RW.sunDir.z * 100);
    RW.sun.target.position.set(Math.round(P.pos.x), 0, Math.round(P.pos.z));
    for (const c of RW.clouds) { c.position.x += 1.2 * dt; if (c.position.x > 280) c.position.x = -280; if (c.position.z > P.pos.z + 100) c.position.z -= 800; if (c.position.z < P.pos.z - 700) c.position.z += 800; }
    if (!RW.fx.particles) return;
    if (RW.rainOn) { const p = F.rain.geometry.attributes.position.array; for (let i = 0; i < 500; i++) { p[i * 3 + 1] -= 30 * dt; if (p[i * 3 + 1] < -10) p[i * 3 + 1] = 12; } F.rain.geometry.attributes.position.needsUpdate = true; }
    const sp = P.v;                                                 // speed lines when faster than 80
    F.lines.visible = sp > 80 && RW.worldMode === 'city';
    if (F.lines.visible) {
      F.lines.material.opacity = RW.clamp((sp - 80) / 70, 0, .7) * .8; const a = F.lines.geometry.attributes.position.array;
      F.lineData.forEach((d, i) => { d.z += sp * .5 * dt; if (d.z > -1.5) d.z = -35; a[i * 6] = d.x; a[i * 6 + 1] = d.y; a[i * 6 + 2] = d.z; a[i * 6 + 3] = d.x; a[i * 6 + 4] = d.y; a[i * 6 + 5] = d.z - 2.5; });
      F.lines.geometry.attributes.position.needsUpdate = true;
    }
    if (F.confT > 0) { F.confT -= dt; const p = F.conf.geometry.attributes.position.array; for (let i = 0; i < 100; i++) { p[i * 3 + 1] -= (3 + (i % 3)) * dt; p[i * 3] += Math.sin(t * 2 + i) * dt; } F.conf.geometry.attributes.position.needsUpdate = true; if (F.confT <= 0) F.conf.visible = false; }
    for (const s of F.smoke) if (s.userData.life > 0) { s.userData.life -= dt; s.position.y += 1.1 * dt; s.scale.addScalar(dt * 1.4); s.material.opacity = Math.max(0, s.userData.life) * .5; if (s.userData.life <= 0) s.visible = false; }
    if (F.dust.visible) { const p = F.dust.geometry.attributes.position.array; for (let i = 0; i < 40; i++) { p[i * 3] += Math.sin(t + i) * .3 * dt; p[i * 3 + 1] += Math.cos(t * .7 + i) * .15 * dt; } F.dust.geometry.attributes.position.needsUpdate = true; }
    if (F.flashT > 0) { F.flashT -= dt; F.flash.intensity = 4; } else F.flash.intensity = 0;
  };

  RW.render = () => RW.renderer.render(RW.scene, RW.camera);
})();
