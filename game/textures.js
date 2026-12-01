/* textures.js - ALL textures are drawn with Canvas 2D (no image files).
   Sob texture code diye banano, tai game 5 MB er niche thake. */
(function () {
  const T = THREE;
  const RW = (window.RW = window.RW || {});

  // tiny seeded random so a texture looks the same every run
  let s = 1;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };

  function mk(w, h, seed, draw, rep) {
    s = seed || 1;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g, w, h);
    const t = new T.CanvasTexture(c);
    t.anisotropy = 4;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    if (rep) t.repeat.set(rep[0], rep[1]);
    return t;
  }

  // Building colour styles per city (brick/concrete/sand/neon...)
  const ST = {
    sylhet:  { base: '#8b5a3c', line: '#5e3a26', lit: '#ffd86b', dark: '#2a4a3a', accent: '#3f7d4a', brick: true, roof: '#2f6b3a' },
    dhaka:   { base: '#8e8e8a', line: '#6a6a66', lit: '#ffe08a', dark: '#2d4f7c', accent: '#4a7ab5', roof: '#555a60' },
    dubai:   { base: '#e0c9a0', line: '#c4a878', lit: '#ffcf5a', dark: '#7a6a3a', accent: '#d4a63c', roof: '#caa86a' },
    tokyo:   { base: '#23233a', line: '#15152a', lit: '#ff4fd8', dark: '#1c3a7a', accent: '#39d0ff', neon: true, roof: '#14142a' },
    paris:   { base: '#e9dcc0', line: '#c9b998', lit: '#fff6df', dark: '#7d8fa8', accent: '#ffffff', roof: '#5b6676' },
    newyork: { base: '#444851', line: '#2c2f36', lit: '#ffd24a', dark: '#1b2a3f', accent: '#ffb02e', roof: '#2a2d33' }
  };

  RW.tex = {
    ST,

    // One tile = one whole building face. rows = floors, cols = windows per row.
    building(key, rows, cols, seed) {
      const st = ST[key] || ST.dhaka;
      return mk(256, 256, seed || 7, (g, W, H) => {
        g.fillStyle = st.base; g.fillRect(0, 0, W, H);
        g.strokeStyle = st.line; g.lineWidth = 1;
        if (st.brick) {                              // brick lines
          for (let y = 0; y < H; y += 8) {
            g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
            for (let x = ((y / 8) % 2) * 8; x < W; x += 16) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 8); g.stroke(); }
          }
        } else {                                     // concrete panels + speckle
          for (let y = 0; y < H; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
          for (let i = 0; i < 350; i++) { g.fillStyle = rnd() < .5 ? 'rgba(0,0,0,.06)' : 'rgba(255,255,255,.05)'; g.fillRect(rnd() * W, rnd() * H, 2, 2); }
        }
        const cw = W / cols, ch = H / rows;
        for (let r = 0; r < rows - 1; r++) {          // upper floors = windows
          for (let c = 0; c < cols; c++) {
            const x = c * cw + cw * .18, y = r * ch + ch * .2, w = cw * .64, h = ch * .6, k = rnd();
            let col = k < .4 ? st.lit : k < .55 ? '#d9cdb8' : st.dark;      // lit / curtain / unlit
            if (st.neon && k < .4) col = rnd() < .5 ? '#ff4fd8' : '#39d0ff';
            if (st.neon && k < .4) { g.shadowColor = col; g.shadowBlur = 8; }
            g.fillStyle = col; g.fillRect(x, y, w, h);
            g.shadowBlur = 0;
            if (k >= .4 && k < .55) {                                       // curtain folds
              g.fillStyle = '#b8a98e'; g.fillRect(x, y, w * .3, h); g.fillRect(x + w * .7, y, w * .3, h);
            }
            g.strokeStyle = st.accent; g.lineWidth = 1.5; g.strokeRect(x, y, w, h);
          }
        }
        // ground floor: shop windows + door in the middle
        const gy = (rows - 1) * ch;
        for (let c = 0; c < cols; c++) {
          if (c === Math.floor(cols / 2)) continue;
          g.fillStyle = rnd() < .6 ? st.lit : st.dark; g.fillRect(c * cw + cw * .12, gy + ch * .25, cw * .76, ch * .55);
        }
        const dx = Math.floor(cols / 2) * cw + cw * .2;
        g.fillStyle = '#2b1a10'; g.fillRect(dx, gy + ch * .1, cw * .6, ch * .9);
        g.fillStyle = '#d8b04a'; g.fillRect(dx + cw * .45, gy + ch * .55, 3, 3);
        g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, H - 4, W, 4);
      });
    },

    road() {
      return mk(256, 256, 11, (g, W, H) => {
        g.fillStyle = '#2e2f33'; g.fillRect(0, 0, W, H);
        for (let i = 0; i < 2600; i++) { const v = 40 + rnd() * 40 | 0; g.fillStyle = `rgb(${v},${v},${v + 3})`; g.fillRect(rnd() * W, rnd() * H, 1.5, 1.5); }
        g.fillStyle = '#e6b800'; g.fillRect(10, 0, 5, H); g.fillRect(W - 15, 0, 5, H);          // yellow edges
        g.fillStyle = '#e8e8e8';
        for (let y = 0; y < H; y += 128) { g.fillRect(W / 3 - 3, y + 8, 6, 64); g.fillRect(2 * W / 3 - 3, y + 8, 6, 64); } // white dashes
        g.strokeStyle = '#18181a'; g.lineWidth = 1;                                              // cracks
        for (let i = 0; i < 6; i++) { let x = rnd() * W, y = rnd() * H; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += rnd() * 16 - 8; y += rnd() * 16; g.lineTo(x, y); } g.stroke(); }
      });
    },

    grass() {
      return mk(256, 256, 21, (g, W, H) => {
        g.fillStyle = '#4f8f3a'; g.fillRect(0, 0, W, H);
        for (let i = 0; i < 500; i++) { g.fillStyle = rnd() < .5 ? '#3d7a2c' : '#6aa84b'; g.fillRect(rnd() * W, rnd() * H, 2, 3); }
        for (let i = 0; i < 8; i++) { g.fillStyle = 'rgba(122,90,58,.5)'; g.beginPath(); g.arc(rnd() * W, rnd() * H, 4 + rnd() * 5, 0, 7); g.fill(); }
      });
    },

    sand() {
      return mk(256, 256, 31, (g, W, H) => {
        g.fillStyle = '#e2c27a'; g.fillRect(0, 0, W, H);
        for (let i = 0; i < 1500; i++) { g.fillStyle = rnd() < .5 ? '#cfae62' : '#f0d493'; g.fillRect(rnd() * W, rnd() * H, 2, 2); }
        g.strokeStyle = '#caa85e'; g.lineWidth = 1.5;
        for (let i = 0; i < 10; i++) { g.beginPath(); g.arc(rnd() * W, rnd() * H + 60, 40 + rnd() * 60, 3.6, 5.8); g.stroke(); } // ripples
      });
    },

    concrete() {
      return mk(256, 256, 41, (g, W, H) => {
        g.fillStyle = '#74746f'; g.fillRect(0, 0, W, H);
        for (let i = 0; i < 1200; i++) { g.fillStyle = rnd() < .5 ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.07)'; g.fillRect(rnd() * W, rnd() * H, 2, 2); }
        g.strokeStyle = 'rgba(0,0,0,.25)'; g.strokeRect(0, 0, W, H); g.beginPath(); g.moveTo(W / 2, 0); g.lineTo(W / 2, H); g.stroke();
      });
    },

    roof(color) {
      return mk(128, 128, 51, (g, W, H) => {
        g.fillStyle = color || '#8a3b30'; g.fillRect(0, 0, W, H);
        g.strokeStyle = 'rgba(0,0,0,.35)';
        for (let y = 0; y < H; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); for (let x = (y / 8 % 2) * 8; x < W; x += 16) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 8); g.stroke(); } }
      });
    },

    paving() {
      return mk(128, 128, 61, (g, W, H) => {
        g.fillStyle = '#9b9b9b'; g.fillRect(0, 0, W, H);
        for (let i = 0; i < 300; i++) { g.fillStyle = 'rgba(0,0,0,.07)'; g.fillRect(rnd() * W, rnd() * H, 2, 2); }
        g.strokeStyle = '#7d7d7d'; g.lineWidth = 2;
        for (let p = 0; p <= W; p += 32) { g.beginPath(); g.moveTo(p, 0); g.lineTo(p, H); g.stroke(); g.beginPath(); g.moveTo(0, p); g.lineTo(W, p); g.stroke(); }
      });
    },

    // Neon sign: text on dark board
    sign(text, color) {
      const t = mk(512, 128, 71, (g, W, H) => {
        g.fillStyle = '#05060f'; g.fillRect(0, 0, W, H);
        g.strokeStyle = color; g.lineWidth = 6; g.shadowColor = color; g.shadowBlur = 18; g.strokeRect(8, 8, W - 16, H - 16);
        g.fillStyle = color; g.font = 'bold 72px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(text, W / 2, H / 2 + 4);
      });
      t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
      return t;
    },

    tire() {
      return mk(64, 64, 81, (g, W, H) => {
        g.fillStyle = '#151515'; g.fillRect(0, 0, W, H);
        g.strokeStyle = '#3a3a3a'; g.lineWidth = 3;
        for (let x = -H; x < W; x += 10) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + H, H); g.stroke(); }
      });
    },

    puff() {                       // soft round sprite (smoke)
      const t = mk(64, 64, 91, (g) => {
        const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
        gr.addColorStop(0, 'rgba(210,210,210,.9)'); gr.addColorStop(1, 'rgba(210,210,210,0)');
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      });
      t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
      return t;
    }
  };
})();
