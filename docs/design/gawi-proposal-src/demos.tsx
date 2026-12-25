/* Live components for the Gawi proposal: the real libraries the app will use, bundled into lib/mx.js.
   - Radix Select upgrades every plain <select> inside .cmp-col.pro (value kept in sync, change events fired)
   - cmdk + Radix Popover: <div data-mx="institution">  searchable PH banks / e-wallets
   - @daypicker/react + Radix Popover: <div data-mx="date" data-value="2026-12-25">
   - react-colorful: <div data-mx="accent">  accent picker with contrast check
   - Sonner: window.MX.toast(msg, action?)
   Overlays portal into the nearest .frame so phone mode keeps them inside the device. */
import React, { useEffect, useState } from 'react';
import { createRoot, Root } from 'react-dom/client';
import * as Select from '@radix-ui/react-select';
import * as Popover from '@radix-ui/react-popover';
import { Command } from 'cmdk';
import { DayPicker } from '@daypicker/react';
import '@daypicker/react/style.css';
import { HexColorPicker } from 'react-colorful';
import { Toaster, toast } from 'sonner';
import confetti from 'canvas-confetti';
import { format, parseISO } from 'date-fns';
import { INSTITUTIONS, Institution } from './institutions';
import './mx.css';

declare global { interface Window { MX: any; PX: any } }

const frameOf = (el: Element) => (el.closest('.frame') as HTMLElement) || document.body;
const roots = new WeakMap<Element, Root>();
function mount(el: Element, node: React.ReactNode) {
  let r = roots.get(el);
  if (!r) { r = createRoot(el); roots.set(el, r); }
  r.render(node);
}
const Caret = () => <svg className="mx-caret" viewBox="0 0 256 256" aria-hidden><path d="M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z" /></svg>;
const Tick = () => <svg className="mx-tick" viewBox="0 0 256 256" aria-hidden><path d="M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z" /></svg>;

/* ---------- Select upgrader ---------- */
function LiveSelect({ native }: { native: HTMLSelectElement }) {
  const [value, setValue] = useState(native.value);
  const opts = [...native.options].map(o => ({ v: o.value, l: o.textContent || o.value, d: o.disabled }));
  const onChange = (v: string) => {
    setValue(v); native.value = v;
    native.dispatchEvent(new Event('input', { bubbles: true }));
    native.dispatchEvent(new Event('change', { bubbles: true }));
  };
  return (
    <Select.Root value={value} onValueChange={onChange}>
      <Select.Trigger className="mx-trigger input" aria-label={native.getAttribute('aria-label') || native.labels?.[0]?.textContent || undefined}>
        <Select.Value />
        <Select.Icon asChild><Caret /></Select.Icon>
      </Select.Trigger>
      <Select.Portal container={frameOf(native)}>
        <Select.Content className="mx-pop" position="popper" sideOffset={4}>
          <Select.Viewport className="mx-vp">
            {opts.map(o => (
              <Select.Item key={o.v} value={o.v} disabled={o.d} className="mx-item">
                <Select.ItemText>{o.l}</Select.ItemText>
                <Select.ItemIndicator className="mx-ind"><Tick /></Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
function upgradeSelects(scope: ParentNode = document) {
  scope.querySelectorAll<HTMLSelectElement>('.cmp-col.pro select:not([data-mx-up]):not([multiple])').forEach(sel => {
    sel.dataset.mxUp = '1';
    sel.classList.add('mx-hidden-native');
    const host = document.createElement('span');
    host.className = 'mx-select-host';
    sel.after(host);
    mount(host, <LiveSelect native={sel} />);
  });
}

/* ---------- Institution combobox (cmdk) ---------- */
const TYPE_LABEL: Record<Institution['type'], string> = { ewallet: 'E-wallets', digital: 'Digital banks', bank: 'Banks', card: 'Credit cards', bnpl: 'Buy now, pay later', gov: 'Government', other: 'Other' };
function InstitutionPicker({ el }: { el: HTMLElement }) {
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState<Institution | null>(INSTITUTIONS.find(i => i.id === el.dataset.value) || null);
  const [q, setQ] = useState('');
  const groups = (Object.keys(TYPE_LABEL) as Institution['type'][]).map(t => [t, INSTITUTIONS.filter(i => i.type === t)] as const).filter(([, l]) => l.length);
  const pick = (i: Institution | null, other?: string) => {
    const v = i || { id: 'other', name: other || 'Other', short: (other || 'OT').slice(0, 2).toUpperCase(), type: 'other' as const, aliases: [], suggests: 'Asset' };
    setVal(v); setOpen(false); setQ('');
    el.dispatchEvent(new CustomEvent('mx:institution', { bubbles: true, detail: v }));
  };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="mx-trigger input" aria-label="Institution" role="combobox" aria-expanded={open}>
        {val ? <span className="mx-inst"><span className="mono-chip">{val.short}</span>{val.name}</span> : <span className="mx-ph">Search banks and e-wallets</span>}
        <Caret />
      </Popover.Trigger>
      <Popover.Portal container={frameOf(el)}>
        <Popover.Content className="mx-pop mx-cmd-pop" sideOffset={4} align="start">
          <Command label="Institutions" loop>
            <Command.Input className="mx-cmd-input" placeholder="Type a name, e.g. BPI, GCash" value={q} onValueChange={setQ} autoFocus />
            <Command.List className="mx-cmd-list">
              <Command.Empty className="mx-empty">No match. <button className="mx-link" onClick={() => pick(null, q)}>Use “{q}” as Other</button></Command.Empty>
              {groups.map(([t, list]) => (
                <Command.Group key={t} heading={TYPE_LABEL[t]} className="mx-grp">
                  {list.map(i => (
                    <Command.Item key={i.id} value={i.id} keywords={[i.name, i.short, ...i.aliases]} onSelect={() => pick(i)} className="mx-item">
                      <span className="mono-chip">{i.short}</span><span className="mx-grow">{i.name}</span>
                      {val?.id === i.id && <Tick />}
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
            </Command.List>
          </Command>
          <div className="mx-foot">Sample list. The real one is seeded from BSP and InstaPay / PESONet participant lists.</div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/* ---------- Date picker ---------- */
function DateField({ el }: { el: HTMLElement }) {
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<Date | undefined>(el.dataset.value ? parseISO(el.dataset.value) : new Date(2026, 11, 25));
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="mx-trigger input" aria-label="Date">
        <span className="num">{d ? format(d, 'EEE, MMM d, yyyy') : 'Pick a date'}</span>
        <Caret />
      </Popover.Trigger>
      <Popover.Portal container={frameOf(el)}>
        <Popover.Content className="mx-pop mx-cal" sideOffset={4} align="start">
          <DayPicker mode="single" selected={d} defaultMonth={d} weekStartsOn={0}
            onSelect={(x: Date | undefined) => { setD(x); setOpen(false); el.dispatchEvent(new CustomEvent('mx:date', { bubbles: true, detail: x })); }} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/* ---------- Accent picker ---------- */
function AccentPicker() {
  const PX = window.PX;
  const initial = (getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#2C4A70').trim();
  const [hex, setHex] = useState(initial);
  const [info, setInfo] = useState<any>(null);
  const [draft, setDraft] = useState(initial);
  useEffect(() => {
    const on = (e: any) => { setInfo(e.detail); setHex(e.detail.hex); setDraft(e.detail.hex); };
    document.addEventListener('px:accent', on);
    setInfo(PX.setAccent(initial, false));
    return () => document.removeEventListener('px:accent', on);
  }, []);
  const apply = (h: string) => { setHex(h); setDraft(h); PX.setAccent(h); };
  const low = info && info.vsPaper < 3;
  return (
    <div className="mx-accent">
      <div className="mx-presets" role="radiogroup" aria-label="Accent presets">
        {PX.accents.map((a: any) => (
          <button key={a.hex} type="button" role="radio" aria-checked={hex.toLowerCase() === a.hex.toLowerCase()} onClick={() => apply(a.hex)} className="mx-preset">
            <span className="mx-sw" style={{ background: a.hex }} />{a.name}
          </button>
        ))}
        <button type="button" className="mx-preset" onClick={() => apply('#F5D547')}><span className="mx-sw" style={{ background: '#F5D547' }} />Try a very light pick</button>
      </div>
      <div className="mx-accent-row">
        <HexColorPicker color={hex} onChange={apply} />
        <div className="mx-accent-side">
          <label className="mx-lbl" htmlFor="mx-hex">Custom colour</label>
          <input id="mx-hex" className="input mono" value={draft} onChange={e => { setDraft(e.target.value); if (/^#[0-9a-f]{6}$/i.test(e.target.value)) apply(e.target.value); }} />
          <div className="mx-preview"><button type="button" className="btn primary">Save entry</button><span className="mx-link-prev">Link text</span></div>
          {info && <div className={'alert ' + (low ? 'warn' : 'ok')} role="status">
            {low ? `Too light to read as a button or link on the background (${info.vsPaper.toFixed(1)}:1). Gawi keeps it for fills and uses a darker shade for text and links.` : `Readable: button text ${info.text.toFixed(1)}:1, against the background ${info.vsPaper.toFixed(1)}:1.`}
          </div>}
        </div>
      </div>
    </div>
  );
}

/* ---------- mount ---------- */
function mountAll(scope: ParentNode = document) {
  upgradeSelects(scope);
  scope.querySelectorAll<HTMLElement>('[data-mx]:not([data-mx-on])').forEach(el => {
    el.dataset.mxOn = '1';
    const k = el.dataset.mx;
    if (k === 'institution') mount(el, <InstitutionPicker el={el} />);
    if (k === 'date') mount(el, <DateField el={el} />);
    if (k === 'accent') mount(el, <AccentPicker />);
  });
}
function boot() {
  const host = document.createElement('div');
  document.body.append(host);
  createRoot(host).render(<Toaster position="bottom-center" toastOptions={{ className: 'mx-toast' }} />);
  window.MX = {
    toast: (msg: string, action?: { label: string; onClick: () => void }) => toast(msg, action ? { action: { label: action.label, onClick: action.onClick } } : undefined),
    mountAll,
    /* celebration: canvas-confetti inside the frame; squares + circles only (never stars) */
    celebrate(frame: HTMLElement, o: { big?: boolean } = {}) {
      const f = frame || document.querySelector('.frame');
      if (!f) return;
      const c = document.createElement('canvas');
      c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:90';
      c.style.top = f.scrollTop + 'px';
      f.append(c);
      const fire = confetti.create(c, { resize: true, useWorker: false });
      const css = getComputedStyle(document.documentElement);
      const colors = ['--accent', '--xp', '--d-water', '--d-habit', '--d-exercise'].map(v => css.getPropertyValue(v).trim()).filter(Boolean);
      const base = { colors, shapes: ['square', 'circle'] as any, disableForReducedMotion: true, ticks: 180, scalar: 0.9 };
      fire({ ...base, particleCount: o.big ? 140 : 70, spread: o.big ? 100 : 70, startVelocity: o.big ? 45 : 35, origin: { x: 0.5, y: 0.55 } });
      if (o.big) setTimeout(() => { fire({ ...base, particleCount: 60, angle: 60, spread: 60, origin: { x: 0, y: 0.7 } }); fire({ ...base, particleCount: 60, angle: 120, spread: 60, origin: { x: 1, y: 0.7 } }); }, 250);
      setTimeout(() => c.remove(), 3500);
    },
  };
  mountAll();
  new MutationObserver(() => mountAll()).observe(document.body, { childList: true, subtree: true });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
