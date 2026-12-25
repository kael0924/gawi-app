/* Gawi creatures v2: original classic-fantasy companions. Flat cel-shading (clip-path, no gradients),
   thick outer outline + thin inner detail lines, chibi proportions, expressive eyes.
   Placeholder art that sets the style; production art/animation (e.g. Rive) comes from the art decision.
   GawiCreature.svg(kind, { stage: 1|2|3, mood: 'happy'|'cheer'|'sleepy'|'curious', size, variant })
   GawiCreature.egg({ size, crack: 0|1|2, spots }) */
(function () {
  const L = 'var(--c-line)';
  const OW = 4;      // outer outline
  const IW = 2.4;    // inner detail line
  let uid = 0;

  /* ---------- primitives ---------- */
  const ell = (cx, cy, rx, ry) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`;
  /** shape with flat cel-shade: shade colour on the lower-right, base on top-left, optional highlight, outline */
  function cel(d, base, shade, o = {}) {
    const id = 'gc' + (++uid);
    const [dx, dy] = o.off || [-5, -7];
    const hl = o.hl ? `<ellipse cx="${o.hl[0]}" cy="${o.hl[1]}" rx="${o.hl[2]}" ry="${o.hl[3]}" fill="#fff" opacity="${o.hlo || .38}" transform="rotate(${o.hl[4] || -20} ${o.hl[0]} ${o.hl[1]})"/>` : '';
    return `<clipPath id="${id}"><path d="${d}"/></clipPath>
      <path d="${d}" fill="${shade}"/>
      <g clip-path="url(#${id})"><path d="${d}" fill="${base}" transform="translate(${dx} ${dy})"/>${o.inner || ''}${hl}</g>
      <path d="${d}" fill="none" stroke="${L}" stroke-width="${o.w || OW}" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  const flat = (d, fill, w = OW) => `<path d="${d}" fill="${fill}" stroke="${L}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
  const line = (d, c = L, w = IW, op = 1) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`;
  const mirror = d => d.replace(/(-?\d+(?:\.\d+)?)[ ,](-?\d+(?:\.\d+)?)/g, (m, x, y) => `${(160 - x).toFixed(1).replace('.0', '')} ${y}`);

  /* ---------- palettes (variant 1 = rare colourway, cosmetic only) ---------- */
  const PAL = {
    dragon:  [{ b: '#57C489', s: '#35A06A', belly: '#FFE7A6', bs: '#F2C86E', horn: '#FFF3D6', hs: '#E9CF9C', wing: '#9BE0B8', ws: '#6FC596', tip: '#FF8A3D', ts: '#E46A1F' },
              { b: '#EE6B63', s: '#C94A43', belly: '#FFE5C4', bs: '#F5C58F', horn: '#FFF3D6', hs: '#E9CF9C', wing: '#F7ACA6', ws: '#E58881', tip: '#FFC23D', ts: '#E09E12' }],
    serpent: [{ b: '#36B0D8', s: '#1F88AE', belly: '#D7F4FB', bs: '#A9E0EE', fin: '#FFC94D', fs: '#E6A821', spot: '#1F88AE' },
              { b: '#41B994', s: '#2A9373', belly: '#DEF8EE', bs: '#AEE6D1', fin: '#FF9461', fs: '#E2713C', spot: '#2A9373' }],
    phoenix: [{ b: '#FF8038', s: '#E2591B', belly: '#FFDC8F', bs: '#F5BE5A', c1: '#FFC233', c1s: '#E5A10E', c2: '#FF4D3A', c2s: '#D9301F', beak: '#FFC233', bks: '#E09B0A' },
              { b: '#33ADD1', s: '#1E87AA', belly: '#CFF2FA', bs: '#9EDCEB', c1: '#FFC233', c1s: '#E5A10E', c2: '#5BD08F', c2s: '#36AE6D', beak: '#FFC233', bks: '#E09B0A' }],
    griffin: [{ b: '#E4AE4E', s: '#C28B2D', head: '#FFF6E3', hs: '#EBD9B4', wing: '#FFFFFF', wgs: '#E4DCCB', beak: '#FF9F33', bks: '#DB7A12', tuft: '#8C5C24' },
              { b: '#A3AFBD', s: '#7E8B9A', head: '#F6F8FA', hs: '#D9DFE6', wing: '#FFFFFF', wgs: '#DDE2E8', beak: '#FFB640', bks: '#DB9015', tuft: '#566273' }],
    slime:   [{ b: '#FF93B5', s: '#E66D95', belly: '#FFD3E2', bub: '#FFC1D5' }, { b: '#82D67F', s: '#57B254', belly: '#CFF3CD', bub: '#B4EBB1' }],
    golem:   [{ b: '#AEB8C2', s: '#8893A0', belly: '#CDD4DB', moss: '#62C06B', ms: '#3F9C4B', rune: '#2BA2EA' },
              { b: '#CDA683', s: '#A9835F', belly: '#E6CDB4', moss: '#62C06B', ms: '#3F9C4B', rune: '#FF7A33' }],
  };
  const NAMES = { dragon: 'Dragon', serpent: 'Serpent', phoenix: 'Phoenix', griffin: 'Griffin', slime: 'Slime', golem: 'Golem' };
  const STAGE = ['Hatchling', 'Young', 'Grown'];

  /* ---------- face ---------- */
  function face(cx, cy, mood, my, o = {}) {
    const g = o.gap || 15, er = o.er || 7.2;
    const blush = `<ellipse cx="${cx - g - 10}" cy="${cy + 11}" rx="6.5" ry="4.2" fill="#FF7E86" opacity=".5"/><ellipse cx="${cx + g + 10}" cy="${cy + 11}" rx="6.5" ry="4.2" fill="#FF7E86" opacity=".5"/>`;
    const eye = (x, lk = [0, 0]) => `<ellipse cx="${x}" cy="${cy}" rx="${er}" ry="${er + 1.6}" fill="${L}"/>
      <ellipse cx="${x + lk[0]}" cy="${cy + 1.5 + lk[1]}" rx="${er - 2.6}" ry="${er - 2}" fill="#5A3A26"/>
      <circle cx="${x - 2.4 + lk[0]}" cy="${cy - 3.2 + lk[1]}" r="2.9" fill="#fff"/><circle cx="${x + 2.6 + lk[0]}" cy="${cy + 2.8 + lk[1]}" r="1.3" fill="#fff"/>`;
    const arc = (x, up) => line(`M${x - 6.5} ${cy + (up ? 2.5 : -1.5)} Q${x} ${cy + (up ? -6.5 : 5.5)} ${x + 6.5} ${cy + (up ? 2.5 : -1.5)}`, L, 3.8);
    const fang = o.fang ? `<path d="M${cx + 3} ${my + 2.4} l2 4 2 -3.4 Z" fill="#fff" stroke="${L}" stroke-width="1.6" stroke-linejoin="round"/>` : '';
    if (mood === 'cheer') return blush + arc(cx - g, 1) + arc(cx + g, 1) +
      `<path d="M${cx - 10} ${my - 2} Q${cx} ${my + 16} ${cx + 10} ${my - 2} Z" fill="#7A2E2E" stroke="${L}" stroke-width="3" stroke-linejoin="round"/><path d="M${cx - 5} ${my + 6} Q${cx} ${my + 11} ${cx + 5} ${my + 6} Q${cx} ${my + 3} ${cx - 5} ${my + 6}Z" fill="#FF8C8C"/>`;
    if (mood === 'sleepy') return blush + arc(cx - g, 0) + arc(cx + g, 0) +
      `<ellipse cx="${cx}" cy="${my + 1}" rx="3" ry="3.6" fill="${L}"/>
       <text x="${cx + g + 18}" y="${cy - 12}" font-family="Fredoka,Rubik,sans-serif" font-weight="700" font-size="16" fill="${L}">z</text><text x="${cx + g + 29}" y="${cy - 25}" font-family="Fredoka,Rubik,sans-serif" font-weight="700" font-size="11" fill="${L}">z</text>`;
    if (mood === 'curious') return blush + eye(cx - g, [1.6, -1.6]) + eye(cx + g, [1.6, -1.6]) +
      line(`M${cx + g - 6} ${cy - er - 6} Q${cx + g} ${cy - er - 10} ${cx + g + 6} ${cy - er - 7}`, L, 3) + `<ellipse cx="${cx + 1}" cy="${my + 1}" rx="3.2" ry="3.8" fill="${L}"/>`;
    return blush + eye(cx - g) + eye(cx + g) + line(`M${cx - 6} ${my} Q${cx - 3} ${my + 4.5} ${cx} ${my + 1} Q${cx + 3} ${my + 4.5} ${cx + 6} ${my}`, L, 3.2) + fang;
  }

  /* ---------- creatures ---------- */
  const PARTS = {
    dragon(p, st, mood) {
      const big = st >= 2;
      const wing = big ? 'M56 100 C22 92 8 66 18 42 C26 52 34 54 40 54 C38 62 42 66 48 66 C46 76 50 84 58 88 Z' : 'M58 102 C36 98 24 82 30 66 C36 72 42 74 46 72 C46 80 50 86 58 90 Z';
      const ribs = big ? 'M50 90 L26 56 M54 94 L34 74' : 'M52 94 L36 74';
      const hornH = st === 3 ? 26 : st === 2 ? 20 : 15;
      const tailSpikes = st >= 2 ? flat('M114 128 l6 -10 4 10 Z M128 122 l8 -8 2 10 Z', p.tip, 3) : '';
      const backSpikes = st === 3 ? flat('M51 98 L41 90 L46 104 Z M49 114 L38 110 L46 122 Z M109 98 L119 90 L114 104 Z M111 114 L122 110 L114 122 Z', p.tip, 3) : '';
      return `
        <path d="M102 126 C126 136 144 124 144 102" fill="none" stroke="${L}" stroke-width="20" stroke-linecap="round"/>
        <path d="M102 126 C126 136 144 124 144 102" fill="none" stroke="${p.s}" stroke-width="12" stroke-linecap="round"/>
        <path d="M100 123 C122 131 139 121 140 103" fill="none" stroke="${p.b}" stroke-width="6" stroke-linecap="round"/>
        ${tailSpikes}
        ${cel('M144 104 C131 98 132 82 144 75 C155 82 156 98 144 104 Z', p.tip, p.ts, { off: [-3, -4] })}
        ${cel(wing, p.wing, p.ws, { off: [-4, -5], inner: line(ribs, p.ws, 3) })}
        ${cel(mirror(wing), p.wing, p.ws, { off: [-4, -5], inner: line(mirror(ribs), p.ws, 3) })}
        ${backSpikes}
        ${cel(ell(80, 114, 31, 27), p.b, p.s)}
        ${cel('M62 104 C62 94 98 94 98 104 L96 128 C92 138 68 138 64 128 Z', p.belly, p.bs, { off: [-3, -4], w: 0.01, inner: line('M64 110 H96 M64 119 H96 M66 128 H94', p.bs, 2.4) })}
        ${cel(ell(55, 110, 7.5, 10), p.b, p.s, { off: [-2, -3] })}${cel(ell(105, 110, 7.5, 10), p.b, p.s, { off: [-2, -3] })}
        ${cel(ell(62, 139, 12, 7.5), p.s, p.s)}${cel(ell(98, 139, 12, 7.5), p.s, p.s)}
        ${line('M58 142 v-4 M63 143 v-4 M68 142 v-4 M92 142 v-4 M97 143 v-4 M102 142 v-4', L, 2.2)}
        ${cel(`M62 46 C58 ${46 - hornH} 50 ${44 - hornH} 46 ${40 - hornH} C58 ${42 - hornH + 6} 70 ${40 - hornH / 2} 74 42 Z`, p.horn, p.hs, { off: [-2, -3], inner: line(`M54 ${42 - hornH / 2} l6 3`, p.hs, 2.2) })}
        ${cel(mirror(`M62 46 C58 ${46 - hornH} 50 ${44 - hornH} 46 ${40 - hornH} C58 ${42 - hornH + 6} 70 ${40 - hornH / 2} 74 42 Z`), p.horn, p.hs, { off: [-2, -3] })}
        ${st >= 2 ? flat('M72 34 L76 22 L81 32 L86 20 L90 34 Z', p.tip, 3) : ''}
        ${flat('M40 66 L30 60 L40 74 Z', p.b, 3)}${flat(mirror('M40 66 L30 60 L40 74 Z'), p.b, 3)}
        ${cel(ell(80, 66, 40, 34), p.b, p.s, { hl: [62, 46, 12, 7] })}
        <circle cx="70" cy="40" r="3" fill="${p.s}"/><circle cx="90" cy="40" r="3" fill="${p.s}"/><circle cx="80" cy="36" r="2.4" fill="${p.s}"/>
        ${cel(ell(80, 84, 20, 12), p.belly, p.bs, { off: [-2, -3] })}
        <ellipse cx="73" cy="82" rx="2" ry="1.4" fill="${L}"/><ellipse cx="87" cy="82" rx="2" ry="1.4" fill="${L}"/>
        ${face(80, 62, mood, 89, { fang: true })}`;
    },
    serpent(p, st, mood) {
      const fin = st >= 2 ? 'M48 60 C26 46 26 28 38 20 C42 34 48 40 56 46 Z' : 'M50 62 C34 54 32 42 40 34 C44 44 50 50 58 52 Z';
      const finRib = st >= 2 ? 'M48 52 L36 30 M52 50 L44 34' : 'M50 56 L42 42';
      return `
        ${st >= 2 ? cel(ell(80, 136, 47, 13), p.s, p.s) : ''}
        ${cel(ell(80, 128, 41, 13.5), p.b, p.s, { off: [-4, -4], inner: `<circle cx="58" cy="128" r="3" fill="${p.spot}"/><circle cx="102" cy="126" r="3" fill="${p.spot}"/>` })}
        ${st === 3 ? cel('M120 124 L144 114 L132 134 Z', p.fin, p.fs, { off: [-2, -2] }) : ''}
        ${cel(ell(80, 112, 33, 12.5), p.b, p.s, { off: [-4, -4], inner: `<circle cx="64" cy="110" r="2.6" fill="${p.spot}"/><circle cx="96" cy="112" r="2.6" fill="${p.spot}"/>` })}
        ${cel('M64 110 C60 96 64 86 76 82 L92 82 C102 88 102 100 98 110 Z', p.b, p.s, { off: [-4, -3] })}
        ${cel('M74 108 C72 98 74 90 80 86 C88 90 90 100 88 108 Z', p.belly, p.bs, { off: [-2, -2], w: 2.6, inner: line('M74 96 H90 M74 102 H90', p.bs, 2) })}
        ${cel(fin, p.fin, p.fs, { off: [-3, -3], inner: line(finRib, p.fs, 2.4) })}
        ${cel(mirror(fin), p.fin, p.fs, { off: [-3, -3], inner: line(mirror(finRib), p.fs, 2.4) })}
        ${cel(ell(80, 64, 36, 30), p.b, p.s, { hl: [62, 46, 11, 6] })}
        <circle cx="70" cy="40" r="3.4" fill="${p.spot}"/><circle cx="90" cy="40" r="3.4" fill="${p.spot}"/><circle cx="80" cy="37" r="2.6" fill="${p.spot}"/>
        ${cel(ell(80, 81, 19, 9.5), p.belly, p.bs, { off: [-2, -2] })}
        ${face(80, 62, mood, 83)}`;
    },
    phoenix(p, st, mood) {
      const tail = st >= 2 ? ['M108 116 C134 118 148 100 148 80 C136 92 124 96 114 98 Z', 'M106 128 C130 140 148 130 152 110 C138 120 124 120 112 118 Z'] : ['M108 116 C128 120 140 106 142 90 C132 100 122 102 112 102 Z'];
      const crest = st === 3 ? ['M70 40 C60 22 64 8 74 2 C74 18 78 28 80 38 Z', 'M80 38 C80 18 88 6 98 2 C94 18 92 30 88 40 Z', 'M64 46 C50 34 48 20 54 12 C58 26 64 34 70 42 Z'] : ['M72 42 C66 28 68 16 75 10 C75 24 78 32 80 40 Z', 'M80 40 C82 26 89 16 98 14 C93 26 91 34 88 42 Z'];
      return `
        ${tail.map(t => cel(t, p.c2, p.c2s, { off: [-3, -4] })).join('')}
        ${crest.map(t => cel(t, p.c1, p.c1s, { off: [-2, -3] })).join('')}
        ${cel(ell(80, 96, 43, 43), p.b, p.s, { hl: [60, 70, 14, 8] })}
        ${cel('M58 104 C58 92 102 92 102 104 C102 124 92 134 80 134 C68 134 58 124 58 104 Z', p.belly, p.bs, { off: [-3, -4], w: 0.01,
          inner: line('M60 106 q6 6 12 0 q6 6 12 0 q6 6 12 0 M62 118 q6 6 12 0 q6 6 12 0 q6 6 12 0', p.bs, 2.4) })}
        ${cel('M38 98 C24 94 22 78 30 68 C34 82 44 84 52 86 Z', p.s, p.s, { inner: line('M36 92 q4 -4 8 -2', p.b, 2.4) })}
        ${cel(mirror('M38 98 C24 94 22 78 30 68 C34 82 44 84 52 86 Z'), p.s, p.s)}
        ${line('M70 138 V148 M65 148 h10 M90 138 V148 M85 148 h10', p.beak, 4.4)}
        ${cel('M72 84 C72 80 88 80 88 84 L80 98 Z', p.beak, p.bks, { off: [-2, -3], w: 3 })}
        ${line('M74 88 H86', p.bks, 2)}
        ${face(80, 72, mood, 102, { gap: 16 })}`;
    },
    griffin(p, st, mood) {
      const wing = st >= 2 ? 'M48 104 C16 96 6 68 18 48 C24 60 32 64 40 66 C38 74 40 80 44 82 C44 90 46 98 52 100 Z' : 'M50 104 C30 100 22 84 28 70 C34 78 40 80 46 82 C46 90 48 96 54 100 Z';
      const feathers = st >= 2 ? 'M22 58 q8 6 18 6 M24 76 q10 4 20 4 M34 92 q8 2 14 2' : 'M30 80 q8 4 16 4 M38 94 q6 2 12 2';
      return `
        ${st === 3 ? line('M108 128 C128 134 140 124 138 110', L, 5) + cel(ell(140, 104, 7, 9), p.tuft, p.tuft) : line('M108 128 C124 132 134 124 134 114', L, 5)}
        ${cel(wing, p.wing, p.wgs, { off: [-4, -5], inner: line(feathers, p.wgs, 2.6) })}
        ${cel(mirror(wing), p.wing, p.wgs, { off: [-4, -5], inner: line(mirror(feathers), p.wgs, 2.6) })}
        ${cel(ell(80, 114, 32, 26), p.b, p.s)}
        ${cel(ell(62, 139, 12, 7.5), p.b, p.s, { off: [-2, -2] })}${cel(ell(98, 139, 12, 7.5), p.b, p.s, { off: [-2, -2] })}
        ${line('M58 142 v-4 M63 143 v-4 M68 142 v-4 M92 142 v-4 M97 143 v-4 M102 142 v-4', L, 2.2)}
        ${cel('M52 92 q7 10 14 0 q7 10 14 0 q7 10 14 0 q7 10 14 0 L108 86 L52 86 Z', p.head, p.hs, { off: [-2, -2], w: 3 })}
        ${cel('M56 46 L48 20 L70 38 Z', p.tuft, p.tuft)}${cel(mirror('M56 46 L48 20 L70 38 Z'), p.tuft, p.tuft)}
        ${cel(ell(80, 66, 38, 33), p.head, p.hs, { hl: [62, 46, 11, 6] })}
        ${cel('M46 68 C48 50 62 36 80 34 C98 36 112 50 114 68 C104 58 94 54 80 54 C66 54 56 58 46 68 Z', p.b, p.s, { off: [-2, -3] })}
        ${cel('M70 80 C70 72 90 72 90 80 C90 90 84 96 80 100 C76 96 70 90 70 80 Z', p.beak, p.bks, { off: [-2, -3], w: 3 })}
        ${line('M72 84 Q80 88 88 84', p.bks, 2)}
        ${face(80, 68, mood, 106, { gap: 16 })}`;
    },
    slime(p, st, mood) {
      const h = st === 1 ? 54 : st === 2 ? 46 : 40;
      const d = `M26 134 C24 ${h + 32} 50 ${h} 80 ${h} C110 ${h} 136 ${h + 32} 134 134 C122 141 110 133 100 139 C90 146 76 135 64 141 C52 146 38 137 26 134 Z`;
      return `
        ${cel(d, p.b, p.s, { off: [-6, -8], hl: [56, h + 22, 14, 8, -28], hlo: .55,
          inner: `<circle cx="104" cy="${h + 40}" r="7" fill="${p.bub}" opacity=".8"/><circle cx="96" cy="118" r="4.5" fill="${p.bub}" opacity=".8"/><circle cx="52" cy="112" r="5" fill="${p.bub}" opacity=".7"/><ellipse cx="80" cy="132" rx="40" ry="6" fill="${p.s}" opacity=".6"/>` })}
        <circle cx="70" cy="${h + 14}" r="3" fill="#fff" opacity=".8"/>
        ${st >= 2 ? `${cel(ell(128, 140, 6, 5), p.b, p.s, { off: [-1, -2], w: 3 })}` : ''}
        ${st === 3 ? cel(`M60 ${h + 4} L64 ${h - 14} L72 ${h - 4} L80 ${h - 18} L88 ${h - 4} L96 ${h - 14} L100 ${h + 4} Z`, '#FFC94D', '#E5A10E', { off: [-2, -3] }) + `<circle cx="80" cy="${h - 8}" r="2.6" fill="#FF7E86"/>` : ''}
        ${face(80, 96, mood, 114, { gap: 16 })}`;
    },
    golem(p, st, mood) {
      const arm = st >= 2 ? 'M28 92 H46 V132 A9 9 0 0 1 28 132 Z' : 'M34 98 H48 V126 A7 7 0 0 1 34 126 Z';
      const armR = st >= 2 ? 'M114 92 H132 V132 A9 9 0 0 1 114 132 Z' : 'M112 98 H126 V126 A7 7 0 0 1 112 126 Z';
      return `
        ${cel(arm, p.b, p.s, { off: [-3, -3], inner: line(st >= 2 ? 'M30 110 l10 4' : 'M36 110 l8 3', p.s, 2.4) })}
        ${cel(armR, p.b, p.s, { off: [-3, -3] })}
        ${cel(ell(62, 142, 13, 6), p.s, p.s)}${cel(ell(98, 142, 13, 6), p.s, p.s)}
        ${cel('M44 100 a16 16 0 0 1 16 -16 h40 a16 16 0 0 1 16 16 v26 a16 16 0 0 1 -16 16 h-40 a16 16 0 0 1 -16 -16 Z', p.b, p.s, {
          inner: `<rect x="58" y="96" width="44" height="30" rx="10" fill="${p.belly}"/>` + line('M108 92 l-6 8 4 6 M50 124 l8 -4', p.s, 2.6) })}
        ${st === 3 ? `<path d="M80 101 l9 10 -9 10 -9 -10 Z" fill="${p.rune}" stroke="${L}" stroke-width="3" stroke-linejoin="round"/>` : line('M72 104 h16 M80 104 v16', p.rune, 3)}
        ${cel('M48 50 a18 18 0 0 1 18 -18 h28 a18 18 0 0 1 18 18 v20 a18 18 0 0 1 -18 18 h-28 a18 18 0 0 1 -18 -18 Z', p.b, p.s, { hl: [62, 42, 10, 5],
          inner: line('M100 66 l7 -5 M98 76 l9 2', p.s, 2.6) })}
        ${cel('M50 48 C56 30 76 26 92 30 C104 32 112 38 110 48 C100 42 94 46 86 42 C76 38 62 48 50 48 Z', p.moss, p.ms, { off: [-2, -3], w: 3 })}
        ${cel('M88 30 C90 20 98 16 104 18 C102 26 96 30 88 30 Z', p.moss, p.ms, { off: [-1, -2], w: 2.6 })}
        ${face(80, 62, mood, 78, { gap: 14 })}`;
    },
  };

  function svg(kind, o = {}) {
    const { stage = 1, mood = 'happy', size = 160, variant = 0, label } = o;
    const pal = PAL[kind] || PAL.dragon;
    const p = pal[variant] || pal[0];
    const s = [0.8, 0.9, 1][stage - 1];
    const lab = label || `${NAMES[kind]}, ${STAGE[stage - 1].toLowerCase()}, ${mood}`;
    return `<svg viewBox="0 0 160 160" width="${size}" height="${size}" role="img" aria-label="${lab}" class="creature">
      <ellipse cx="80" cy="149" rx="${46 * s}" ry="7" fill="var(--c-line)" opacity=".13"/>
      <g transform="translate(80 149) scale(${s}) translate(-80 -149)">${PARTS[kind](p, stage, mood)}</g></svg>`;
  }

  function egg(o = {}) {
    const { size = 160, crack = 0, spots = 'var(--accent)', label = 'Mystery egg' } = o;
    const d = 'M80 16 C113 16 126 72 126 100 C126 129 105 147 80 147 C55 147 34 129 34 100 C34 72 47 16 80 16 Z';
    const cr = crack >= 1 ? line('M50 86 L61 77 L70 88 L80 75 L90 88 L99 77 L110 86', L, 3.6) : '';
    const cr2 = crack >= 2 ? line('M80 75 L85 62 L78 53 M99 77 L106 68 M61 77 L56 70', L, 3) : '';
    return `<svg viewBox="0 0 160 160" width="${size}" height="${size}" role="img" aria-label="${label}" class="creature egg">
      <ellipse cx="80" cy="149" rx="42" ry="7" fill="var(--c-line)" opacity=".13"/>
      ${cel(d, '#FFF5E0', '#EED9B2', { off: [-7, -8], hl: [62, 44, 8, 13, 20], hlo: .8,
        inner: `<circle cx="64" cy="58" r="10" fill="${spots}"/><circle cx="99" cy="70" r="7" fill="${spots}"/><circle cx="58" cy="114" r="8" fill="${spots}"/><circle cx="103" cy="116" r="11" fill="${spots}"/><circle cx="84" cy="96" r="5.5" fill="${spots}"/><path d="${d}" fill="#000" opacity=".08" transform="translate(9 9)"/>` })}
      ${cr}${cr2}</svg>`;
  }

  window.GawiCreature = { svg, egg, KINDS: Object.keys(PARTS), NAMES, STAGE };
})();
