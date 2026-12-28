// Behaviour for the landing page markup (markup.ts): scroll reveals, the pinned "five apps" story fallback, the hero
// reel, the morning-to-night scroller, the Quick log demo and the pinned devices section. Plain DOM code on purpose:
// the markup is server HTML, and none of this needs React state. Returns a cleanup that stops every observer,
// timer, listener and animation loop it started.
import { DEVICE_NAMES, DEVICES, EXAMPLES } from "./content";
import { icon } from "./pixel";

const NAV = 66;

export function initLanding(root: HTMLElement): () => void {
  const undo: (() => void)[] = [];
  let alive = true;
  undo.push(() => {
    alive = false;
  });
  const one = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const all = <T extends Element = HTMLElement>(sel: string, scope: ParentNode = root) => [
    ...scope.querySelectorAll<T>(sel),
  ];
  const keep = <O extends { disconnect(): void }>(o: O) => {
    undo.push(() => o.disconnect());
    return o;
  };
  const on = (target: EventTarget, type: string, fn: EventListener) => {
    target.addEventListener(type, fn);
    undo.push(() => target.removeEventListener(type, fn));
  };
  const later = (fn: () => void, ms: number) => {
    const t = window.setTimeout(fn, ms);
    undo.push(() => window.clearTimeout(t));
    return t;
  };
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const restart = (el: Element) => {
    el.classList.remove("play");
    void (el as HTMLElement).offsetWidth;
    el.classList.add("play");
  };

  /* Screenshots follow the app theme (next-themes puts "dark" on <html>). */
  const swap = () => {
    const dark = document.documentElement.classList.contains("dark");
    for (const img of all<HTMLImageElement>("img[data-l]")) {
      const src = (dark ? img.dataset.d : img.dataset.l)!;
      if (img.getAttribute("src") !== src) img.src = src;
    }
  };
  swap();
  keep(new MutationObserver(swap)).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  /* In-page links scroll below the sticky bar. */
  on(root, "click", (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute("href")!.slice(1);
    const target = id === "top" ? null : document.getElementById(id);
    if (id !== "top" && !target) return;
    e.preventDefault();
    const top = target ? target.getBoundingClientRect().top + window.scrollY - NAV : 0;
    window.scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
  });

  /* Reveals */
  const rv = keep(
    new IntersectionObserver(
      (es) => {
        for (const e of es) {
          if (!e.isIntersecting) continue;
          e.target.classList.add("in");
          rv.unobserve(e.target);
        }
      },
      { threshold: 0.2 },
    ),
  );
  for (const el of all(".rv,#streakcell,#year")) rv.observe(el);

  /* The bar gets its border once the hero headline scrolls under it. */
  const nav = one("#nav");
  keep(
    new IntersectionObserver(([e]) => nav.classList.toggle("scrolled", !e!.isIntersecting), {
      rootMargin: "-80px 0px 0px 0px",
    }),
  ).observe(one(".hero h1"));

  /* Five apps: threads run from each card's spot to the centre, measured so they meet the cards exactly. */
  const stage = one("#mxstage");
  const apps = all(".app", stage);
  const threads = all<SVGLineElement>(".thread");
  keep(
    new ResizeObserver(() => {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      apps.forEach((a, i) => {
        const cs = getComputedStyle(a);
        const line = threads[i];
        if (!line) return;
        line.setAttribute("x1", (w / 2 + (Number.parseFloat(cs.getPropertyValue("--x")) * w) / 100).toFixed(1));
        line.setAttribute("y1", (h / 2 + (Number.parseFloat(cs.getPropertyValue("--y")) * h) / 100).toFixed(1));
        line.setAttribute("x2", String(w / 2));
        line.setAttribute("y2", String(h / 2));
      });
    }),
  ).observe(stage);

  // Browsers without scroll-driven animations step the story at three points with a short tween.
  if (!CSS.supports("animation-timeline: view()") && !reduce) {
    const pin = one("#mxpin");
    const section = one("#problem");
    let p = 0;
    let raf = 0;
    undo.push(() => cancelAnimationFrame(raf));
    const tween = (to: number) => {
      cancelAnimationFrame(raf);
      const from = p;
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 1400);
        p = from + (to - from) * (1 - (1 - k) ** 3);
        pin.style.setProperty("--p", String(p));
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    for (const [at, to] of [
      [0.1, 0],
      [0.45, 0.5],
      [0.8, 1],
    ] as const) {
      const m = document.createElement("i");
      m.style.cssText = `position:absolute;left:0;width:1px;height:1px;top:${at * 100}%`;
      section.appendChild(m);
      undo.push(() => m.remove());
      keep(
        new IntersectionObserver(([e]) => {
          if (e!.isIntersecting) tween(to);
          else if (e!.boundingClientRect.top > 0 && to > 0) tween(to === 1 ? 0.5 : 0);
        }),
      ).observe(m);
    }
  }

  /* Hero reel: plays only while on screen, never for reduced motion. */
  const reel = one("#reel");
  const video = one<HTMLVideoElement>("#reelv");
  const reelBtn = one("#reelbtn");
  let userPaused = reduce;
  const setPaused = (v: boolean) => {
    reel.classList.toggle("paused", v);
    reelBtn.setAttribute("aria-label", v ? "Play video" : "Pause video");
  };
  setPaused(userPaused);
  keep(
    new IntersectionObserver(
      ([e]) => {
        if (e!.isIntersecting && !userPaused) video.play().catch(() => setPaused(true));
        else video.pause();
      },
      { threshold: 0.25 },
    ),
  ).observe(reel);
  on(reelBtn, "click", () => {
    userPaused = !video.paused;
    if (userPaused) video.pause();
    else video.play().catch(() => setPaused(true));
    setPaused(userPaused);
  });
  undo.push(() => video.pause());

  /* Morning to night: the screenshot, card, clock and address follow the step in the middle of the screen. */
  const countUp = (box: Element) => {
    for (const c of all(".cnt", box)) {
      const to = Number(c.dataset.to);
      const pre = c.dataset.pre ?? "";
      if (reduce) {
        c.textContent = pre + to.toLocaleString("en-US");
        continue;
      }
      const t0 = performance.now() + 650;
      const f = (t: number) => {
        if (!alive) return;
        const k = Math.min(1, Math.max(0, (t - t0) / 1100));
        c.textContent = pre + Math.round(to * (1 - (1 - k) ** 3)).toLocaleString("en-US");
        if (k < 1) requestAnimationFrame(f);
      };
      c.textContent = `${pre}0`;
      requestAnimationFrame(f);
    }
  };
  const steps = all(".step");
  const stack = all<HTMLImageElement>("#daystack img");
  const stackEl = one("#daystack");
  const url = one("#dayurl");
  const clock = one("#clock");
  const ticks = all(".ticks span", clock);
  const popEls = all("#pops > .pop");
  let day = -1;
  const setDay = (n: number) => {
    if (n === day) return;
    const prev = day;
    stackEl.classList.toggle("up", n < day);
    day = n;
    void stackEl.offsetWidth;
    stack.forEach((m, i) => {
      m.classList.toggle("prev", i === prev);
      m.classList.toggle("on", i === n);
    });
    steps.forEach((s, i) => {
      s.classList.toggle("on", i === n);
    });
    restart(steps[n]!);
    popEls.forEach((p, i) => {
      p.classList.toggle("on", i === n);
    });
    countUp(popEls[n]!);
    clock.style.setProperty("--p", String(n / 3));
    ticks.forEach((t, i) => {
      t.classList.toggle("on", i === n);
    });
    url.textContent = `gawi.forgeplayground.com/${steps[n]!.dataset.url}`;
    restart(url);
  };
  on(url, "animationend", () => url.classList.remove("play"));
  const dayObs = keep(
    new IntersectionObserver(
      (es) => {
        for (const e of es) if (e.isIntersecting) setDay(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    ),
  );
  for (const s of steps) dayObs.observe(s);
  // Phones show each step's own card under its screenshot, played once as it scrolls in.
  const stepObs = keep(
    new IntersectionObserver(
      (es) => {
        for (const e of es) {
          if (!e.isIntersecting || window.innerWidth > 860) continue;
          const card = e.target.querySelector(".pop")!;
          card.classList.add("on");
          restart(e.target);
          countUp(card);
          stepObs.unobserve(e.target);
        }
      },
      { threshold: 0.35 },
    ),
  );
  for (const s of steps) stepObs.observe(s);

  /* Quick log demo: types a line, then shows the form Gawi would open. */
  const tries = one("#tries");
  const typed = one("#typed");
  const draft = one("#draft");
  const kind = one("#kind");
  const fields = one("#fields");
  let timer = 0;
  let auto = 0;
  let cur = -1;
  undo.push(() => {
    window.clearTimeout(timer);
    window.clearInterval(auto);
  });
  const show = (i: number) => {
    cur = i;
    window.clearTimeout(timer);
    const x = EXAMPLES[i]!;
    [...tries.children].forEach((b, j) => {
      b.setAttribute("aria-pressed", String(j === i));
    });
    draft.classList.remove("ready");
    kind.innerHTML = `${icon("more", 16)} Reading…`;
    fields.innerHTML = "";
    typed.textContent = "";
    let n = 0;
    const done = () => {
      kind.innerHTML = `${icon(x.ic, 16)} ${x.kind} form, filled in`;
      fields.innerHTML = x.fields.map(([a, b]) => `<div><small>${a}</small><strong>${b}</strong></div>`).join("");
      requestAnimationFrame(() => requestAnimationFrame(() => alive && draft.classList.add("ready")));
    };
    if (reduce) {
      typed.textContent = x.line;
      done();
      return;
    }
    const tick = () => {
      typed.textContent = x.line.slice(0, ++n);
      timer = n < x.line.length ? later(tick, 55 + Math.random() * 60) : later(done, 380);
    };
    tick();
  };
  on(tries, "click", (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>("button");
    if (!b) return;
    window.clearInterval(auto);
    auto = -1;
    show(Number(b.dataset.i));
  });
  keep(
    new IntersectionObserver(
      ([e]) => {
        if (!e!.isIntersecting || auto || cur >= 0) return;
        show(0);
        auto = window.setInterval(() => show((cur + 1) % EXAMPLES.length), 5200);
      },
      { threshold: 0.5 },
    ),
  ).observe(one(".qlbox"));

  /* Devices: each tab owns one screen-height of scroll; the section stays pinned until all three are seen. */
  const tabs = all<HTMLButtonElement>("#tabs button");
  const panes = all(".pane");
  const infos = all(".dinfo");
  const hint = one("#devhint span");
  const prog = one("#devprog");
  const devSec = one("#devices");
  let dev = -1;
  const setDev = (i: number) => {
    if (i === dev) return;
    dev = i;
    const key = DEVICES[i]!;
    tabs.forEach((t, j) => {
      t.setAttribute("aria-selected", String(j === i));
      t.tabIndex = j === i ? 0 : -1;
    });
    for (const p of panes) p.classList.toggle("on", p.id === `p-${key}`);
    for (const d of infos) d.classList.toggle("on", d.dataset.k === key);
    hint.textContent = i < 2 ? `Scroll to see ${DEVICE_NAMES[i + 1]}` : "Keep scrolling to continue";
    prog.style.setProperty("--p", String((i + 1) / 3));
  };
  const goDev = (i: number) =>
    window.scrollTo({
      top: devSec.offsetTop - NAV + i * window.innerHeight + window.innerHeight * 0.35,
      behavior: reduce ? "auto" : "smooth",
    });
  tabs.forEach((t, i) => {
    on(t, "click", () => goDev(i));
    on(t, "keydown", (e) => {
      const key = (e as KeyboardEvent).key;
      if (key !== "ArrowRight" && key !== "ArrowLeft") return;
      const n = (i + (key === "ArrowRight" ? 1 : 2)) % 3;
      goDev(n);
      tabs[n]!.focus();
    });
  });
  setDev(0);
  const devObs = keep(
    new IntersectionObserver(
      (es) => {
        for (const e of es) if (e.isIntersecting) setDev(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-50% 0px -50% 0px" },
    ),
  );
  for (const m of all(".devmark")) devObs.observe(m);

  return () => {
    for (const fn of undo.reverse()) fn();
  };
}
