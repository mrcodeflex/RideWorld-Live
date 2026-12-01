/* games/treasure.js - Game 5: Treasure Hunt. Avatar walks, follows the map, finds 3 clues, opens the treasure box.
   Chat: !left !right !open !clue */
(function () {
  const T = THREE;
  const RW = (window.RW = window.RW || {});
  RW.games = RW.games || {};
  const R = 55;                                              // arena radius (m)
  const DIRS = ['NORTH', 'NORTH-EAST', 'EAST', 'SOUTH-EAST', 'SOUTH', 'SOUTH-WEST', 'WEST', 'NORTH-WEST'];

  RW.games.treasure = {
    title: 'TREASURE HUNT', badge: 'H', hint: '!left   !right   !open   !clue', mode: 'hunt',
    init() {
      const g = new T.Group(); g.visible = false; RW.scene.add(g); RW.world.modes.hunt = g; this.g = g;
      const gt = RW.city.ground || 'grass', tex = RW.fx.tex ? RW.tex[gt === 'concrete' ? 'grass' : gt]() : null; if (tex) tex.repeat.set(20, 20);
      const ground = new T.Mesh(new T.CircleGeometry(95, 40), new T.MeshLambertMaterial(tex ? { map: tex } : { color: '#4f8f3a' })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
      // scenery: trees, bushes, rocks around the arena
      const trunk = new T.MeshLambertMaterial({ color: '#6b4a2e' }), leaf = new T.MeshLambertMaterial({ color: (RW.city.leaf && RW.city.leaf[0]) || '#2f7d32' }), rock = new T.MeshLambertMaterial({ color: '#8a8a85' });
      const palm = (RW.city.trees || []).includes('palm');
      for (let i = 0; i < 46; i++) {
        const a = Math.random() * 6.283, r = RW.rand(18, 90), o = new T.Group();
        if (i % 3 === 0) { const s = new T.Mesh(new T.SphereGeometry(RW.rand(.5, 1.1), 6, 5), rock); s.scale.y = .6; s.position.y = .3; o.add(s); }
        else if (i % 3 === 1) { for (let k = 0; k < 3; k++) { const s = new T.Mesh(new T.SphereGeometry(.55, 6, 5), leaf); s.position.set(RW.rand(-.4, .4), .45, RW.rand(-.4, .4)); o.add(s); } }
        else { const t = new T.Mesh(new T.CylinderGeometry(.2, .28, palm ? 5 : 2.2, 6), trunk); t.position.y = palm ? 2.5 : 1.1; o.add(t); o.add(RW.at(new T.Mesh(new T.SphereGeometry(palm ? 1.4 : 1.3, 7, 6), leaf), 0, palm ? 5.2 : 3, 0)); }
        o.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); RW.shadowize(o, true, false); g.add(o);
      }
      // 3 clue beacons (glowing pillar + floating ? sprite)
      this.clues = [];
      const qtex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#ffd400'; x.font = 'bold 54px Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('?', 32, 34); return new T.CanvasTexture(c); })();
      for (let i = 0; i < 3; i++) {
        const b = new T.Group(); b.add(new T.Mesh(new T.CylinderGeometry(.35, .35, 9, 10), new T.MeshBasicMaterial({ color: '#39d0ff', transparent: true, opacity: .4 })));
        b.children[0].position.y = 4.5; const sp = new T.Sprite(new T.SpriteMaterial({ map: qtex, transparent: true })); sp.scale.set(1.6, 1.6, 1); sp.position.y = 2; b.add(sp); g.add(b); this.clues.push({ o: b, found: false });
      }
      // chest: base + hinged lid + gold + burst particles
      const chest = (this.chest = new T.Group()), wood = new T.MeshLambertMaterial({ color: '#7a4a22' }), gold = new T.MeshLambertMaterial({ color: '#ffcc00', emissive: '#a07800' });
      chest.add(RW.at(new T.Mesh(new T.BoxGeometry(1.4, .8, .9), wood), 0, .4, 0));
      this.gold = new T.Mesh(new T.BoxGeometry(1.2, .1, .7), gold); this.gold.position.y = .82; chest.add(this.gold);
      const lid = (this.lid = new T.Group()); lid.position.set(0, .8, .45); lid.add(RW.at(new T.Mesh(new T.BoxGeometry(1.4, .3, .9), wood), 0, .15, -.45)); chest.add(lid);
      this.burstPts = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({ color: '#ffe066', size: 5, sizeAttenuation: false })); this.burstPts.geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(60 * 3), 3)); this.burstPts.visible = false; this.burstPts.frustumCulled = false; chest.add(this.burstPts);
      this.glow = new T.PointLight('#ffd24a', 0, 14, 2); this.glow.position.y = 1.5; chest.add(this.glow); RW.shadowize(chest, true, false); g.add(chest);
      this.w = new RW.Phys.Walker(); this.mm = RW.$('minimap'); this.mmT = 0; this.cl = [];
    },
    layout() {                                               // random positions, each at least 25 m from the previous
      const pts = []; let prev = { x: 0, z: 0 };
      for (let i = 0; i < 4; i++) { let p, t = 0; do { const a = Math.random() * 6.283, r = RW.rand(15, R - 8); p = { x: Math.cos(a) * r, z: Math.sin(a) * r }; } while (Math.hypot(p.x - prev.x, p.z - prev.z) < 25 && ++t < 20); pts.push(p); prev = p; }
      this.clues.forEach((c, i) => { c.o.position.set(pts[i].x, 0, pts[i].z); c.found = false; c.o.visible = true; c.o.children[0].material.opacity = .4; });
      this.chest.position.set(pts[3].x, 0, pts[3].z); this.chest.rotation.y = Math.random() * 6.28; this.chest.visible = false;
    },
    start() {
      const P = RW.player; P.pos.set(0, 0, 0); P.v = 0; P.clues = 0; this.w.x = 0; this.w.z = 0; this.w.yaw = 0; this.w.v = 0;
      this.ending = false; this.layout(); this.step = 0; this.steer = 0; this.steerT = 0; this.opening = 0; this.waitT = 0; this.openReq = false; this.done = false;
      this.lid.rotation.x = 0; this.burstPts.visible = false; this.glow.intensity = 0;
      const av = RW.avatar; av.mount(RW.scene, 0, 0, 0); av.root.scale.setScalar(1); av.baseY = 0; av.setPose('walk'); av.setGun(true); av.setBat(false); av.jumping = false; av.lean = 0;
      RW.hud.show('minimap', true); RW.cam.ready = false;
      const lines = RW.city.treasureIntro || 'Treasure hunt shuru! Map dekhe 3ta clue khuje treasure box khulte hobe!';
      RW.voice.say(lines);
    },
    stop() { RW.hud.show('minimap', false); RW.avatar.setGun(true); },
    target() { return this.step < 3 ? this.clues[this.step].o.position : this.chest.position; },
    update(dt) {
      const P = RW.player, w = this.w, av = RW.avatar, tg = this.target();
      this.steerT -= dt; let tx = tg.x, tz = tg.z;
      if (this.steerT > 0) { const a = this.steer * .9, dx = tg.x - w.x, dz = tg.z - w.z; tx = w.x + dx * Math.cos(a) - dz * Math.sin(a); tz = w.z + dx * Math.sin(a) + dz * Math.cos(a); }
      const stop = this.ending || this.opening > 0 || this.done;
      const d = w.step(dt, tx, tz, stop || (this.step === 3 && Math.hypot(tg.x - w.x, tg.z - w.z) < 2.4));
      const dist = Math.hypot(tg.x - w.x, tg.z - w.z);
      if (!stop) {
        if (this.step < 3 && dist < 2) { this.found(); }
        else if (this.step === 3 && dist < 2.6) { this.waitT += dt; if (this.openReq || this.waitT > 7) this.open(); if (this.waitT < dt * 1.5) RW.voice.say('Treasure box paiya gesi! !open likhen!'); }
      }
      if (this.opening > 0) {
        this.opening -= dt; const k = 1 - this.opening / 1.6; this.lid.rotation.x = -1.9 * Math.min(1, k * 1.6);
        const p = this.burstPts.geometry.attributes.position.array; for (let i = 0; i < 60; i++) { p[i * 3] = Math.sin(i * 2.4) * k * 2; p[i * 3 + 1] = .9 + k * (1.5 + (i % 5) * .5); p[i * 3 + 2] = Math.cos(i * 2.4) * k * 2; } this.burstPts.geometry.attributes.position.needsUpdate = true;
        this.glow.intensity = 3 * (1 - k * .5);
        if (this.opening <= 0) { this.done = true; this.waitT = 0; }
      }
      if (this.done) { this.waitT += dt; if (this.waitT > 6 && !this.ending) { this.layout(); this.step = 0; this.done = false; this.opening = 0; this.lid.rotation.x = 0; this.burstPts.visible = false; this.glow.intensity = 0; P.clues = 0; this.waitT = 0; this.openReq = false; RW.voice.say('Notun treasure hunt shuru!'); } }
      // beacons pulse
      this.clues.forEach((c, i) => { if (!c.found) c.o.children[1].position.y = 2 + Math.sin(performance.now() / 300 + i) * .3; });
      // avatar + camera
      av.root.position.set(w.x, 0, w.z); av.root.rotation.y = w.yaw; av.baseY = w.bob; av.speed = w.v; av.setPose(w.v < .2 ? 'idle' : 'walk');
      P.pos.set(w.x, 0, w.z); P.v = w.v * 3.6;
      RW.follow(dt, { x: w.x, y: w.bob, z: w.z }, w.yaw, 0, 0, { off: [0, 2.8, 5.5], look: [0, 1.4, -6], k: 4 });
      // HUD + mini-map
      RW.hud.set('speedVal', Math.round(P.v)); RW.hud.set('score', 'MONEY TK ' + P.money);
      RW.hud.mission(this.step / 3, this.step < 3 ? 'CLUES ' + this.step + ' / 3' : 'OPEN THE TREASURE', Math.round(dist) + ' m');
      RW.hud.html('stats', '<div>CLUES <b>' + P.clues + ' / 3</b></div>');
      this.mmT -= dt; if (this.mmT <= 0) { this.mmT = .15; this.drawMap(); }
    },
    found() {
      const c = this.clues[this.step], P = RW.player; c.found = true; c.o.children[0].material.opacity = .08; c.o.children[1].position.y = -50; P.clues++;
      RW.sfx.coin(); RW.hud.toast('CLUE ' + (this.step + 1) + ' FOUND!', 2200); RW.event('clue');
      const cl = RW.city.clues || [], line = cl[this.step] || 'Clue paiya gesi! Porer clue khuji.';
      this.step++; RW.voice.say('Clue ' + this.step + ' paisi! ' + line);
    },
    open() {
      if (this.opening > 0 || this.done) return; this.opening = 1.6; this.burstPts.visible = true; this.openReq = false;
      RW.sfx.box(); RW.fx_.confetti(); const P = RW.player, money = RW.rint(500, 2000); P.money += money; RW.hud.toast('TREASURE! +TK ' + money, 3000); RW.event('mission_finish');
      RW.voice.say(RW.city.treasure || 'Wow! Box er bhetore sona r gohona! Ami dhoni hoye gelam!');
    },
    drawMap() {
      const cv = this.mm; if (!cv || !cv.getContext) return; const g = cv.getContext('2d'), S = cv.width, k = S / 2 / (R + 8), w = this.w;
      g.clearRect(0, 0, S, S); g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, 0, S, S); g.strokeStyle = '#ffc107'; g.lineWidth = 2; g.strokeRect(1, 1, S - 2, S - 2);
      const dot = (x, z, c, r) => { g.fillStyle = c; g.beginPath(); g.arc(S / 2 + x * k, S / 2 + z * k, r, 0, 7); g.fill(); };
      this.clues.forEach((c, i) => { if (!c.found) dot(c.o.position.x, c.o.position.z, i === this.step ? '#39d0ff' : '#2a6a80', i === this.step ? 5 : 3.5); });
      if (this.step === 3) dot(this.chest.position.x, this.chest.position.z, '#ff3b3b', 6);
      dot(w.x, w.z, '#ffd400', 5);                         // player dot
    },
    cmd(c) {
      if (c === '!left') { this.steer = -1; this.steerT = 1.6; }
      else if (c === '!right') { this.steer = 1; this.steerT = 1.6; }
      else if (c === '!open') { this.openReq = true; }
      else if (c === '!clue') {
        const t = this.target(), a = Math.atan2(t.x - this.w.x, -(t.z - this.w.z)), i = (Math.round(a / (Math.PI / 4)) + 8) % 8;
        RW.hud.toast('HINT: ' + Math.round(Math.hypot(t.x - this.w.x, t.z - this.w.z)) + ' m ' + DIRS[i], 3000);
      }
    }
  };
})();
