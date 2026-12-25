/* GawiPixel: tiny pixel-art helpers for the proposal. Sprites are character maps rendered as crisp SVG rects
   (one rect per horizontal run), so they scale by whole multiples and take CSS variables as colours.
   Scene art here is placeholder that sets the style; production scenes come from a pixel artist / asset pack. */
(function () {
  function runs(map, pal, ox = 0, oy = 0) {
    let out = '';
    map.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        const c = row[x];
        let w = 1;
        while (row[x + w] === c) w++;
        if (c !== '.' && pal[c]) out += `<rect x="${ox + x}" y="${oy + y}" width="${w}" height="1" fill="${pal[c]}"/>`;
        x += w;
      }
    });
    return out;
  }
  /** standalone sprite: sprite(map, palette, scale) → <svg> sized map × scale */
  function sprite(map, pal, scale = 3, attrs = '') {
    const w = Math.max(...map.map(r => r.length)), h = map.length;
    return `<svg viewBox="0 0 ${w} ${h}" width="${w * scale}" height="${h * scale}" shape-rendering="crispEdges" ${attrs}>${runs(map, pal)}</svg>`;
  }

  const S = {
    pine: ['...a...', '..aaa..', '..aba..', '.aaaaa.', '.abaaa.', 'aaaaaaa', 'abaaaba', '...t...', '...t...'],
    pineBig: ['....a....', '...aaa...', '...aba...', '..aaaaa..', '..abaaa..', '.aaaaaaa.', '.aabaaba.', 'aaaaaaaaa', 'abaaabaaa', 'aaaaaaaaa', '....t....', '....t....'],
    cloud: ['....wwww......', '..wwwwwwww....', '.wwwwwwwwwwww.', 'wwwwwwwwwwwwww', '.ssssssssssss.'],
    sun: ['..yyyy..', '.yyyyyy.', 'yyyyyyyy', 'yyyyyyyy', 'yyyyyyyy', 'yyyyyyyy', '.yyyyyy.', '..yyyy..'],
    house: [
      '.......kkkk.......',
      '.....kkrrrrkk.....',
      '...kkrrrrrrrrkk...',
      '.kkrrrrrrrrrrrrkk.',
      'kkkkkkkkkkkkkkkkkk',
      '.kwwwwwwwwwwwwwwk.',
      '.kwkkkwwwwwwkkkwk.',
      '.kwkbkwwkkkwkbkwk.',
      '.kwkkkwwkddkkkkwk.',
      '.kwwwwwwkddkwwwwk.',
      '.kwwwwwwkddkwwwwk.',
      '.kkkkkkkkkkkkkkkk.'],
    fence: ['p.p.p.p.p.p.', 'pppppppppppp', 'p.p.p.p.p.p.', 'pppppppppppp', 'p.p.p.p.p.p.'],
    cup: ['k......k', 'k......k', 'kffffffk', 'kfhffffk', '.kffffk.', '.kffffk.', '.kffffk.', '..kkkk..'],
    flower: ['.r.', 'ryr', '.r.', '.g.'],
  };

  /** the Today scene: sky bands, sun/moon, clouds, layered hills, pines, the home cabin. viewBox 240×60 units. */
  function scene(o = {}) {
    const { time = 'day', seed = 3 } = o;
    const W = 240, H = 60;
    const sky = time === 'morning' ? ['#F9C784', '#FBDDA4', '#FDEFC8'] : ['var(--sky-1)', 'var(--sky-2)', 'var(--sky-3)'];
    let r = '';
    r += `<rect width="${W}" height="${H}" fill="${sky[0]}"/><rect y="14" width="${W}" height="14" fill="${sky[1]}"/><rect y="26" width="${W}" height="14" fill="${sky[2]}"/>`;
    r += runs(S.sun, { y: time === 'morning' ? '#FFB347' : 'var(--sun)' }, time === 'morning' ? 24 : 178, time === 'morning' ? 26 : 19);
    r += `<g class="drift">${runs(S.cloud, { w: '#FFFFFF', s: 'rgba(42,27,18,.12)' }, 40, 21)}${runs(S.cloud, { w: '#FFFFFF', s: 'rgba(42,27,18,.12)' }, 112, 25)}</g>`;
    // hills: stepped columns from a cheap deterministic wave
    const hill = (base, amp, freq, phase, fill, step = 3) => {
      let s = '';
      for (let x = 0; x < W; x += step) {
        const h = Math.round(base + amp * Math.sin((x + phase) * freq) + (amp / 3) * Math.sin((x + phase * 2) * freq * 2.7));
        s += `<rect x="${x}" y="${H - h}" width="${step}" height="${h}" fill="${fill}"/>`;
      }
      return s;
    };
    r += hill(26, 5, 0.035, seed * 10, 'var(--hill-3)', 4);
    r += hill(19, 4, 0.05, seed * 7, 'var(--hill-2)', 3);
    const pal = { a: 'var(--hill-2)', b: 'var(--hill-3)', t: '#5E3020' };
    [[8, 33], [20, 36], [196, 31], [214, 35], [228, 33]].forEach(([x, y]) => r += runs(S.pineBig, pal, x, y));
    r += hill(11, 2, 0.06, seed * 3, 'var(--hill-1)', 2);
    r += runs(S.house, { k: '#2A1B12', r: 'var(--accent)', w: '#F7E8C8', b: '#7FC8E8', d: '#8A4B30' }, 150, 38);
    r += runs(S.fence, { p: '#8A4B30' }, 170, 45) + runs(S.fence, { p: '#8A4B30' }, 128, 45);
    [[60, 52], [72, 54], [100, 53], [110, 51]].forEach(([x, y]) => r += runs(S.flower, { r: '#E43B44', y: '#FEE761', g: 'var(--hill-2)' }, x, y));
    [[36, 44], [88, 45], [118, 43]].forEach(([x, y]) => r += runs(S.pine, { a: 'var(--hill-1)', b: 'var(--hill-2)', t: '#5E3020' }, x, y));
    return `<svg class="scene crisp" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" role="img" aria-label="Your home: a small cabin among hills and pine trees">${r}</svg>`;
  }

  window.GawiPixel = { sprite, runs, scene, S };
})();
