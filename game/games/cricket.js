/* games/cricket.js - Game 4: Cricket Hit. Avatar bats, ball is bowled every ~7 sec.
   Chat: !hit !six !four. Timing: within 0.2 sec of ball reaching the bat = Perfect (6), within 0.4 sec = Good (4), else Out.
   NOTE: YouTube chat delay is 15-30 sec, so real timing is mostly luck. If nobody types, autopilot plays a random shot so the show keeps going. */
(function () {
  const T = THREE;
  const RW = (window.RW = window.RW || {});
  RW.games = RW.games || {};
  const RUNS = { six: 6, four: 4, two: 2, one: 1, dot: 0, out: 0 };
  const NAME = { six: 'SIX!', four: 'FOUR!', two: '2 RUNS', one: '1 RUN', dot: 'DOT BALL', out: 'OUT!' };

  RW.games.cricket = {
    title: 'CRICKET HIT', badge: 'C', hint: '!hit   !six   !four', mode: 'stadium',
    init() {
      const g = new T.Group(); g.visible = false; RW.scene.add(g); RW.world.modes.stadium = g; this.g = g;
      const gt = RW.city.ground === 'sand' ? 'sand' : 'grass', tex = RW.fx.tex ? RW.tex[gt]() : null; if (tex) tex.repeat.set(16, 16);
      const field = new T.Mesh(new T.CircleGeometry(46, 40), new T.MeshLambertMaterial(tex ? { map: tex } : { color: gt === 'sand' ? '#d9b96a' : '#4f8f3a' }));
      field.rotation.x = -Math.PI / 2; field.receiveShadow = true; g.add(field);
      const outer = new T.Mesh(new T.CircleGeometry(400, 24), new T.MeshLambertMaterial({ color: '#2a2a2a' })); outer.rotation.x = -Math.PI / 2; outer.position.y = -.05; g.add(outer);
      const pm = new T.MeshLambertMaterial({ color: '#c9a46a' }), wm = new T.MeshLambertMaterial({ color: '#f4f4f4' });
      const pitch = new T.Mesh(new T.BoxGeometry(3, .05, 24), pm); pitch.position.y = .03; pitch.receiveShadow = true; g.add(pitch);
      for (const z of [9, -9]) { const c = new T.Mesh(new T.BoxGeometry(3.4, .06, .08), wm); c.position.set(0, .07, z); g.add(c); }
      const sm = new T.MeshLambertMaterial({ color: '#f1e6c8' });
      this.stumps = [-.11, 0, .11].map((x) => { const s = new T.Mesh(new T.CylinderGeometry(.035, .035, .72, 6), sm); s.position.set(x, .36, 10.4); s.castShadow = true; g.add(s); return s; });
      this.bails = [-.055, .055].map((x) => { const b = new T.Mesh(new T.BoxGeometry(.1, .03, .03), wm); b.position.set(x, .74, 10.4); g.add(b); return b; });
      for (const x of [-.11, 0, .11]) { const s = new T.Mesh(new T.CylinderGeometry(.035, .035, .72, 6), sm); s.position.set(x, .36, -10.4); g.add(s); }
      const rope = new T.Mesh(new T.TorusGeometry(40, .12, 6, 48), wm); rope.rotation.x = Math.PI / 2; rope.position.y = .12; g.add(rope);
      // crowd: 240 little boxes in rings behind the rope
      const crowd = (this.crowd = new T.InstancedMesh(new T.BoxGeometry(.6, 1.1, .5), new T.MeshLambertMaterial({ color: '#ffffff' }), 240)), d = new T.Object3D(), col = new T.Color();
      this.cd = [];
      for (let i = 0; i < 240; i++) {
        const row = Math.floor(i / 60), a = (i % 60) / 60 * Math.PI * 2 + row * .05, r = 43 + row * 2;
        this.cd.push({ x: Math.sin(a) * r, y: .55 + row * .5, z: Math.cos(a) * r, ry: a + Math.PI, ph: Math.random() * 6 });
        crowd.setColorAt(i, col.setHSL(Math.random(), .6, .5));
      }
      crowd.frustumCulled = false; crowd.instanceColor.needsUpdate = true; g.add(crowd); this.placeCrowd(0);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, p = new T.Group(); p.add(new T.Mesh(new T.CylinderGeometry(.3, .4, 20, 6), new T.MeshLambertMaterial({ color: '#555' })), RW.at(new T.Mesh(new T.BoxGeometry(4, 2, .4), new T.MeshBasicMaterial({ color: '#fffbe0' })), 0, 10.5, 0)); p.children[0].position.y = 10; p.position.set(Math.sin(a) * 56, 0, Math.cos(a) * 56); p.lookAt(0, 10, 0); g.add(p); }
      this.flood = new T.PointLight('#fff6dd', 0, 170, 1.5); this.flood.position.set(0, 32, 0); this.flood.visible = false; g.add(this.flood);
      this.ballMesh = new T.Mesh(new T.SphereGeometry(.11, 8, 6), new T.MeshLambertMaterial({ color: '#c0182b' })); this.ballMesh.castShadow = true; g.add(this.ballMesh);
      this.ball = new RW.Phys.Ball();
      this.bowler = RW.makeAvatar({ jacket: '#2a5db0', jacketDark: '#1a3d80', helmet: '#222', nohelmet: true }); this.bowler.setGun(false); g.add(this.bowler.root);
      this.camLook = new T.Vector3();
    },
    placeCrowd(t) {
      const d = new T.Object3D(); this.cd.forEach((c, i) => { d.position.set(c.x, c.y + (t > 0 ? Math.abs(Math.sin(t * 8 + c.ph)) * .5 : 0), c.z); d.rotation.y = c.ry; d.updateMatrix(); this.crowd.setMatrixAt(i, d.matrix); }); this.crowd.instanceMatrix.needsUpdate = true;
    },
    start() {
      const P = RW.player; P.pos.set(0, 0, 0); P.v = 0;
      this.score = 0; this.wk = 0; this.balls = 0; this.target = RW.rint(30, 60); this.last = '-'; this.hits = []; this.clock = 0; this.phase = 'wait'; this.pt = 0; this.cheerT = 0; this.swingT = 0; this.ending = false;
      const av = RW.avatar; av.mount(RW.scene, 0, 0, 9); av.root.scale.setScalar(1); av.baseY = 0; av.setPose('bat'); av.setBat(true); av.setGun(false); av.jumping = false; av.lean = 0; av.swing = 0;
      this.bowler.root.position.set(0, 0, -14); this.bowler.root.rotation.y = Math.PI; this.bowler.root.visible = true;
      this.resetStumps(); this.ballMesh.visible = false; RW.hud.show('scoreboard', true);
      RW.camera.fov = 55; RW.cam.fov = 55; RW.camera.updateProjectionMatrix();
      this.camLook.set(0, 1.2, 2); RW.camera.position.set(15, 3.4, 3);
      RW.voice.say('Cricket time! Ami batting kori, apnara !hit likhen!');
    },
    stop() { RW.hud.show('scoreboard', false); this.ballMesh.visible = false; RW.avatar.setBat(false); RW.avatar.root.rotation.set(0, 0, 0); RW.avatar.swing = 0; this.flood.visible = false; },
    resetStumps() { this.stumps.forEach((s, i) => { s.rotation.set(0, 0, 0); s.position.set((i - 1) * .11, .36, 10.4); }); this.bails.forEach((b, i) => { b.position.set((i - .5) * .11, .74, 10.4); b.rotation.set(0, 0, 0); }); this.toppled = 0; },
    release() {
      this.kmh = RW.rint(80, 120); this.ball.release(this.kmh); this.reach = this.clock + this.ball.predictReach(this.kmh);
      this.phase = 'bowl'; this.decided = false; this.pt = 0; this.ballMesh.visible = true; this.bowler.setPose('idle');
    },
    decide() {
      const now = this.clock; let best = null;
      for (const h of this.hits) if (h.t >= this.reach - 3 && h.t <= now + .01) { const off = Math.abs(h.t - this.reach); if (!best || off < best.off) best = { off, type: h.type, user: h.user }; }
      this.hits = [];
      let out;
      if (best) {
        const perfect = best.off <= .2, good = best.off <= .4;
        out = best.type === '!six' ? (perfect ? 'six' : 'out') : best.type === '!four' ? (good ? 'four' : 'out') : perfect ? 'six' : good ? 'four' : 'out';
        if (best.user) RW.hud.toast(best.user + ' → ' + NAME[out], 2000);
      } else { const r = Math.random(); out = r < .22 ? 'dot' : r < .48 ? 'one' : r < .62 ? 'two' : r < .82 ? 'four' : r < .92 ? 'six' : 'out'; }   // autopilot shot
      const b = this.ball; this.decided = true; this.out = out; this.dpt = 0; this.swingT = .35;
      if (out === 'six') { b.rolling = false; b.rest = .5; b.v.set(RW.rand(-9, 9), 17, -RW.rand(20, 27)); }
      else if (out === 'four') { b.rolling = true; b.p.y = .11; b.v.set(RW.rand(-14, 14), 0, -RW.rand(18, 24)); }
      else if (out === 'one' || out === 'two') { b.rolling = true; b.p.y = .11; b.v.set(RW.rand(-5, 5), 0, -RW.rand(6, 10)); }
      RW.sfx.hit();
    },
    finish() {
      const out = this.out, runs = RUNS[out]; this.score += runs; this.balls++; if (out === 'out') this.wk++;
      this.last = NAME[out]; this.phase = 'result'; this.pt = 0;
      if (out === 'six') { RW.voice.say('6! 6! Ki shot!'); RW.sfx.six(); RW.fx_.confetti(); this.cheerT = 2; RW.event('six'); }
      else if (out === 'four') { RW.voice.say('4! Boundary!'); RW.sfx.cheer(); this.cheerT = 1.5; RW.event('four'); }
      else if (out === 'out') { RW.voice.say('Out! Stump ure gelo!'); RW.sfx.crash(); RW.event('wicket'); this.topple(); RW.cam.shake = .5; }
      else if (out === 'dot') RW.voice.say('Dot ball.'); else RW.voice.say(out === 'one' ? 'Ek run.' : 'Dui run.');
      if (this.score >= this.target) {
        RW.voice.say('Target chase complete! Darun khelechi!'); RW.fx_.confetti(); RW.hud.toast('TARGET CHASED!', 3000); RW.event('mission_finish'); RW.player.score += 500;
        this.score = 0; this.wk = 0; this.balls = 0; this.target = RW.rint(30, 60);
      } else if (this.wk >= 3) { RW.voice.say('Innings shesh! Notun innings shuru!'); this.score = 0; this.wk = 0; this.balls = 0; this.target = RW.rint(30, 60); }
      RW.player.score += runs * 10;
    },
    topple() { this.stumps.forEach((s, i) => { s.userData.fall = 1; s.userData.dir = (i - 1) * .4; }); this.toppled = 1; },
    update(dt) {
      const P = RW.player, av = RW.avatar, b = this.ball, bw = this.bowler;
      this.clock += dt; this.pt += dt;
      if (this.phase === 'wait') {
        bw.root.position.z = RW.lerp(-14, -9.8, Math.min(1, this.pt / 2.2)); bw.setPose(this.pt < 2.2 ? 'run' : 'idle'); bw.speed = 3;
        if (this.pt > 2.2 && !this.ending) this.release();
      } else if (this.phase === 'bowl') {
        b.step(dt);
        if (!this.decided && b.p.z >= 9) this.decide();
        if (this.decided) {
          this.dpt += dt; const o = this.out, r = Math.hypot(b.p.x, b.p.z), sp = Math.hypot(b.v.x, b.v.z);
          if ((o === 'six' && (b.p.y <= .12 && r > 38 || this.dpt > 5)) || (o === 'four' && r > 40) || ((o === 'one' || o === 'two') && sp < .6) || (o === 'dot' && b.p.z > 13) || (o === 'out' && b.p.z >= 10.4) || this.dpt > 6) {
            if (o === 'dot' || o === 'one' || o === 'two') b.v.set(0, 0, 0); this.finish();
          }
        }
      } else if (this.phase === 'result') {
        if (this.pt > 3.4) { this.phase = 'wait'; this.pt = 0; bw.root.position.z = -14; this.resetStumps(); this.ballMesh.visible = false; }
      }
      this.ballMesh.position.copy(b.p);
      // bat swing + avatar
      if (this.swingT > 0) { this.swingT -= dt; av.swing = Math.sin(Math.PI * (1 - this.swingT / .35)); } else av.swing = RW.damp(av.swing, 0, 8, dt);
      av.setPose('bat');
      this.stumps.forEach((s) => { if (s.userData.fall) { s.rotation.x = Math.min(1.4, (s.rotation.x || 0) + dt * 5); s.rotation.z = s.userData.dir; } });
      if (this.toppled) this.bails.forEach((bl, i) => { bl.position.y = Math.max(.05, bl.position.y - dt * 2); bl.position.z += dt * 1.2; bl.position.x += (i - .5) * dt; });
      if (this.cheerT > 0) { this.cheerT -= dt; this.placeCrowd(this.clock); if (this.cheerT <= 0) this.placeCrowd(0); }
      this.flood.visible = RW.night; this.flood.intensity = RW.night ? 1.6 : 0;
      // camera: side view, follows the ball after the shot
      const c = RW.camera; let tp, tl;
      if (this.phase === 'bowl' || (this.phase === 'result' && this.pt < 1.5 && this.out === 'six')) {
        const six = this.out === 'six' && this.decided; tp = new T.Vector3(six ? 18 : 12, six ? 7 : 2.8, RW.clamp(b.p.z * .6 + 3, -6, 14)); tl = b.p;
      } else { tp = new T.Vector3(15, 3.4, 3); tl = new T.Vector3(0, 1.2, 2); }
      c.position.x = RW.damp(c.position.x, tp.x, 3, dt); c.position.y = RW.damp(c.position.y, tp.y, 3, dt); c.position.z = RW.damp(c.position.z, tp.z, 3, dt);
      this.camLook.x = RW.damp(this.camLook.x, tl.x, 6, dt); this.camLook.y = RW.damp(this.camLook.y, tl.y, 6, dt); this.camLook.z = RW.damp(this.camLook.z, tl.z, 6, dt);
      if (RW.cam.shake > 0) { c.position.x += (Math.random() - .5) * RW.cam.shake * .5; RW.cam.shake = Math.max(0, RW.cam.shake - dt * 3); }
      c.lookAt(this.camLook);
      // HUD
      P.v = this.phase === 'bowl' ? this.kmh : 0;
      RW.hud.set('speedVal', Math.round(P.v)); RW.hud.set('score', 'SCORE ' + this.score + '/' + this.wk);
      RW.hud.mission(this.score / this.target, 'TARGET ' + this.target, Math.floor(this.balls / 6) + '.' + (this.balls % 6) + ' OVERS');
      RW.hud.html('stats', '<div>LAST <b>' + this.last + '</b></div>');
      RW.hud.html('scoreboard', '<b>' + this.score + '/' + this.wk + '</b><span>OVERS ' + Math.floor(this.balls / 6) + '.' + (this.balls % 6) + '</span><span>TARGET ' + this.target + '</span><em>LAST BALL: ' + this.last + '</em>');
    },
    cmd(c, user) {
      if (c === '!hit' || c === '!six' || c === '!four') { this.hits.push({ t: this.clock, type: c, user }); this.hits = this.hits.filter((h) => h.t > this.clock - 12); }
    }
  };
})();
