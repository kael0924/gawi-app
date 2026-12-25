/* Gawi app shell mock — shared by every screen page.
   GawiShell.html({ active, body }) → markup for the whole app inside a .frame.
   GawiShell.bind(frame, { rerender }) → wires workspace switcher, Quick log, nav, phone "More" sheet.
   Sample persona and data are invented. */
(function () {
  const I = (n, c) => PX.icon(n, c);
  // Hotbar slots = main navigation (number keys 1-9 jump to a slot). Companion joins later.
  const NAV = [
    { id: 'today', label: 'Today', icon: 'today', file: 'today.html' },
    { id: 'trackers', label: 'Track', icon: 'target', personal: true },
    { id: 'nutrition', label: 'Food', icon: 'nutrition', personal: true },
    { id: 'tasks', label: 'Tasks', icon: 'tasks', count: 2 },
    { id: 'calendar', label: 'Calendar', icon: 'calendar' },
    { id: 'finance', label: 'Money', icon: 'finance' },
    { id: 'notes', label: 'Notes', icon: 'notes' },
    { id: 'diary', label: 'Diary', icon: 'diary', personal: true },
  ];
  const WS = [
    { id: 'personal', name: 'Personal', note: 'Private to you', mono: 'MS' },
    { id: 'household', name: 'Household', note: 'Shared · 2 members', mono: 'HH' },
  ];
  const state = { ws: PX.store.get('ws', 'personal'), level: 7, xp: 340, next: 500, streak: 12 };
  const wsObj = () => WS.find(w => w.id === state.ws) || WS[0];
  const visible = n => !(n.personal && state.ws !== 'personal');
  const meter = (pct, n, fill) => `<span class="meter" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100" style="--fill:${fill}">${Array.from({ length: n }, (_, i) => `<i class="${(i + 1) / n * 100 <= pct + 0.01 ? 'on' : ''}"></i>`).join('')}</span>`;

  function hud() {
    return `<header class="hud">
      <span class="wordmark">gawi</span>
      <button class="ws" data-sh="ws" aria-haspopup="menu" aria-expanded="false" aria-label="Workspace: ${wsObj().name}">${wsObj().name}${I('chevDown', 'ico sm')}</button>
      <span class="grow"></span>
      <span class="stat streak" title="${state.streak}-day streak">${I('streak')}<span class="num">${state.streak}</span><span class="only-desktop" style="font-size:13px;opacity:.8">days</span></span>
      <span class="lvl" title="Level ${state.level}: ${state.xp} of ${state.next} XP"><b>LV ${state.level}</b>${meter(state.xp / state.next * 100, PX.isPhone() ? 8 : 14, 'var(--xp)')}<small class="only-desktop num">${state.xp}/${state.next}</small></span>
      <button class="iconbtn only-desktop" data-sh="search" aria-label="Search">${I('search')}</button>
      <button class="iconbtn" data-sh="bell" aria-label="Reminders">${I('bell')}</button>
      <button class="avatar only-desktop" data-sh="account" aria-label="Account: Mika Santos">MS</button>
    </header>`;
  }

  function hotbar(active) {
    const phone = PX.isPhone();
    const items = phone
      ? [NAV[0], NAV[1], { id: 'log' }, NAV[5], { id: 'more', label: 'More', icon: 'menu' }]
      : NAV.filter(visible).concat([{ sep: 1 }, { id: 'log' }, { id: 'settings', label: 'Settings', icon: 'settings' }]);
    let k = 0;
    return `<nav class="hotbar" aria-label="Main">${items.map(n => {
      if (n.sep) return '<span class="sep" aria-hidden="true"></span>';
      if (n.id === 'log') return `<button class="slot log" data-sh="quicklog" aria-label="Quick log (press /)">${I('plus')}<span>Log</span></button>`;
      if (n.id === 'more') return `<button class="slot" data-sh="more">${I('menu')}<span>More</span></button>`;
      if (phone && n.personal && !visible(n)) return `<button class="slot" data-sh="nav" data-id="tasks">${I('tasks')}<span>Tasks</span></button>`;
      k++;
      return `<button class="slot" data-sh="nav" data-id="${n.id}" ${n.id === active ? 'aria-current="page"' : ''}>${n.id !== 'settings' ? `<kbd>${k}</kbd>` : ''}${I(n.icon)}<span>${n.label}</span>${n.count ? `<span class="ct">${n.count}</span>` : ''}</button>`;
    }).join('')}</nav>`;
  }

  function html({ active = 'today', body = '' }) {
    return `<div class="app">
      ${hud()}
      <div class="app-main"><main class="page" style="flex:1">${body}</main></div>
      ${hotbar(active)}
    </div>`;
  }

  /* ---------- overlays ---------- */
  function closeAll(frame) { frame.querySelectorAll('[data-ov]').forEach(n => n.remove()); }
  function wsMenu(frame, btn) {
    closeAll(frame);
    const r = btn.getBoundingClientRect(), fr = frame.getBoundingClientRect();
    const m = document.createElement('div');
    m.className = 'pop'; m.dataset.ov = '1'; m.setAttribute('role', 'menu');
    m.style.cssText = `left:${r.left - fr.left}px;top:${r.bottom - fr.top + frame.scrollTop + 4}px;width:260px`;
    m.innerHTML = `<div class="lbl">Workspaces</div>${WS.map(w => `<button class="it" role="menuitemradio" aria-checked="${w.id === state.ws}" data-ws="${w.id}"><span class="mono-chip">${w.mono}</span><span style="flex:1"><b style="font-weight:500">${w.name}</b><br><small class="muted">${w.note}</small></span>${w.id === state.ws ? I('check', 'ico sm') : ''}</button>`).join('')}
      <hr><button class="it" data-ov-act="newws">${I('plus', 'ico sm')}New shared workspace</button>
      <button class="it" data-ov-act="invite">${I('userPlus', 'ico sm')}Invite to Household</button>`;
    frame.append(m); btn.setAttribute('aria-expanded', 'true');
    m.querySelector('[role=menuitemradio]').focus();
  }
  function quickLog(frame) {
    closeAll(frame);
    const phone = PX.isPhone();
    const wrap = document.createElement('div');
    wrap.dataset.ov = '1';
    wrap.className = phone ? 'sheet-bg' : 'overlay';
    const inner = `
      <header><h4>Quick log</h4><button class="iconbtn" data-ov-act="close" aria-label="Close">${I('x')}</button></header>
      <div class="body">
        <p class="muted" style="margin:0 0 10px;font-size:13px">Type or speak in English or Taglish. Nothing is saved until you confirm.</p>
        <div class="input" style="height:auto;min-height:44px;padding:8px 8px 8px 12px">
          <input id="ql-text" aria-label="What did you do?" value="uminom ng 500ml, 180 lunch sa GCash, slept 11 to 6:30">
          <button class="btn sm" data-ov-act="mic" aria-label="Record voice">${I('mic', 'ico sm')}Talk</button>
        </div>
        <h4 style="margin:16px 0 6px;font-size:16px">We understood 3 entries</h4>
        <div class="pb sunk flat ql-list" style="margin:var(--u)">
          ${[['water', 'Water', '+500 ml', 'Trackers · today 2:14 PM'], ['expense', 'Expense', PX.peso(18000), 'Food › Dining out · GCash'], ['sleep', 'Sleep', '7 h 30 m', 'Last night 11:00 PM – 6:30 AM']]
            .map(([k, a, b, c]) => `<label class="ql-row"><input type="checkbox" checked class="check"><span style="flex:1"><b style="font-weight:500">${a}</b> <span class="num">${b}</span><br><small class="muted">${c}</small></span><button class="btn ghost sm" type="button" data-ov-act="edit">Edit</button></label>`).join('')}
        </div>
      </div>
      <footer><button class="btn" data-ov-act="close">Cancel</button><button class="btn primary" data-ov-act="save">Save 3 entries</button></footer>`;
    wrap.innerHTML = phone ? `<div class="sheet" role="dialog" aria-modal="true" aria-label="Quick log"><div class="grab"></div>${inner}</div>`
      : `<div class="modal" role="dialog" aria-modal="true" aria-label="Quick log" style="width:min(520px,100%)">${inner}</div>`;
    frame.append(wrap);
    wrap.querySelector('#ql-text').focus();
  }
  function moreSheet(frame) {
    closeAll(frame);
    const w = document.createElement('div');
    w.dataset.ov = '1'; w.className = 'sheet-bg';
    const items = NAV.filter(n => visible(n) && !['today', 'trackers', 'finance'].includes(n.id)).concat([{ id: 'settings', label: 'Settings', icon: 'settings' }, { id: 'account', label: 'Account', icon: 'user' }]);
    w.innerHTML = `<div class="sheet" role="dialog" aria-label="More"><div class="grab"></div>
      <button class="btn block" data-sh="ws-phone" style="justify-content:space-between;margin-bottom:12px">Workspace: ${wsObj().name}${I('chevDown', 'ico sm')}</button><div class="more-grid">${items.map(n => `<button class="btn" data-sh="nav" data-id="${n.id}" style="height:64px;flex-direction:column;gap:2px;font-size:14px">${I(n.icon)}<span>${n.label}</span></button>`).join('')}</div></div>`;
    frame.append(w);
  }

  function go(frame, id, ctx) {
    const n = NAV.concat([{ id: 'settings', file: 'settings.html' }]).find(x => x.id === id);
    if (n && n.file && !location.pathname.endsWith(n.file)) { location.href = n.file; return; }
    if (n && n.file) { PX.toast(`You're on ${n.label || 'this screen'}`, frame); return; }
    PX.toast(`${n ? n.label : 'This screen'} is designed in the next round of this proposal`, frame);
  }

  function bind(frame, ctx = {}) {
    if (frame.dataset.shell) return;
    frame.dataset.shell = '1';
    frame.addEventListener('click', e => {
      const ov = e.target.closest('[data-ov-act]');
      if (ov) {
        const a = ov.dataset.ovAct;
        if (a === 'close') closeAll(frame);
        if (a === 'save') { closeAll(frame); state.xp += 30; ctx.rerender && ctx.rerender(); PX.toast('3 entries saved · +30 XP', frame, { label: 'Undo', onClick: () => PX.toast('Undone. Nothing was saved', frame) }); }
        if (a === 'mic') PX.toast('Recording… (voice capture arrives in Phase 1c)', frame);
        if (a === 'edit') PX.toast('Opens the entry form, pre-filled', frame);
        if (a === 'newws') { closeAll(frame); PX.toast('New workspace: name it, then invite members', frame); }
        if (a === 'invite') { closeAll(frame); PX.toast('Invite by email; they join as Member', frame); }
        return;
      }
      const wsb = e.target.closest('[data-ws]');
      if (wsb) {
        state.ws = wsb.dataset.ws; PX.store.set('ws', state.ws); closeAll(frame);
        ctx.rerender && ctx.rerender();
        PX.toast(state.ws === 'personal' ? 'Switched to Personal' : 'Switched to Household. Health, nutrition and diary stay in Personal', frame);
        return;
      }
      const s = e.target.closest('[data-sh]');
      if (s) {
        e.preventDefault();
        const k = s.dataset.sh;
        if (k === 'ws' || k === 'ws-phone') return wsMenu(frame, s);
        if (k === 'quicklog') return quickLog(frame);
        if (k === 'more') return moreSheet(frame);
        if (k === 'nav') { closeAll(frame); if (s.dataset.id === 'account') return PX.toast('Account: profile, security, sign out', frame); return go(frame, s.dataset.id, ctx); }
        if (k === 'search') return PX.toast('Search everything: entries, notes, transactions. Press /', frame);
        if (k === 'bell') return PX.toast('2 reminders: Water at 3 PM, Meralco due Dec 28', frame);
        if (k === 'account') return PX.toast('Account: profile, security, sign out', frame);
        return;
      }
      if ((e.target.classList.contains('overlay') || e.target.classList.contains('sheet-bg'))) closeAll(frame);
      else if (!e.target.closest('.pop')) frame.querySelectorAll('.pop[data-ov]').forEach(n => n.remove());
    });
    frame.addEventListener('keydown', e => {
      if (e.key === 'Escape') closeAll(frame);
      if (e.target.closest('input,textarea')) return;
      if (e.key === '/') { e.preventDefault(); quickLog(frame); }
      const n = +e.key; const slots = [...frame.querySelectorAll('.hotbar .slot kbd')].map(k => k.parentElement);
      if (n >= 1 && slots[n - 1]) slots[n - 1].click();
    });
  }

  window.GawiShell = { html, bind, state, closeAll, meter, isPersonal: () => state.ws === 'personal' };
})();
