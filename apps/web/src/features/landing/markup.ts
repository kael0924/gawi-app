// The landing page at "/" for signed-out visitors, as one HTML string rendered on the server. Ported from the
// approved design (claude.ai artifact "Gawi landing page"); motion.ts adds the scroll and click behaviour. Every
// piece the design used to build in the browser (icons, the hero mark, the live cards, the grids) is built here
// instead, so the page arrives complete. Numbers come from the sample account in the screenshots.
import type { GawiIconName } from "@/components/brand/gawi-icon";
import { DEVICE_INFO, DEVICE_NOTE, DEVICES, EXAMPLES } from "./content";
import { icon, mark, SHADES } from "./pixel";

const TICK = '<svg viewBox="0 0 12 12"><path d="M2 6.5 5 9l5-6"/></svg>';
const GREENS = ["var(--g1)", "var(--g2)", "var(--g3)", "var(--g4)"];
const XP14 = [88, 105, 132, 88, 127, 49, 88, 99, 132, 105, 82, 66, 71, 177];
// Stable pseudo-random numbers so the server and every visit draw the same grids.
const noise = (i: number, k: number) => Math.abs(Math.sin(i * k) * 43758.5453) % 1;

const bar = (label: string, value: string, width: number, delay: number) =>
  `<div class="row"><div class="lb"><span>${label}</span><span>${value}</span></div><div class="bar"><b style="--w:${width}%;--d:${delay}"></b></div></div>`;
const count = (to: number, pre = "", suf = "") =>
  `<span class="cnt" data-to="${to}" data-pre="${pre}">${pre}${to.toLocaleString("en-US")}</span>${suf}`;

const POPS = [
  `<div class="hd"><b>This morning</b><small>Today</small></div>${bar("Water", count(1752, "", " ml"), 70, 0)}<div class="row"><div class="lb"><span>Sleep <span class="pill">Goal met</span></span><span>7h 39m</span></div><div class="bar"><b style="--w:100%;--d:150"></b></div></div><div class="task"><span class="chk">${TICK}</span><span>Water the plants</span><em class="xp">+10 XP</em></div>`,
  `<div class="hd"><b>Food today</b><small>4 items</small></div><div class="big">${count(800)}<small>kcal eaten</small></div>${bar("Protein", "46 g", 45, 0)}${bar("Carbs", "102 g", 100, 120)}${bar("Fat", "20 g", 20, 240)}<div class="meals"><div style="--d:0"><span>Breakfast: egg, kanin</span><span>332 kcal</span></div><div style="--d:150"><span>Lunch: kanin, chicken</span><span>468 kcal</span></div></div>`,
  `<div class="hd"><b>Spent in December</b><small>vs November</small></div><div class="big">${count(29290, "₱")}</div>${bar("Rent and housing", "₱14,000", 100, 0)}${bar("Groceries", "₱10,560", 75, 110)}${bar("Dining out", "₱2,812", 20, 220)}${bar("Transport", "₱1,918", 14, 330)}<p class="note">4% less than November so far</p>`,
  `<div class="hd"><b>Last 14 days</b><small>1,280 XP</small></div><div class="vbars">${XP14.map((h, k) => `<i class="${k === 13 ? "today" : ""}" style="--h:${Math.round((h / 177) * 100)}%;--k:${k}"></i>`).join("")}</div><div class="vlab"><span>Dec 15</span><span>Today, 160 XP</span></div><div class="lvl"><span class="lvring"><svg viewBox="0 0 48 48"><circle class="bg" cx="24" cy="24" r="20"/><circle class="fg" cx="24" cy="24" r="20"/></svg><b>15</b></span><div><b>${count(119, "", " day streak")}</b><small>205 of 1,300 XP to level 16</small></div></div>`,
];
const pops = () => POPS.map((h) => `<div class="pop">${h}</div>`).join("");

// The hero "g", one cell per square of a 7 by 7 grid; lit squares fly in from scattered spots.
function bigMark() {
  const rows = ["..XXXX.", ".X...X.", ".X...X.", ".X...X.", "..XXXX.", ".....X.", ".XXXX.."];
  let n = 0;
  return rows
    .map((row, y) =>
      [...row]
        .map((ch, x) => {
          const i = y * 7 + x;
          if (ch !== "X") return "<i></i>";
          const f = noise(i, 12.9898);
          const k = n++;
          return `<i class="on${k === 0 ? " breathe" : ""}" style="--c:${SHADES[(x + y) % 6]};--d:${(0.15 + k * 0.06).toFixed(2)}s;--x:${Math.round((f - 0.5) * 320)}px;--y:${Math.round(Math.cos(i) * 0.5 * 320)}px;--r:${Math.round((f - 0.5) * 90)}deg;--i:${i}"></i>`;
        })
        .join(""),
    )
    .join("");
}

const tries = () =>
  EXAMPLES.map((x, i) => `<button type="button" data-i="${i}" aria-pressed="false">${x.line}</button>`).join("");

const INSTITUTIONS = [
  ["gcash.png", "GCash"],
  ["maya.png", "Maya"],
  ["bpi.png", "BPI"],
  ["bdo.png", "BDO"],
  ["unionbank.svg", "UnionBank"],
  ["metrobank.png", "Metrobank"],
  ["seabank.png", "SeaBank"],
  ["gotyme.png", "GoTyme"],
  ["landbank.png", "Landbank"],
  ["shopeepay.png", "ShopeePay"],
  ["grabpay.png", "GrabPay"],
  ["coinsph.png", "Coins.ph"],
  ["wise.png", "Wise"],
  ["payoneer.png", "Payoneer"],
];
function marquee() {
  const one = INSTITUTIONS.map(
    ([f, n]) => `<span><img src="/institutions/${f}" alt="" width="32" height="32" loading="lazy">${n}</span>`,
  ).join("");
  return one + one.replace(/<span>/g, '<span aria-hidden="true">');
}

const streak = () =>
  Array.from({ length: 28 }, (_, i) => {
    const f = Math.abs(Math.sin(i * 5.3) * 9999) % 1;
    return `<i class="${i === 17 ? "rest" : ""}" style="--i:${i};--c:${GREENS[Math.floor(f * 4)]}"></i>`;
  }).join("");

const year = () =>
  Array.from({ length: 182 }, (_, i) => {
    const v = noise(i, 3.71) + Math.floor(i / 7) / 22;
    const c = v < 0.55 ? "var(--g0)" : GREENS[Math.min(3, Math.floor((v - 0.55) * 2.2))];
    return `<i class="${i === 181 ? "today" : ""}" style="--i:${i};--c:${c}"></i>`;
  }).join("");

const devInfo = () =>
  DEVICES.map(
    (key, i) =>
      `<div class="dinfo${i === 0 ? " on" : ""}" data-k="${key}">${DEVICE_INFO[key]
        .map(
          ([ic, h, p]) =>
            `<div class="item"><span class="ic">${icon(ic, 20)}</span><div><h3>${h}</h3><p>${p}</p></div></div>`,
        )
        .join("")}<p class="note">${DEVICE_NOTE[key]}</p></div>`,
  ).join("");

// Spans marked data-ic or data-mark get their pixel art here: 20px inside an icon chip, 22px elsewhere.
const fillArt = (html: string) =>
  html
    .replace(/<span([^>]*?) data-ic="(\w+)"([^>]*)><\/span>/g, (_, a: string, name: string, b: string) => {
      const size = /class="ic"/.test(a + b) ? 20 : 22;
      return `<span${a}${b}>${icon(name as GawiIconName, size)}</span>`;
    })
    .replace(/<span([^>]*?) data-mark="(\d+)"([^>]*)><\/span>/g, (_, a: string, k: string, b: string) => {
      return `<span${a}${b}>${mark(Number(k) * 5)}</span>`;
    });

export const LANDING_HTML = fillArt(`<nav class="top" id="nav"><div class="wrap">
  <a class="brand" href="#top" aria-label="Gawi home"><span class="tile" data-mark="3"></span>gawi</a>
  <div class="links">
    <a class="hide" href="#how">How it helps</a>
    <a class="hide" href="#why">Why Gawi</a>
    <a class="hide" href="#devices">Web, phone, Mac</a>
    <a href="/sign-in">Sign in</a>
    <a class="btn" href="/sign-up">Create account</a>
  </div>
</div></nav>

<header class="hero" id="top">
  <div class="wrap">
    <div>
      <h1>Your whole day, one square at a time.</h1>
      <p class="lead">Tasks, habits, food and money in one calm app, built for everyday life in the Philippines.</p>
      <div class="ctas">
        <a class="btn" href="/sign-up">Create account</a>
        <a class="btn ghost" href="#how">See how it works</a>
      </div>
    </div>
    <div class="markbox" aria-hidden="true">
      <div class="bigmark" id="bigmark">${bigMark()}</div>
      <div class="chipnote">Every day you show up fills a square. <b>+160 XP today</b></div>
    </div>
  </div>
  <div class="wrap shotstage">
    <div class="reel tilt" id="reel">
      <video id="reelv" muted loop playsinline preload="auto" poster="/landing/reel-poster.jpg" width="1440" height="900" aria-label="A 33 second tour of Gawi: logging an expense by typing, the Today page, money by category, streaks and XP, and Gawi on web, phone and Mac"><source src="/landing/gawi-reel.mp4" type="video/mp4"></video>
      <button class="reelbtn" id="reelbtn" type="button" aria-label="Pause video"><svg class="pa" width="16" height="16" viewBox="0 0 16 16"><rect x="3" y="2" width="3.5" height="12" rx="1" fill="currentColor"/><rect x="9.5" y="2" width="3.5" height="12" rx="1" fill="currentColor"/></svg><svg class="pl" width="16" height="16" viewBox="0 0 16 16"><path d="M4 2.5v11a.8.8 0 0 0 1.2.7l9-5.5a.8.8 0 0 0 0-1.4l-9-5.5A.8.8 0 0 0 4 2.5Z" fill="currentColor"/></svg></button>
    </div>
    <p class="sample">Screens show a sample account with made-up data.</p>
  </div>
</header>

<section class="problem" id="problem">
  <div class="mxpin" id="mxpin">
    <div class="wrap mxhead">
      <div class="ha"><h2>Your life is spread across five apps.</h2><p class="lead">A to-do list, a notes app, a money spreadsheet, a habit tracker, a calorie counter. None of them know about each other.</p></div>
      <div class="hb" aria-hidden="true"><h2>One app that connects them.</h2><p class="lead">Tasks, habits, food, money and notes share one place, so each part knows what the others did.</p></div>
    </div>
    <div class="wrap mxbody"><div class="mxstage" id="mxstage" aria-hidden="true">
      <svg class="mxsvg"><line class="thread" pathLength="1" x1="19%" y1="24%" x2="50%" y2="50%"/><line class="thread" pathLength="1" x1="54%" y1="17%" x2="50%" y2="50%"/><line class="thread" pathLength="1" x1="80%" y1="38%" x2="50%" y2="50%"/><line class="thread" pathLength="1" x1="23%" y1="74%" x2="50%" y2="50%"/><line class="thread" pathLength="1" x1="68%" y1="80%" x2="50%" y2="50%"/><line class="spoke" pathLength="1" x1="50%" y1="50%" x2="20%" y2="26%"/><line class="pulse" pathLength="1" x1="20%" y1="26%" x2="50%" y2="50%" style="--dl:0.0s"/><line class="spoke" pathLength="1" x1="50%" y1="50%" x2="80%" y2="26%"/><line class="pulse" pathLength="1" x1="80%" y1="26%" x2="50%" y2="50%" style="--dl:0.45s"/><line class="spoke" pathLength="1" x1="50%" y1="50%" x2="16%" y2="68%"/><line class="pulse" pathLength="1" x1="16%" y1="68%" x2="50%" y2="50%" style="--dl:0.9s"/><line class="spoke" pathLength="1" x1="50%" y1="50%" x2="84%" y2="68%"/><line class="pulse" pathLength="1" x1="84%" y1="68%" x2="50%" y2="50%" style="--dl:1.35s"/><line class="spoke" pathLength="1" x1="50%" y1="50%" x2="50%" y2="86%"/><line class="pulse" pathLength="1" x1="50%" y1="86%" x2="50%" y2="50%" style="--dl:1.8s"/></svg>
      <div class="toasts"><div style="--dl:0s"><span data-ic="food"></span><span><b>Calorie counter</b><small>Did you log lunch?</small></span></div><div style="--dl:2s"><span data-ic="money"></span><span><b>Money spreadsheet</b><small>You have unsaved changes</small></span></div><div style="--dl:4s"><span data-ic="trackers"></span><span><b>Habit tracker</b><small>Your streak was reset</small></span></div><div style="--dl:6s"><span data-ic="tasks"></span><span><b>To-do list</b><small>3 tasks are overdue</small></span></div></div>
      <div class="app" style="--mx:-20;--my:-31;--dx:-31;--dy:-26;--r:-6deg;--dl:0s;--t:5.2s"><div class="fl"><span data-ic="tasks"></span>To-do list<span class="bdg">14 overdue</span></div></div><div class="app" style="--mx:22;--my:-20;--dx:4;--dy:-33;--r:3deg;--dl:.6s;--t:4.6s"><div class="fl"><span data-ic="notes"></span>Notes app<span class="bdg">where is it?</span></div></div><div class="app" style="--mx:-8;--my:-3;--dx:30;--dy:-12;--r:-3deg;--dl:1.2s;--t:5.6s"><div class="fl"><span data-ic="money"></span>Money spreadsheet<span class="bdg">unsaved</span></div></div><div class="app" style="--mx:20;--my:15;--dx:-27;--dy:24;--r:4deg;--dl:1.8s;--t:4.9s"><div class="fl"><span data-ic="trackers"></span>Habit tracker<span class="bdg">streak lost</span></div></div><div class="app" style="--mx:-14;--my:33;--dx:18;--dy:30;--r:-4deg;--dl:2.4s;--t:5.3s"><div class="fl"><span data-ic="food"></span>Calorie counter<span class="bdg">log lunch?</span></div></div>
      <span class="burst"></span>
      <span class="tile hubtile" data-mark="9"></span>
      <div class="node" style="--x:-30;--y:-24;--o:0"><span class="ic" data-ic="tasks"></span><span>Tasks<small>due today</small></span></div><div class="node" style="--x:30;--y:-24;--o:.05"><span class="ic" data-ic="money"></span><span>Money<small>bills and budgets</small></span></div><div class="node" style="--x:-34;--y:18;--o:.1"><span class="ic" data-ic="trackers"></span><span>Habits<small>streaks and XP</small></span></div><div class="node" style="--x:34;--y:18;--o:.15"><span class="ic" data-ic="food"></span><span>Food<small>meals and calories</small></span></div><div class="node" style="--x:0;--y:36;--o:.2"><span class="ic" data-ic="notes"></span><span>Notes<small>and your diary</small></span></div>
      <p class="hubnote">Pay a bill and it leaves Today. Log a walk and your streak grows.</p>
    </div></div>
  </div>
</section>
<section class="after">
  <div class="wrap">
    <div class="links3">
      <div class="rv"><h3>One place to look</h3><p>Today shows tasks, habits, goals, meals and bills together each morning.</p></div>
      <div class="rv d1"><h3>Less to remember</h3><p>Reminders for tasks and bills arrive on your phone, browser or Mac.</p></div>
      <div class="rv d2"><h3>A reason to come back</h3><p>Everything you log earns XP, so small days still count.</p></div>
    </div>
  </div>
</section>

<section class="day" id="how">
  <div class="wrap">
    <h2 class="rv">How Gawi helps, from morning to night.</h2>
    <div class="daygrid">
      <div class="dayvis">
        <div class="browser"><div class="bar"><i></i><i></i><i></i><span><span class="dayurl" id="dayurl">gawi.forgeplayground.com/today</span></span></div>
          <div class="stack" id="daystack">
            <img width="2000" height="1250" class="on" style="transform-origin:30% 20%;--z:1.04" src="/landing/today-light.jpg" data-l="/landing/today-light.jpg" data-d="/landing/today-dark.jpg" loading="lazy" decoding="async" alt="Today page">
            <img width="2000" height="1250" style="transform-origin:100% 30%;--z:1.08" src="/landing/food-light.jpg" data-l="/landing/food-light.jpg" data-d="/landing/food-dark.jpg" loading="lazy" decoding="async" alt="Food page with breakfast and lunch logged">
            <img width="2000" height="1250" style="transform-origin:100% 55%;--z:1.08" src="/landing/money-light.jpg" data-l="/landing/money-light.jpg" data-d="/landing/money-dark.jpg" loading="lazy" decoding="async" alt="Money page with balances and spending by category">
            <img width="2000" height="1250" style="transform-origin:100% 10%;--z:1.08" src="/landing/progress-light.jpg" data-l="/landing/progress-light.jpg" data-d="/landing/progress-dark.jpg" loading="lazy" decoding="async" alt="Progress page with level, streak and a year of habit squares">
          </div>
        </div>
        <div class="pops" id="pops" aria-hidden="true">${pops()}</div>
        <div class="clock" id="clock" aria-hidden="true"><div class="track"><div class="fill"></div></div><div class="sun"></div><div class="ticks"><span class="on">7 AM</span><span>12:30 PM</span><span>6 PM</span><span>10 PM</span></div></div>
      </div>
      <div>
        <div class="step on" data-i="0" data-url="today"><span class="ic" data-ic="today"></span><span class="time">7:00 AM</span><h3><span class="w"><span style="--k:0">Know</span></span> <span class="w"><span style="--k:1">what</span></span> <span class="w"><span style="--k:2">today</span></span> <span class="w"><span style="--k:3">holds.</span></span></h3><p>One page with your habits, goals, tasks due and bills coming up. No app hopping before coffee.</p><img width="2000" height="1250" class="mobimg" src="/landing/today-light.jpg" data-l="/landing/today-light.jpg" data-d="/landing/today-dark.jpg" loading="lazy" decoding="async" alt="Today page"><div class="pop" aria-hidden="true">${POPS[0]}</div></div>
        <div class="step" data-i="1" data-url="food"><span class="ic" data-ic="food"></span><span class="time">12:30 PM</span><h3><span class="w"><span style="--k:0">Log</span></span> <span class="w"><span style="--k:1">lunch</span></span> <span class="w"><span style="--k:2">in</span></span> <span class="w"><span style="--k:3">seconds.</span></span></h3><p>Search real food data, including McDonald's, Starbucks and Shakey's Philippines menus. Calories and protein add up on their own.</p><img width="2000" height="1250" class="mobimg" src="/landing/food-light.jpg" data-l="/landing/food-light.jpg" data-d="/landing/food-dark.jpg" loading="lazy" decoding="async" alt="Food page with breakfast and lunch logged"><div class="pop" aria-hidden="true">${POPS[1]}</div></div>
        <div class="step" data-i="2" data-url="money"><span class="ic" data-ic="money"></span><span class="time">6:00 PM</span><h3><span class="w"><span style="--k:0">See</span></span> <span class="w"><span style="--k:1">where</span></span> <span class="w"><span style="--k:2">the</span></span> <span class="w"><span style="--k:3">money</span></span> <span class="w"><span style="--k:4">went.</span></span></h3><p>Cash, GCash, banks, cards and loans in one view. Spending this month against last, and every bill due soon.</p><img width="2000" height="1250" class="mobimg" src="/landing/money-light.jpg" data-l="/landing/money-light.jpg" data-d="/landing/money-dark.jpg" loading="lazy" decoding="async" alt="Money page"><div class="pop" aria-hidden="true">${POPS[2]}</div></div>
        <div class="step" data-i="3" data-url="progress"><span class="ic" data-ic="progress"></span><span class="time">10:00 PM</span><h3><span class="w"><span style="--k:0">Watch</span></span> <span class="w"><span style="--k:1">the</span></span> <span class="w"><span style="--k:2">year</span></span> <span class="w"><span style="--k:3">fill</span></span> <span class="w"><span style="--k:4">in.</span></span></h3><p>Each day with XP darkens a square. Streaks, levels and badges show how far you've come.</p><img width="2000" height="1250" class="mobimg" src="/landing/progress-light.jpg" data-l="/landing/progress-light.jpg" data-d="/landing/progress-dark.jpg" loading="lazy" decoding="async" alt="Progress page"><div class="pop" aria-hidden="true">${POPS[3]}</div></div>
      </div>
    </div>
  </div>
</section>

<section class="ql" id="quicklog">
  <div class="wrap qlgrid">
    <div>
      <h2 class="rv">Type it the way you'd text it.</h2>
      <p class="lead rv d1">Quick log reads one short line, in English or Taglish, and opens the right form already filled in.</p>
      <div class="tries" role="group" aria-label="Try an example" id="tries">${tries()}</div>
      <p class="fine">You check every entry before it saves. You can say it out loud too.</p>
    </div>
    <div class="qlbox rv d1" aria-live="polite">
      <div class="qlinput"><span class="k" data-ic="add"></span><span id="typed"></span><span class="caret"></span></div>
      <div class="draft" id="draft">
        <div class="kind" id="kind"><span data-ic="more"></span>Waiting for a line</div>
        <div class="fields" id="fields"></div>
      </div>
      <div class="draftfoot"><span>Nothing here is saved. It's a preview.</span><b>Save</b></div>
    </div>
  </div>
</section>

<section class="why" id="why">
  <div class="wrap">
    <h2 class="rv">Why Gawi and not another app.</h2>
    <div class="bento">
      <div class="cell c-money rv">
        <span data-ic="cash"></span>
        <h3>Made for how money works here.</h3>
        <p>Pick from 37 banks, e-wallets and lenders, set up loans, utang and PayLater, and keep pesos and dollars in their own totals.</p>
        <div class="marquee"><div class="mtrack" id="mtrack">${marquee()}</div></div>
        <div class="curr"><b>₱153,645.67</b><b>US$900.00</b><b>Kept apart unless you choose</b></div>
      </div>
      <div class="cell c-private rv d1">
        <span data-ic="lock" style="color:var(--g3)"></span>
        <h3>Private by default.</h3>
        <p>No ads, no tracking cookies, and we never sell what you log or train AI on it. Your Personal space is yours alone.</p>
      </div>
      <div class="cell c-streak rv" id="streakcell">
        <span data-ic="progress"></span>
        <h3>A streak that forgives a bad day.</h3>
        <p>Rest days keep your streak alive. One at level 8, then one more every 14 days, up to 3 saved.</p>
        <div class="streak" id="streak">${streak()}</div>
        <div class="legend"><span><i style="background:var(--g2)"></i>Day with XP</span><span><i style="outline:1.5px dashed var(--mute);outline-offset:-1.5px"></i>Rest day used</span></div>
      </div>
      <div class="cell c-share rv d1">
        <span data-ic="today"></span>
        <h3>Spaces for the people you live with.</h3>
        <p>Share bills, chores and a calendar with family. Your Personal space stays yours.</p>
        <div class="spaces">
          <div class="space"><b>Personal</b><small>Only you</small><div class="avs"><i style="background:#26a641;color:#fff">MS</i></div></div>
          <div class="space"><b>Santos Home</b><small>Bills, chores, calendar</small><div class="avs"><i style="background:#26a641;color:#fff">MS</i><i style="background:#3f3f46;color:#fff">PS</i></div></div>
        </div>
      </div>
      <div class="cell c-keep rv">
        <div style="display:flex;gap:16px;align-items:center"><span data-ic="done"></span><div><h3>Yours to keep, or to leave.</h3><p>Download everything you added in one file, or delete your account for good in Settings.</p></div></div>
        <a class="btn ghost" href="/privacy">Read the Privacy Notice</a>
      </div>
    </div>
  </div>
</section>

<section class="dev" id="devices">
  <span class="devmark" data-i="0" style="top:0;height:150vh;height:150svh"></span><span class="devmark" data-i="1" style="top:150vh;top:150svh;height:100vh;height:100svh"></span><span class="devmark" data-i="2" style="top:250vh;top:250svh;height:150vh;height:150svh"></span>
  <div class="devpin"><div class="wrap">
    <h2 class="rv">On your phone, your browser and your Mac.</h2>
    <p class="lead rv d1" style="margin-top:14px">Same account, same day, wherever you open it.</p>
    <div class="devbar"><div class="tabs" role="tablist" aria-label="Device" id="tabs">
      <button role="tab" id="t-web" aria-selected="true" aria-controls="p-web"><span data-ic="search"></span>Web</button>
      <button role="tab" id="t-phone" aria-selected="false" aria-controls="p-phone"><span data-ic="more"></span>Phone</button>
      <button role="tab" id="t-mac" aria-selected="false" aria-controls="p-mac"><span data-ic="reminders"></span>Mac app</button>
    </div><p class="devhint" id="devhint" aria-hidden="true"><i></i><span>Scroll to see Phone</span></p></div>
    <div class="devprog" aria-hidden="true"><b id="devprog"></b></div>
    <div class="devgrid">
      <div class="stage">
        <div class="pane on" id="p-web" role="tabpanel" aria-labelledby="t-web">
          <div class="browser"><div class="bar"><i></i><i></i><i></i><span>gawi.forgeplayground.com/money</span></div><img width="2000" height="1250" loading="lazy" decoding="async" src="/landing/money-dark.jpg" alt="Gawi's Money page in a browser, dark mode"></div>
        </div>
        <div class="pane" id="p-phone" role="tabpanel" aria-labelledby="t-phone" style="grid-template-columns:auto auto;gap:24px;justify-content:center">
          <div class="phone"><img width="780" height="1688" loading="lazy" decoding="async" src="/landing/phone-today-dark.jpg" alt="Today page on a phone"></div>
          <div class="phone" style="transform:translateY(40px)"><img width="780" height="1688" loading="lazy" decoding="async" src="/landing/phone-money-dark.jpg" alt="Money page on a phone"></div>
        </div>
        <div class="pane" id="p-mac" role="tabpanel" aria-labelledby="t-mac">
          <div class="macwin">
            <div class="bar"><i style="background:#ff5f57"></i><i style="background:#febc2e"></i><i style="background:#28c840"></i><span>Gawi</span></div>
            <img width="2000" height="1250" loading="lazy" decoding="async" src="/landing/today-dark.jpg" alt="Gawi's Mac app window showing the Today page">
            <div class="notif"><span class="tile" data-mark="3"></span><div><b>Call Lola for her birthday</b><small>Due today at 6:00 PM</small></div></div>
            <div class="keys">Quick log from anywhere <kbd>Control</kbd><kbd>Option</kbd><kbd>Space</kbd></div>
          </div>
        </div>
      </div>
      <div class="devinfo" id="devinfo">${devInfo()}</div>
    </div>
  </div></div>
</section>

<section class="faq" id="faq">
  <div class="wrap faqgrid">
    <div><h2 class="rv">Questions people ask first.</h2><p class="lead rv d1" style="margin-top:18px">Still unsure? Write to forgeplayground@gmail.com.</p></div>
    <div>
      <details><summary>Is Gawi free?</summary><p>Yes, while Gawi is new. If a paid plan ever comes, you'll hear about it first, and what you've already logged stays yours.</p></details>
      <details><summary>Does it connect to my bank or GCash?</summary><p>No. You log what you spend, or type it in Quick log. Gawi never asks for bank or e-wallet logins, so your accounts stay in your hands.</p></details>
      <details><summary>Who can see my data?</summary><p>Only you, unless you share a space. In a shared space, members see that space's bills, tasks and calendar. Your Personal space and your money stay private.</p></details>
      <details><summary>Does it work without internet?</summary><p>Gawi needs a connection to save. The Mac app shows a clear offline screen and picks up where you left off when you're back.</p></details>
      <details><summary>Can I turn off the XP and badges?</summary><p>Yes. Hide XP in Settings and Gawi becomes a plain, calm planner.</p></details>
      <details><summary>Does it use AI?</summary><p>Quick log works without AI. If you want help with harder lines, you can connect your own Gemini key. It's off until you turn it on.</p></details>
      <details><summary>Does it sync with Google Calendar?</summary><p>Not yet; it's next on the list. Philippine holidays are already on the calendar.</p></details>
    </div>
  </div>
</section>

<section class="end" id="start">
  <div class="wrap endgrid">
    <div>
      <h2 class="rv">Start today's square.</h2>
      <p class="lead rv d1" style="margin-top:18px">Free while Gawi is new. Setting up takes about a minute.</p>
      <div class="ctas rv d2"><a class="btn" href="/sign-up">Create account</a><a class="btn ghost" href="/sign-in">Sign in</a></div>
    </div>
    <div><div class="year" id="year" aria-hidden="true">${year()}</div><p class="sample">Half a year of a sample account. The outlined square is today.</p></div>
  </div>
</section>

<footer><div class="wrap"><span>© 2026 Forge Playground. Made in the Philippines.</span><nav><a href="/privacy">Privacy</a><a href="/terms">Terms</a><span>forgeplayground@gmail.com</span></nav></div></footer>`);
