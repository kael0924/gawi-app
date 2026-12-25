/* Gawi brand options: icons (part 1) and sign-in styles (part 2). */
const $ = (s, r = document) => r.querySelector(s);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Icon marks (64x64 viewBox, flat shapes only) ---------- */
// A. Habit grid "g": the letter drawn in the squares of a contribution graph.
const G_SHAPE = ['.XXXX', 'X...X', 'X...X', 'X...X', '.XXXX', '....X', 'XXXX.'];
const LV = [3, 4, 2, 4, 3, 4, 1, 3, 4, 2, 4, 3, 2, 4, 3, 4, 2, 3, 4, 3]; // deterministic shades
function markGrid({ on = 'currentColor', off = 'transparent', shades = null } = {}) {
  const s = 7.2, gap = 1.5, w = 5 * s + 4 * gap, h = 7 * s + 6 * gap, ox = (64 - w) / 2, oy = (64 - h) / 2;
  let k = 0, out = '';
  G_SHAPE.forEach((row, r) => [...row].forEach((c, col) => {
    const fill = c === 'X' ? (shades ? shades[LV[k++ % LV.length]] : on) : off;
    if (fill !== 'transparent') out += `<rect x="${(ox + col * (s + gap)).toFixed(2)}" y="${(oy + r * (s + gap)).toFixed(2)}" width="${s}" height="${s}" rx="1.6" fill="${fill}"/>`;
  }));
  return out;
}
// B. Ring "g": a progress ring that nearly closes, with a descender. The dot is "today".
function markRing({ fg = 'currentColor', dot = '#c8452b' } = {}) {
  return `<circle cx="29" cy="27" r="12.5" fill="none" stroke="${fg}" stroke-width="7.5"/>
    <path d="M41.5 16v23.5a12.5 12.5 0 0 1-12.5 12.5h-6" fill="none" stroke="${fg}" stroke-width="7.5" stroke-linecap="round"/>
    <rect x="44" y="9" width="7" height="7" rx="1.6" fill="${dot}"/>`;
}
// C. Tally: four days counted, the fifth stroke closes the week.
function markTally({ fg = 'currentColor', strike = '#c8452b' } = {}) {
  return [17, 26, 35, 44].map(x => `<rect x="${x - 2.6}" y="15" width="5.2" height="34" rx="2.6" fill="${fg}"/>`).join('') +
    `<path d="M11 44.5 51 20.5" stroke="${strike}" stroke-width="5.6" stroke-linecap="round"/>`;
}

const GREEN = ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#2ea043'];
const ICONS = [
  { id: 'grid', name: 'A. Habit grid', rec: true,
    note: 'The letter g made from the same squares as the Progress activity grid. It says "a little every day" without words, and it ties the icon to the screen people will look at most.',
    tile: { bg: '#18181b', mark: () => markGrid({ shades: ['', '#0e4429', '#26a641', '#39d353', '#4ae168'] }) },
    mono: () => markGrid({ on: 'currentColor' }) },
  { id: 'ring', name: 'B. Ring', rec: false,
    note: 'A progress ring that becomes a g, with a small square for today. Warm and friendly; reads well at small sizes.',
    tile: { bg: '#c8452b', mark: () => markRing({ fg: '#fff', dot: '#18181b' }) },
    mono: () => markRing({ fg: 'currentColor', dot: 'var(--brand)' }) },
  { id: 'tally', name: 'C. Tally', rec: false,
    note: 'Four strokes and a fifth that closes the set: the oldest way people count days. Very simple, but less obviously "Gawi".',
    tile: { bg: '#ffffff', border: true, mark: () => markTally({ fg: '#18181b', strike: '#c8452b' }) },
    mono: () => markTally({ fg: 'currentColor', strike: 'var(--brand)' }) },
];
const svg = (inner, size, extra = '') => `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true" ${extra}>${inner}</svg>`;
const tile = (ic, size) => `<span class="tile" style="width:${size}px;height:${size}px;border-radius:${size * 0.225}px;background:${ic.tile.bg};box-shadow:inset 0 0 0 1px ${ic.tile.border ? '#e4e4e7' : 'rgba(255,255,255,.1)'}">${svg(ic.tile.mark(), size * 0.78)}</span>`;
const lockup = (ic, size = 28) => `<span class="lock">${tile(ic, size)}<span class="wm" style="font-size:${size * 0.72}px">gawi</span></span>`;

$('#icon-css').textContent = `
  .tile{display:inline-grid;place-items:center;flex:none}
  .lock{display:inline-flex;align-items:center;gap:10px}
  .wm{font-weight:600;letter-spacing:-.045em;color:var(--fg)}
  .ic-row{display:flex;align-items:center;gap:28px;flex-wrap:wrap;min-height:150px}
  .ic-col{display:grid;justify-items:center;gap:8px;font-size:11px;color:var(--mf)}
  .fav{display:flex;align-items:center;gap:8px;border:1px solid var(--bd);border-radius:8px 8px 0 0;padding:6px 10px;font-size:12px;color:var(--fg2);background:var(--mut)}
  .mono{color:var(--fg)}
  .home{display:grid;grid-template-columns:repeat(4,44px);gap:12px 14px;padding:14px;border-radius:16px;background:var(--mut)}
  .home .app{width:44px;height:44px;border-radius:10px;background:var(--bd)}
`;
$('#icons').innerHTML = ICONS.map(ic => `<section class="opt" id="icon-${ic.id}">
  <div class="opt-h"><b>${ic.name}</b>${ic.rec ? '<span class="tag rec">Recommended</span>' : ''}<p>${ic.note}</p></div>
  <div class="pair">${['lt', 'dk'].map(t => `<div class="th ${t}"><span class="cap">${t === 'lt' ? 'Light' : 'Dark'}</span>
    <div class="ic-row">
      <div class="ic-col">${tile(ic, 96)}App tile</div>
      <div class="ic-col"><div class="home">${'<span class="app"></span>'.repeat(5)}${tile(ic, 44)}${'<span class="app"></span>'.repeat(2)}</div>Home screen</div>
      <div class="ic-col"><span class="fav">${tile(ic, 16)}Today · Gawi</span>Browser tab</div>
      <div class="ic-col">${lockup(ic, 30)}<span class="mono">${svg(ic.mono(), 28)}</span>Wordmark and one-colour mark</div>
    </div></div>`).join('')}</div>
</section>`).join('');

/* ---------- Sign-in styles ---------- */
const form = (ic) => `<div class="lf">
  ${lockup(ic, 26)}
  <h3>Welcome back</h3><p class="sub">Sign in to pick up where you left off.</p>
  <label>Email<span class="in">mika@example.com</span></label>
  <label>Password<span class="in dots">••••••••••</span></label>
  <span class="btn">Sign in</span>
  <p class="alt">New to Gawi? <u>Create an account</u></p>
</div>`;

$('#login-css').textContent = `
  .lg{min-height:440px;padding:0;display:grid}
  .lf{display:grid;gap:10px;align-content:center;padding:28px;max-width:300px;width:100%}
  .lf h3{font-size:20px;letter-spacing:-.02em;margin-top:14px}
  .lf .sub{color:var(--mf);font-size:12.5px;margin-top:-6px}
  .lf label{display:grid;gap:5px;font-size:12.5px;font-weight:500}
  .lf .in{border:1px solid var(--bd);border-radius:7px;padding:7px 10px;font-weight:400;color:var(--fg2);background:var(--bg)}
  .lf .btn{background:var(--pri);color:var(--onpri);border-radius:7px;text-align:center;padding:8px;font-weight:500;font-size:13px;margin-top:4px}
  .lf .alt{font-size:12px;color:var(--mf)}.lf .alt u{color:var(--fg)}
  /* 1. Living grid */
  .lg1{grid-template-columns:1fr 1fr}
  .lg1 .side{background:var(--mut);border-left:1px solid var(--bd);display:grid;align-content:center;gap:14px;padding:24px}
  .lg1 .quote{font-size:17px;font-weight:600;letter-spacing:-.02em;line-height:1.3}
  .lg1 .meta{font-size:12px;color:var(--mf);font-family:'Geist Mono',ui-monospace,monospace}
  .cg{display:grid;grid-auto-flow:column;grid-template-rows:repeat(7,9px);gap:3px;justify-content:start}
  .cg i{width:9px;height:9px;border-radius:2px;background:var(--g0);transition:background .6s ease}
  .cg i.l1{background:var(--g1)}.cg i.l2{background:var(--g2)}.cg i.l3{background:var(--g3)}.cg i.l4{background:var(--g4)}
  .cg i.now{outline:1.5px solid var(--fg);outline-offset:1px}
  /* 2. Ambient squares */
  .lg2{place-items:center;background-color:var(--bg)}
  .lg2 .field{position:absolute;inset:0;display:grid;grid-template-columns:repeat(auto-fill,22px);grid-auto-rows:22px;place-items:center;opacity:.9}
  .lg2 .field i{width:4px;height:4px;border-radius:1px;background:var(--bd)}
  .lg2 .field i.on{animation:blink 5s ease-in-out infinite}
  @keyframes blink{0%,100%{background:var(--bd);transform:scale(1)}40%,60%{background:var(--g3);transform:scale(2.4)}}
  .lg2 .card{position:relative;background:var(--card);border:1px solid var(--bd);border-radius:12px;box-shadow:0 12px 32px -12px rgba(0,0,0,.18)}
  /* 3. Product preview */
  .lg3{grid-template-columns:1fr 1fr}
  .lg3 .side{background:var(--mut);border-left:1px solid var(--bd);display:grid;place-items:center;padding:20px}
  .pv{width:100%;max-width:230px;display:grid;gap:10px}
  .pv .c{background:var(--card);border:1px solid var(--bd);border-radius:10px;padding:12px;display:grid;gap:8px;font-size:12px}
  .pv .row{display:flex;align-items:center;justify-content:space-between;gap:8px}
  .pv .chip{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--bd);border-radius:6px;padding:2px 7px;font-family:'Geist Mono',monospace}
  .pv .bar{height:6px;border-radius:9px;background:var(--bd);overflow:hidden}.pv .bar b{display:block;height:100%;width:0;transition:width 1s ease}
  .pv .ring{--p:0;width:54px;height:54px}
  .pv .hb{display:flex;align-items:center;gap:8px}.pv .bx{width:14px;height:14px;border-radius:4px;border:1.5px solid var(--bd);display:grid;place-items:center;transition:all .3s}
  .pv .bx.ok{background:var(--g3);border-color:var(--g3)}
  .pv .float{position:absolute;font-size:11px;font-weight:600;color:var(--xp);opacity:0;transition:all .9s ease}
  .pv .float.go{opacity:1;transform:translateY(-14px)}
  .flame{width:11px;height:11px;color:var(--streak)}
`;
const SIDE = {
  1: (ic) => `<div class="side"><div class="cg" data-cg></div><p class="quote">Small things,<br>every day.</p><p class="meta"><span data-count>1,284</span> entries this year · Mika</p></div>`,
  3: (ic) => `<div class="side"><div class="pv">
     <div class="c"><div class="row"><b>Water</b><span class="chip" style="color:var(--water)" data-water>1.2 L</span></div>
       <div class="row"><svg class="ring" viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" fill="none" stroke="var(--bd)" stroke-width="4"/><circle data-ring cx="18" cy="18" r="15" fill="none" stroke="var(--water)" stroke-width="4" stroke-linecap="round" stroke-dasharray="0 94.2" transform="rotate(-90 18 18)" style="transition:stroke-dasharray 1s ease"/></svg><span style="color:var(--mf)">Goal 3 L</span></div></div>
     <div class="c" style="position:relative"><div class="row"><b>Level 7</b><span class="chip"><svg class="flame" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-6 1-9z"/></svg><span data-streak>11</span></span></div>
       <div class="bar"><b data-xp style="background:var(--xp)"></b></div><span class="float" data-float style="left:62px;top:8px">+5 XP</span></div>
     <div class="c"><div class="hb"><span class="bx" data-h="0"></span>Read 20 pages</div><div class="hb"><span class="bx" data-h="1"></span>Walk 30 minutes</div><div class="hb"><span class="bx" data-h="2"></span>No soda</div></div>
   </div></div>`,
};
const LOGINS = [
  { n: 1, name: '1. Living grid', rec: true, note: 'Form on the left; on the right your year of activity fills in square by square, with one line of copy. The motion is slow (a square every quarter second) and shows exactly what Gawi is for.' },
  { n: 2, name: '2. Quiet field', rec: false, note: 'A centred card over a field of tiny squares. A few of them light up green and fade, like days being logged somewhere. The calmest option; works the same on phone.' },
  { n: 3, name: '3. Product preview', rec: false, note: 'A small live preview of Today: water filling, a habit being ticked, +5 XP and the streak going from 11 to 12. Explains the app best, but is the busiest.' },
];
const ic0 = ICONS[0];
$('#logins').innerHTML = LOGINS.map(l => `<section class="opt" id="login-${l.n}">
  <div class="opt-h"><b>${l.name}</b>${l.rec ? '<span class="tag rec">Recommended</span>' : ''}<p>${l.note}</p></div>
  <div class="pair">${['lt', 'dk'].map(t => `<div class="th ${t} lg lg${l.n}" data-login="${l.n}"><span class="cap">${t === 'lt' ? 'Light' : 'Dark'}</span>
    ${l.n === 2 ? `<div class="field" data-field></div><div class="card">${form(ic0)}</div>` : `${form(ic0)}${SIDE[l.n](ic0)}`}
  </div>`).join('')}</div>
</section>`).join('');

/* Motion: living grid */
document.querySelectorAll('[data-cg]').forEach((el, idx) => {
  const W = 18, N = W * 7; let seed = 7 + idx;
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const lvl = () => { const r = rnd(); return r < .18 ? 0 : r < .45 ? 1 : r < .7 ? 2 : r < .9 ? 3 : 4; };
  el.innerHTML = '<i></i>'.repeat(N);
  const cells = [...el.children];
  let k = Math.floor(N * .55);
  cells.forEach((c, i) => { if (i < k) c.className = 'l' + lvl(); });
  const count = el.parentElement.querySelector('[data-count]'); let total = 1284;
  const step = () => {
    cells.forEach(c => c.classList.remove('now'));
    if (k >= N) { k = Math.floor(N * .55); cells.forEach((c, i) => c.className = i < k ? 'l' + lvl() : ''); }
    cells[k].className = 'l' + Math.max(1, lvl()); cells[k].classList.add('now'); k++;
    total += 1 + Math.floor(rnd() * 3); count.textContent = total.toLocaleString('en-US');
  };
  if (!reduce) setInterval(step, 260); else cells[k].classList.add('now');
});
/* Motion: quiet field */
document.querySelectorAll('[data-field]').forEach((el, idx) => {
  const n = 30 * 22; el.innerHTML = '<i></i>'.repeat(n);
  let s = 3 + idx; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  [...el.children].forEach(c => { if (r() < .06) { c.className = 'on'; c.style.animationDelay = (r() * 5).toFixed(2) + 's'; c.style.animationDuration = (4 + r() * 4).toFixed(2) + 's'; } });
});
/* Motion: product preview (loops every 6 s) */
document.querySelectorAll('.lg3').forEach(root => {
  const ring = $('[data-ring]', root), water = $('[data-water]', root), xp = $('[data-xp]', root), fl = $('[data-float]', root), st = $('[data-streak]', root), hb = [...root.querySelectorAll('[data-h]')];
  const set = (p, l, x, s, h) => { ring.setAttribute('stroke-dasharray', `${(94.2 * p).toFixed(1)} 94.2`); water.textContent = l; xp.style.width = x + '%'; st.textContent = s; hb.forEach((b, i) => b.classList.toggle('ok', i < h)); };
  const play = () => {
    set(.4, '1.2 L', 62, 11, 1);
    setTimeout(() => set(.7, '2.1 L', 66, 11, 1), 900);
    setTimeout(() => { set(.7, '2.1 L', 70, 11, 2); fl.classList.add('go'); }, 2000);
    setTimeout(() => fl.classList.remove('go'), 3000);
    setTimeout(() => set(1, '3.0 L', 78, 12, 3), 3600);
  };
  if (reduce) set(1, '3.0 L', 78, 12, 3); else { play(); setInterval(play, 6000); }
});
