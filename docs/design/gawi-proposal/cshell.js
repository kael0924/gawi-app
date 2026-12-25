/* Gawi app shell (Direction A: clean + subtle game). Shared by every screen page.
   Needs: site-pages.js, icons-lucide.js, common.js (PX) loaded first; clean.css on the page; lib/mx.js last.

   GawiShell.html({ active, crumb, body })   → full app markup for a .frame (sidebar, top bar, phone tab bar)
   GawiShell.bind(frame, { rerender })       → wires nav, workspace menu, Quick log, search, bell, account, Escape
   GawiShell.L(name, cls)                    → Lucide icon <svg> (stroke)
   GawiShell.bar(pct, fill)                  → shadcn-style Progress
   GawiShell.float(frame, el, text)          → small "+10 XP" float above el
   GawiShell.dialog(frame, { title, desc, body, footer, wide }) → modal on desktop, bottom sheet on phone; returns the element
   GawiShell.menu(frame, anchorEl, html)     → dropdown positioned under anchorEl inside the frame
   GawiShell.close(frame)                    → removes every overlay
   GawiShell.state                           → { ws, level, xp, next, streak } shared sample player state
   GawiShell.isPersonal()
   Overlay buttons: data-x="close" closes. Sample persona and data are invented. */
(function () {
  const L = (n, c = 'ic') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true">${(window.LUCIDE || {})[n] || ''}</svg>`;
  const bar = (pct, fill) => `<div class="progress" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${Math.max(0, Math.min(100, pct))}%;--fill:${fill || 'var(--primary)'}"></i></div>`;

  // id → page file. Pages not listed are designed but live on another page (toast explains).
  const NAV = [
    ['Overview', [['today', 'Today', 'house', 'today.html'], ['progress', 'Progress', 'trophy', 'progress.html'], ['review', 'Review', 'chart-column', 'review.html']]],
    ['Track', [['trackers', 'Trackers', 'target', 'trackers.html', 1], ['food', 'Food', 'utensils', 'food.html', 1]]],
    ['Plan', [['goals', 'Goals', 'flag', 'goals.html'], ['tasks', 'Tasks', 'list-todo', 'tasks.html', 0, 2], ['calendar', 'Calendar', 'calendar', 'calendar.html']]],
    ['Money', [['money', 'Money', 'wallet', 'money.html']]],
    ['Write', [['notes', 'Notes', 'sticky-note', 'notes.html'], ['diary', 'Diary', 'book-open', 'diary.html', 1]]],
  ];
  const FILES = Object.fromEntries(NAV.flatMap(([, it]) => it.map(i => [i[0], i[3]])).concat([['settings', 'settings.html']]));
  const LABELS = Object.fromEntries(NAV.flatMap(([, it]) => it.map(i => [i[0], i[1]])).concat([['settings', 'Settings']]));
  const WS = [{ id: 'personal', name: 'Personal', note: 'Private workspace', mono: 'g' }, { id: 'household', name: 'Household', note: 'Shared with Paolo', mono: 'H' }];
  const state = { ws: PX.store.get('ws', 'personal'), level: 7, xp: 340, next: 500, streak: 12 };
  const ws = () => WS.find(w => w.id === state.ws) || WS[0];
  const isPersonal = () => state.ws === 'personal';

  function side(active) {
    return `<aside class="side" aria-label="Main">
      <button class="wsb" data-sh="ws" aria-haspopup="menu" aria-expanded="false"><span class="logo">${ws().mono}</span><span style="flex:1;min-width:0"><b>${ws().name}</b><small>${ws().note}</small></span>${L('chevrons-up-down', 'ic sm')}</button>
      ${NAV.map(([g, items]) => {
        const vis = items.filter(i => !(i[4] && !isPersonal()));
        return vis.length ? `<div class="grp">${g}</div>${vis.map(([id, l, ic, , , ct]) => `<a href="${FILES[id]}" class="it" data-nav="${id}" ${id === active ? 'aria-current="page"' : ''}>${L(ic)}${l}${id === 'progress' ? `<span class="r pill">Lv ${state.level}</span>` : ct ? `<span class="r">${ct}</span>` : ''}</a>`).join('')}` : '';
      }).join('')}
      <div style="flex:1"></div>
      <a href="settings.html" class="it" data-nav="settings" ${active === 'settings' ? 'aria-current="page"' : ''}>${L('settings')}Settings</a>
      <button class="user" data-sh="account"><span class="av">MS</span><span style="flex:1;min-width:0"><b style="font-size:13px;font-weight:500;display:block">Mika Santos</b><small class="muted" style="font-size:12px">mika@example.com</small></span>${L('chevrons-up-down', 'ic sm')}</button>
    </aside>`;
  }
  function top(crumb) {
    return `<header class="top">
      <button class="btn ghost icon sm only-desktop" data-sh="sidebar" aria-label="Toggle sidebar">${L('panel-left')}</button>
      <button class="btn ghost icon sm only-phone" data-sh="more" aria-label="Menu">${L('menu')}</button>
      <span class="crumb"><span class="only-desktop">${ws().name}</span><span class="only-desktop">/</span><b>${crumb}</b></span>
      <span class="grow"></span>
      <a href="progress.html" class="hud-chip only-desktop" title="${state.streak}-day streak · Level ${state.level}, ${state.xp} of ${state.next} XP">${L('flame', 'ic sm')}<b class="num">${state.streak}</b><span class="sep"></span><b>Lv ${state.level}</b><span class="mini">${bar(state.xp / state.next * 100, 'var(--xp)')}</span></a>
      <button class="search only-desktop" data-sh="search">${L('search')}Search…<kbd>⌘K</kbd></button>
      <button class="btn primary sm" data-sh="log">${L('plus')}<span class="only-desktop">Quick log</span><span class="only-phone">Log</span></button>
      <button class="btn ghost icon sm" data-sh="bell" aria-label="Reminders">${L('bell')}</button>
    </header>`;
  }
  function tabbar(active) {
    const t = [['today', 'Today', 'house'], ['trackers', 'Track', 'target'], ['log', '', 'plus'], ['money', 'Money', 'wallet'], ['more', 'More', 'ellipsis']];
    return `<nav class="tabbar" aria-label="Main">${t.map(([id, l, ic]) => {
      if (id === 'log') return `<button class="log" data-sh="log" aria-label="Quick log"><span class="k">${L('plus')}</span></button>`;
      if (id === 'more') return `<button data-sh="more" ${!['today', 'trackers', 'money'].includes(active) ? 'aria-current="page"' : ''}>${L(ic, 'ic lg')}<span>${l}</span></button>`;
      if (id === 'trackers' && !isPersonal()) return `<a href="tasks.html" data-nav="tasks" ${active === 'tasks' ? 'aria-current="page"' : ''}>${L('list-todo', 'ic lg')}<span>Tasks</span></a>`;
      return `<a href="${FILES[id]}" data-nav="${id}" ${id === active ? 'aria-current="page"' : ''}>${L(ic, 'ic lg')}<span>${l}</span></a>`;
    }).join('')}</nav>`;
  }
  function html({ active = 'today', crumb, body = '' }) {
    return `<div class="app">${side(active)}<div class="main">${top(crumb || LABELS[active] || '')}<main class="page" style="flex:1">${body}</main>${tabbar(active)}</div></div>`;
  }

  /* ---------- overlays ---------- */
  function close(frame) { frame.querySelectorAll('[data-ov]').forEach(n => n.remove()); frame.querySelectorAll('[aria-expanded=true]').forEach(n => n.setAttribute('aria-expanded', 'false')); }
  function dialog(frame, { title, desc = '', body = '', footer = '', wide = false, label }) {
    close(frame);
    const ph = PX.isPhone(), w = document.createElement('div');
    w.dataset.ov = '1'; w.className = ph ? 'sheet-bg' : 'overlay';
    const inner = `<header><div><h4>${title}</h4>${desc ? `<p class="muted" style="margin:4px 0 0;font-size:13px">${desc}</p>` : ''}</div><button class="btn ghost icon sm" data-x="close" aria-label="Close">${L('x')}</button></header>
      <div class="body">${body}</div>${footer ? `<footer>${footer}</footer>` : ''}`;
    w.innerHTML = ph ? `<div class="sheet" role="dialog" aria-modal="true" aria-label="${label || title}"><div class="grab"></div>${inner}</div>`
      : `<div class="modal" role="dialog" aria-modal="true" aria-label="${label || title}" style="${wide ? 'width:min(680px,100%)' : ''}">${inner}</div>`;
    frame.append(w);
    const f = w.querySelector('input,textarea,select,button:not([data-x])'); if (f) f.focus();
    return w;
  }
  function menu(frame, anchor, inner, width = 240) {
    close(frame);
    const r = anchor.getBoundingClientRect(), fr = frame.getBoundingClientRect();
    const m = document.createElement('div');
    m.className = 'menu'; m.dataset.ov = '1'; m.setAttribute('role', 'menu');
    const left = Math.min(r.left - fr.left, fr.width - width - 8);
    m.style.cssText = `left:${Math.max(8, left)}px;top:${r.bottom - fr.top + frame.scrollTop + 4}px;width:${width}px`;
    m.innerHTML = inner;
    frame.append(m); anchor.setAttribute('aria-expanded', 'true');
    const f = m.querySelector('button'); if (f) f.focus();
    return m;
  }
  function float(frame, el, text) {
    if (!el) return;
    const r = el.getBoundingClientRect(), f = frame.getBoundingClientRect();
    const s = document.createElement('span'); s.className = 'float-xp'; s.textContent = text;
    s.style.left = (r.left - f.left + r.width / 2 - 20) + 'px'; s.style.top = (r.top - f.top + frame.scrollTop - 6) + 'px';
    frame.append(s); setTimeout(() => s.remove(), 1100);
  }
  function quickLog(frame, ctx) {
    dialog(frame, { title: 'Quick log', desc: 'Type or speak in English or Taglish. Nothing is saved until you confirm.',
      body: `<div class="input"><input aria-label="What did you do?" value="uminom ng 500ml, 180 lunch sa GCash, slept 11 to 6:30"><button class="btn ghost icon sm" data-sh="mic" aria-label="Voice">${L('mic')}</button></div>
        <p style="margin:14px 0 6px;font-size:13px;font-weight:500">We understood 3 entries</p>
        <div class="card">${[['droplet', 'var(--d-water)', 'Water', '+500 ml', 'Trackers · today 2:14 PM'], ['receipt', 'var(--d-money)', 'Expense', PX.peso(18000), 'Food › Dining out · GCash'], ['moon', 'var(--d-sleep)', 'Sleep', '7h 30m', 'Last night, 11:00 PM – 6:30 AM']]
          .map(([ic, c, a, b, d]) => `<label class="row"><input type="checkbox" class="check" checked><span style="color:${c};display:inline-flex">${L(ic)}</span><span style="flex:1;min-width:0"><b style="font-weight:500">${a}</b> <span class="num">${b}</span><br><small class="muted">${d}</small></span><button class="btn ghost sm" type="button" data-sh="qledit">Edit</button></label>`).join('')}</div>`,
      footer: `<button class="btn" data-x="close">Cancel</button><button class="btn primary" data-sh="qlsave">Save 3 entries</button>` });
  }
  function more(frame) {
    const items = NAV.flatMap(([, it]) => it).filter(i => !(i[4] && !isPersonal())).concat([['settings', 'Settings', 'settings', 'settings.html']]);
    dialog(frame, { title: 'Menu', label: 'Menu',
      body: `<button class="btn" data-sh="ws" style="width:100%;justify-content:space-between;margin-bottom:12px"><span style="display:flex;gap:8px;align-items:center"><span class="logo-s">${ws().mono}</span>${ws().name}</span>${L('chevrons-up-down', 'ic sm')}</button>
        <div class="more-grid">${items.map(([id, l, ic, f]) => `<a href="${f}" class="btn" data-nav="${id}">${L(ic, 'ic lg')}<span>${l}</span></a>`).join('')}</div>` });
  }
  function wsMenu(frame, btn) {
    menu(frame, btn, `<div class="lbl">Workspaces</div>${WS.map(w => `<button class="mi" role="menuitemradio" aria-checked="${w.id === state.ws}" data-ws="${w.id}"><span class="logo-s">${w.mono}</span><span style="flex:1"><b style="font-weight:500">${w.name}</b><br><small class="muted">${w.note}</small></span>${w.id === state.ws ? L('check', 'ic sm') : ''}</button>`).join('')}
      <hr><button class="mi" data-sh="newws">${L('plus', 'ic sm')}New shared workspace</button><button class="mi" data-sh="invite">${L('user-plus', 'ic sm')}Invite to Household</button>`, 260);
  }

  function bind(frame, ctx = {}) {
    if (frame.dataset.shell) return;
    frame.dataset.shell = '1';
    const T = m => PX.toast(m, frame);
    frame.addEventListener('click', e => {
      if (e.target.classList.contains('overlay') || e.target.classList.contains('sheet-bg')) return close(frame);
      if (e.target.closest('[data-x=close]')) return close(frame);
      const wsb = e.target.closest('[data-ws]');
      if (wsb) {
        state.ws = wsb.dataset.ws; PX.store.set('ws', state.ws); close(frame); ctx.rerender && ctx.rerender();
        return T(isPersonal() ? 'Switched to Personal' : 'Switched to Household. Health, food and diary stay in Personal');
      }
      const nav = e.target.closest('[data-nav]');
      if (nav) {
        const f = FILES[nav.dataset.nav];
        if (f && location.pathname.endsWith('/' + f)) { e.preventDefault(); close(frame); return; }
        return; // real link: navigates to the page
      }
      const s = e.target.closest('[data-sh]');
      if (!s) { if (!e.target.closest('.menu')) frame.querySelectorAll('.menu[data-ov]').forEach(n => n.remove()); return; }
      e.preventDefault();
      const k = s.dataset.sh;
      if (k === 'ws') return wsMenu(frame, s);
      if (k === 'log') return quickLog(frame, ctx);
      if (k === 'more') return more(frame);
      if (k === 'qlsave') { close(frame); state.xp += 30; ctx.onQuickLog ? ctx.onQuickLog() : ctx.rerender && ctx.rerender(); PX.toast('3 entries saved · +30 XP', frame, { label: 'Undo', onClick: () => T('Undone. Nothing was saved') }); return; }
      const msg = { search: 'Command menu (⌘K): search entries, notes, transactions and jump anywhere', bell: '2 reminders: Water at 3 PM · Meralco due Dec 28', account: 'Account menu: profile, security, theme, sign out', sidebar: 'Sidebar collapses to icons (⌘B)', mic: 'Voice capture arrives in Phase 1c', qledit: 'Opens that entry\'s form, pre-filled', newws: 'New workspace: name it, then invite members', invite: 'Invite by email. They join as Member' }[k];
      if (msg) { if (['newws', 'invite'].includes(k)) close(frame); T(msg); }
    });
    frame.addEventListener('keydown', e => {
      if (e.key === 'Escape') close(frame);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); T('Command menu (⌘K)'); }
    });
  }

  window.GawiShell = { html, bind, L, bar, float, dialog, menu, close, state, isPersonal, FILES };
})();
