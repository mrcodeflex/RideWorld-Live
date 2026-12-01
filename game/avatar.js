/* avatar.js - PUBG Lite style character from primitives (< 2000 triangles).
   Helmet + visor, jacket + pockets, Level-2 backpack, rifle on back, boots, talking mouth.
   Forward = -Z. Positive rotation.x swings arms/legs forward. */
(function () {
  const T = THREE;
  const RW = (window.RW = window.RW || {});
  const lam = (c) => new T.MeshLambertMaterial({ color: c });
  const box = (w, h, d, m, x, y, z) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x || 0, y || 0, z || 0); return o; };
  const cyl = (r, h, m, x, y, z, seg) => { const o = new T.Mesh(new T.CylinderGeometry(r, r, h, seg || 7), m); o.position.set(x || 0, y || 0, z || 0); return o; };
  const sph = (r, m, x, y, z) => { const o = new T.Mesh(new T.SphereGeometry(r, 8, 6), m); o.position.set(x || 0, y || 0, z || 0); return o; };

  RW.makeAvatar = function (look) {
    look = look || {};
    const skin = lam(look.skin || '#e0ac82'), jm = lam(look.jacket || '#2a4a3a'), jd = lam(look.jacketDark || '#1d352a'),
      pm = lam(look.pants || '#1f2a44'), bm = lam('#2e2018'), hm = lam(look.helmet || '#2e7d32'), pk = lam('#5a6b3a'),
      dk = lam('#0b0b0f'), gm = lam('#2b2b30');
    const root = new T.Group();                       // origin at feet
    const hip = new T.Group(); hip.position.y = .85; root.add(hip);   // upper body pivots at hips (forward lean)

    // torso + pockets + backpack + straps
    hip.add(box(.55, .7, .3, jm, 0, .4, 0));
    hip.add(box(.12, .1, .04, jd, -.15, .22, -.16), box(.12, .1, .04, jd, .15, .22, -.16));
    hip.add(box(.4, .5, .22, pk, 0, .42, .26), box(.3, .2, .08, jd, 0, .25, .38));
    hip.add(box(.05, .5, .02, pk, -.16, .42, -.16), box(.05, .5, .02, pk, .16, .42, -.16));

    // head: skin sphere + helmet dome + visor + eyes + nose + mouth
    const head = new T.Group(); head.position.set(0, .93, 0); hip.add(head);
    head.add(sph(.19, skin));
    const helmet = new T.Mesh(new T.SphereGeometry(.215, 10, 8, 0, Math.PI * 2, 0, Math.PI * .5), hm); helmet.position.y = .02; head.add(helmet);
    const rim = cyl(.215, .03, hm, 0, .02, 0, 10); head.add(rim);
    const visor = box(.3, .07, .1, dk, 0, .06, -.17); head.add(visor);
    head.add(sph(.025, dk, -.07, -.02, -.17), sph(.025, dk, .07, -.02, -.17));
    head.add(box(.03, .04, .04, skin, 0, -.06, -.19));
    const mouth = box(.08, .02, .02, dk, 0, -.12, -.18); head.add(mouth);
    if (look.nohelmet) { helmet.visible = false; rim.visible = false; visor.visible = false; }

    // arms (pivot at shoulder) - jacket cylinder + hand sphere
    function arm(sx) {
      const a = new T.Group(); a.position.set(sx * .34, .67, 0);
      a.add(cyl(.07, .55, jm, 0, -.275, 0), sph(.07, skin, 0, -.58, 0)); hip.add(a); return a;
    }
    const armL = arm(-1), armR = arm(1);
    const bat = new T.Group(); bat.add(box(.09, .85, .05, lam('#c9a46a'), 0, .3, 0)); bat.position.set(0, -.58, -.06); bat.rotation.x = 1.2; bat.visible = false; armR.add(bat);

    // legs (pivot at hip) - pants cylinder + boot box
    function leg(sx) {
      const l = new T.Group(); l.position.set(sx * .14, .85, 0);
      l.add(cyl(.09, .75, pm, 0, -.38, 0), box(.16, .12, .28, bm, 0, -.8, -.04)); root.add(l); return l;
    }
    const legL = leg(-1), legR = leg(1);

    // rifle on the back (like PUBG)
    const gun = new T.Group();
    gun.add(box(.07, .9, .07, gm, 0, 0, 0), cyl(.03, .35, gm, 0, .6, 0, 6), box(.08, .25, .1, bm, 0, -.5, 0));
    gun.position.set(.08, .5, .4); gun.rotation.z = -.35; gun.rotation.x = .1; hip.add(gun);

    RW.shadowize(root, true, false);

    const av = {
      root, hip, head, mouth, armL, armR, legL, legR, gun, bat, pose: 'idle', t: Math.random() * 10, speed: 0, jumping: false, swing: 0, fall: 0, waveT: 0, lean: 0, talkFake: 0,
      setPose(p) { this.pose = p; },
      setGun(v) { gun.visible = v; },
      setBat(v) { bat.visible = v; },
      wave(sec) { this.waveT = sec || 2; },
      mount(parent, x, y, z) { if (root.parent) root.parent.remove(root); parent.add(root); root.position.set(x || 0, y || 0, z || 0); root.rotation.set(0, 0, 0); },
      update(dt) {
        const t = (this.t += dt), D = (a, b, k) => RW.damp(a, b, k, dt);
        let aL = 0, aR = 0, lL = 0, lR = 0, tilt = 0, y = 0;
        switch (this.pose) {
          case 'ride': aL = aR = 1.3; lL = lR = 1.15; tilt = -.35; y = .2; break;
          case 'sit':  aL = aR = .9; lL = lR = 1.45; tilt = -.1; y = 0; break;
          case 'run':  { const f = Math.sin(t * 12); aL = f; aR = -f; lL = -f * 1.1; lR = f * 1.1; y = Math.abs(Math.sin(t * 12)) * .08; tilt = -.15; break; }
          case 'walk': { const f = Math.sin(t * 6 * Math.max(.4, this.speed / 2.6)); aL = f * .5; aR = -f * .5; lL = -f * .6; lR = f * .6; y = Math.abs(f) * .04; break; }
          case 'bat':  aL = aR = .5 + this.swing * 1.6; tilt = -.05 - this.swing * .3; break;
          default:     aL = aR = Math.sin(t * 1.5) * .04; break;
        }
        if (this.jumping) { lL = lR = .9; aL = aR = 2.7; }                      // tuck legs, arms up
        let rz = 0;
        if (this.waveT > 0) { this.waveT -= dt; aR = 0; rz = 2.4 + Math.sin(t * 10) * .3; }
        armL.rotation.x = D(armL.rotation.x, aL, 14); armR.rotation.x = D(armR.rotation.x, aR, 14);
        armR.rotation.z = D(armR.rotation.z, rz, 12);
        legL.rotation.x = D(legL.rotation.x, lL, 14); legR.rotation.x = D(legR.rotation.x, lR, 14);
        hip.rotation.x = D(hip.rotation.x, tilt, 8);
        root.position.y = D(root.position.y, y + (this.baseY || 0), 14);
        // talking: mouth opens with voice level, head bob
        const lvl = Math.max(RW.voice ? RW.voice.level : 0, this.talkFake);
        mouth.scale.y = .4 + lvl * 3.2; head.position.y = .93 + Math.sin(t * 9) * .012 * lvl;
        head.rotation.x = Math.sin(t * 6) * .05 * lvl;
        // fall (runner crash) and get up
        const fx = this.fall > 0 ? 1.45 : 0; if (this.fall > 0) this.fall -= dt;
        root.rotation.x = D(root.rotation.x, fx, 10);
        root.rotation.z = D(root.rotation.z, this.lean * .25, 8);
      }
    };
    return av;
  };

  // city looks (helmet colour per city)
  RW.avatarLook = (city) => ({ helmet: city.helmet, jacket: city.jacket, jacketDark: city.jacketDark });
})();
