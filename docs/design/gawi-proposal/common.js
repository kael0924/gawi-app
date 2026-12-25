/* Gawi design proposal — shared chrome + helpers. Needs site-pages.js and icons.js loaded first.
   Mode B (new product): no Current column. Global toggles: Screen, Type, Theme, Accent. */
(function () {
  const CFG = window.PX_CONFIG;
  const PAGES = CFG.pages, GROUPS = CFG.groups;
  const KEY = (CFG.storeKey || 'px') + '-';
  const root = document.documentElement, body = document.body;
  const page = body.dataset.page || 'index';
  const toggles = body.dataset.toggles !== 'none';
  const idx = PAGES.findIndex(p => p.id === page);

  const store = {
    get(k, d) { try { return localStorage.getItem(KEY + k) || d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(KEY + k, v); } catch (e) {} },
  };

  let top = null;
  /* ---- accent: presets + custom, with contrast-checked text colour ---- */
  const ACCENTS = CFG.accents;
  const hexRgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const lum = h => hexRgb(h).map(c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }).reduce((a, c, i) => a + c * [.2126, .7152, .0722][i], 0);
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  function setAccent(hex, save = true) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return null;
    const onWhite = contrast(hex, '#FFFFFF'), onInk = contrast(hex, '#2A1B12');
    root.style.setProperty('--accent', hex);
    root.style.setProperty('--on-accent', onWhite >= 3 || onWhite >= onInk ? '#FFFFFF' : '#2A1B12');
    if (save) store.set('accent', hex);
    const paper = root.dataset.theme === 'dark' ? '#1F1712' : '#F7E8C8';
    const r = { hex, text: Math.max(onWhite, onInk), vsPaper: contrast(hex, paper) };
    document.dispatchEvent(new CustomEvent('px:accent', { detail: r }));
    syncSeg();
    return r;
  }

  body.dataset.device = store.get('device', body.dataset.deviceDefault || 'desktop');
  root.dataset.type = store.get('type', 'a');
  root.dataset.theme = store.get('theme', 'light');
  root.dataset.motion = store.get('motion', 'on');
  setAccent(store.get('accent', ACCENTS[0].hex), false);

  const seg = (name, opts, cur) =>
    `<span><label>${name}</label><span class="seg" data-ctl="${name}">${opts
      .map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join('')}</span></span>`;

  top = document.createElement('header');
  top.className = 'px-top';
  top.innerHTML = `
    <div class="px-row">
      <h1><a href="index.html">${CFG.title}</a></h1>
      ${toggles ? seg('Screen', [['desktop', 'Desktop'], ['phone', 'Phone']], body.dataset.device) : ''}
      ${body.dataset.notype ? '' : seg('Type', [['a', 'A · Jersey 15 titles + Atkinson'], ['b', 'B · All Jersey 15']], root.dataset.type)}
      ${seg('Theme', [['light', 'Light'], ['dark', 'Dark']], root.dataset.theme)}
      ${seg('Accent', ACCENTS.map(a => [a.hex, `<i class="sw" style="background:${a.hex}"></i>${a.name}`]), store.get('accent', ACCENTS[0].hex))}
    </div>
    <nav class="px-nav" aria-label="Proposal sections">${(() => {
      const link = p => `<a href="${p.file}" ${p.id === page ? 'aria-current="page"' : ''}>${p.title}</a>`;
      const grp = (g, label) => { let n = 0; return `<span class="px-grp"><span class="px-gl">${label}</span>${PAGES.filter(p => p.group === g).map(p => link({ ...p, title: g.toUpperCase() + (++n) + ' ' + p.title })).join('')}</span>`; };
      return (PAGES[0] ? link(PAGES[0]) : '') + Object.entries(GROUPS).map(([g, l]) => grp(g, l)).join('');
    })()}</nav>`;
  body.prepend(top);

  function syncSeg() {
    if (!top) return;
    const cur = (root.style.getPropertyValue('--accent') || '').trim().toLowerCase();
    top.querySelectorAll('[data-ctl=Accent] button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v.toLowerCase() === cur));
  }
  syncSeg();

  top.addEventListener('click', e => {
    const b = e.target.closest('.seg button');
    if (!b) return;
    const ctl = b.parentElement.dataset.ctl, v = b.dataset.v;
    if (ctl !== 'Accent') b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
    if (ctl === 'Screen') { body.dataset.device = v; store.set('device', v); }
    if (ctl === 'Type') { root.dataset.type = v; store.set('type', v); }
    if (ctl === 'Theme') { root.dataset.theme = v; store.set('theme', v); setAccent(store.get('accent', ACCENTS[0].hex), false); }
    if (ctl === 'Accent') setAccent(v);
    document.dispatchEvent(new CustomEvent('px:change', { detail: { ctl, v } }));
  });

  if (idx >= 0) {
    const prev = PAGES[idx - 1], next = PAGES[idx + 1];
    const pager = document.createElement('nav');
    pager.className = 'px-pager';
    pager.setAttribute('aria-label', 'Previous and next section');
    pager.innerHTML = `${prev ? `<a href="${prev.file}"><small>Previous</small><b>${prev.title}</b></a>` : '<span></span>'}
      ${next ? `<a href="${next.file}" style="text-align:right"><small>Next</small><b>${next.title}</b></a>` : '<span></span>'}`;
    body.append(pager);
  }

  const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', minimumFractionDigits: 2 });
  const pesoWhole = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 0 });
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  window.PX = {
    store, setAccent, contrast, accents: ACCENTS, esc,
    /** pixelarticons icon (24px grid, crisp). Functional use only. */
    icon(name, cls = 'ico') {
      const p = (window.GAWI_ICONS || {})[name];
      if (!p) console.warn('icon missing', name);
      return `<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">${p || ''}</svg>`;
    },
    /** centavos → "₱1,250.00" (money is stored as integer centavos) */
    peso: (c, whole) => (whole ? pesoWhole : peso).format(c / 100),
    num: (n, d = 0) => Number(n).toLocaleString('en-PH', { minimumFractionDigits: d, maximumFractionDigits: d }),
    isPhone: () => body.dataset.device === 'phone',
    /** goal / level-up celebration: confetti (squares + circles, never stars) inside the frame */
    celebrate(frame, opts) { if (root.dataset.motion === 'off') return; if (window.MX && window.MX.celebrate) window.MX.celebrate(frame, opts); },
    /** floating "+10 XP" above an element */
    floatXP(el, text = '+10 XP') {
      const f = el.closest('.frame'); if (!f) return;
      const r = el.getBoundingClientRect(), fr = f.getBoundingClientRect();
      const n = document.createElement('span'); n.className = 'float-xp'; n.textContent = text;
      n.style.left = (r.left - fr.left + r.width / 2 - 24) + 'px'; n.style.top = (r.top - fr.top + f.scrollTop - 8) + 'px';
      f.append(n); setTimeout(() => n.remove(), 1200);
    },
    /** toast inside a frame; uses the live Sonner bundle when present */
    toast(msg, frame, action) {
      if (window.MX && window.MX.toast) return window.MX.toast(msg, action);
      const f = frame || document.querySelector('.frame');
      if (!f) return;
      f.querySelectorAll('.toast').forEach(t => t.remove());
      const t = document.createElement('div');
      t.className = 'toast'; t.setAttribute('role', 'status');
      t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
      if (action) t.querySelector('button').onclick = () => { action.onClick(); t.remove(); };
      f.append(t); setTimeout(() => t.remove(), 3200);
    },
    /**
     * View tab row for one section. views: [{ id, label }]; render(viewId, frameEl).
     * Returns { show(id) } so controls inside the mockup can switch the view too.
     */
    viewRow(sec, views, render) {
      const row = sec.querySelector('.viewrow [role=tablist]');
      const frame = sec.querySelector('.cmp-col.pro .frame');
      row.innerHTML = views.map(v => `<button type="button" role="tab" data-v="${v.id}" aria-selected="false" tabindex="-1">${v.label}</button>`).join('');
      let current = views[0].id;
      const show = id => {
        const v = views.find(x => x.id === id) || views[0];
        current = v.id;
        row.querySelectorAll('[role=tab]').forEach(b => { const on = b.dataset.v === v.id; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
        render(v.id, frame);
        document.dispatchEvent(new CustomEvent('px:render', { detail: { frame } }));
      };
      row.addEventListener('click', e => { const b = e.target.closest('[role=tab]'); if (b) show(b.dataset.v); });
      row.addEventListener('keydown', e => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        const tabs = [...row.querySelectorAll('[role=tab]')], i = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
        const n = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
        tabs[n].focus(); show(tabs[n].dataset.v); e.preventDefault();
      });
      document.addEventListener('px:change', e => { if (e.detail.ctl === 'Screen') show(current); });
      show(views[0].id);
      return { show, get current() { return current; } };
    },
  };
})();
