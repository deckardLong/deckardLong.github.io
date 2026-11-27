/* ============================================================
   Portfolio JS — calm motion, theme switching, perf-aware loops
   ============================================================ */

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/* Ambient motion (canvases, orbit, marquee, log feed) is already slow and gentle, so it keeps running even when
   the OS asks for reduced motion (Windows "Animation effects: off" triggers this). Only pointer-driven / large
   movements are disabled under REDUCED_MOTION. Set STATIC_MOTION = REDUCED_MOTION to freeze everything instead. */
const STATIC_MOTION = false;
const root = document.documentElement;

/* Shared run-state: heavy loops pause when the hero is off-screen or the tab is hidden */
const RUN = { hero: true, page: !document.hidden };
const heroActive = () => RUN.hero && RUN.page;
document.addEventListener('visibilitychange', () => { RUN.page = !document.hidden; wake(); });
{
  const hero = document.querySelector('.hero');
  if (hero && 'IntersectionObserver' in window) {
    new IntersectionObserver((entries) => { RUN.hero = entries[0].isIntersecting; wake(); }, { threshold: 0 }).observe(hero);
  }
}
const wakers = [];
function wake() { if (heroActive()) wakers.forEach((fn) => fn()); }

/* ---------- Theme ---------- */
const PALETTES = {
  dark:  { cyan: '87, 189, 218',  violet: '159, 134, 224', mint: '98, 205, 186', star: '205, 218, 255', line: '160, 190, 240', grid: 'rgba(255,255,255,0.03)', ring: '255,255,255', meta: '#050714' },
  light: { cyan: '11, 136, 173',  violet: '106, 79, 208',  mint: '12, 149, 128', star: '60, 80, 140',   line: '70, 95, 160',   grid: 'rgba(15,23,42,0.05)',   ring: '15,23,42',    meta: '#f5f7fb' },
};
const currentTheme = () => (root.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
let PAL = PALETTES[currentTheme()];

function applyTheme(theme) {
  root.setAttribute('data-theme', theme);
  try { localStorage.setItem('theme', theme); } catch (e) {}
  PAL = PALETTES[theme];
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', PAL.meta);
  const btn = document.querySelector('.theme-toggle');
  if (btn) btn.setAttribute('aria-label', theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme');
  window.dispatchEvent(new Event('themechange'));
}
applyTheme(currentTheme());

(() => {
  const btn = document.querySelector('.theme-toggle');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const next = currentTheme() === 'light' ? 'dark' : 'light';
    if (REDUCED_MOTION) { applyTheme(next); return; }

    // Circular reveal from the toggle where supported (GPU-composited snapshot)
    if (document.startViewTransition) {
      const r = btn.getBoundingClientRect();
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      const end = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      const vt = document.startViewTransition(() => applyTheme(next));
      vt.ready.then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
          { duration: 750, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' }
        );
      }).catch(() => {});
      return;
    }
    // Fallback: short colour cross-fade
    root.classList.add('theme-anim');
    applyTheme(next);
    setTimeout(() => root.classList.remove('theme-anim'), 650);
  });

  // follow OS changes only if the visitor never chose explicitly
  const mq = window.matchMedia('(prefers-color-scheme: light)');
  const onOS = (e) => {
    let saved = null;
    try { saved = localStorage.getItem('theme'); } catch (err) {}
    if (!saved) applyTheme(e.matches ? 'light' : 'dark');
  };
  if (mq.addEventListener) mq.addEventListener('change', onOS);
})();

/* ---------- Pointer-driven effects (cursor glow + hero orb parallax) — one rAF, sleeps when settled ---------- */
(() => {
  if (REDUCED_MOTION || window.matchMedia('(hover: none)').matches) return;
  const glow = document.querySelector('.cursor-glow');
  const orb = document.querySelector('.hero-orb');
  let tx = innerWidth / 2, ty = innerHeight / 2, cx = tx, cy = ty;
  let ox = 0, oy = 0, otx = 0, oty = 0;
  let running = false;

  function tick() {
    cx += (tx - cx) * 0.06;
    cy += (ty - cy) * 0.06;
    ox += (otx - ox) * 0.04;
    oy += (oty - oy) * 0.04;
    if (glow) glow.style.transform = `translate3d(${cx - 260}px, ${cy - 260}px, 0)`;
    if (orb && RUN.hero) orb.style.translate = `${ox.toFixed(1)}px ${oy.toFixed(1)}px`;
    const settled = Math.abs(tx - cx) < 0.3 && Math.abs(ty - cy) < 0.3 && Math.abs(otx - ox) < 0.3 && Math.abs(oty - oy) < 0.3;
    if (settled) { running = false; return; }
    requestAnimationFrame(tick);
  }
  document.addEventListener('mousemove', (e) => {
    tx = e.clientX; ty = e.clientY;
    otx = (e.clientX / innerWidth - 0.5) * 30;
    oty = (e.clientY / innerHeight - 0.5) * 30;
    if (glow && !glow.classList.contains('on')) glow.classList.add('on');
    if (!running) { running = true; requestAnimationFrame(tick); }
  }, { passive: true });
  document.addEventListener('mouseleave', () => glow && glow.classList.remove('on'));
})();

/* ---------- Scroll progress + nav state (rAF-throttled) ---------- */
(() => {
  const progressBar = document.querySelector('.scroll-progress');
  const nav = document.querySelector('.nav');
  const links = document.querySelectorAll('.nav-link, .m-link');
  const sections = [...document.querySelectorAll('section[id]')];
  let offsets = [], maxScroll = 1, ticking = false, lastActive = null;

  function measure() {
    offsets = sections.map((s) => ({ id: s.id, top: s.getBoundingClientRect().top + scrollY }));
    maxScroll = Math.max(1, root.scrollHeight - innerHeight);
  }
  function update() {
    ticking = false;
    const y = scrollY;
    if (progressBar) progressBar.style.transform = `scaleX(${Math.min(1, y / maxScroll)})`;
    if (nav) nav.classList.toggle('scrolled', y > 30);
    const mid = y + innerHeight * 0.35;
    let active = offsets[0] && offsets[0].id;
    for (const o of offsets) if (o.top <= mid) active = o.id;
    if (y + innerHeight >= root.scrollHeight - 4 && offsets.length) active = offsets[offsets.length - 1].id;
    if (active !== lastActive) {
      lastActive = active;
      links.forEach((l) => l.classList.toggle('active', l.dataset.target === active));
    }
  }
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', () => { measure(); onScroll(); });
  window.addEventListener('load', () => { measure(); onScroll(); });
  measure(); update();
})();

/* ---------- Mobile menu ---------- */
(() => {
  const toggle = document.querySelector('.nav-toggle');
  const menu = document.getElementById('mobile-menu');
  if (!toggle || !menu) return;
  function setOpen(open) {
    document.body.classList.toggle('menu-open', open);
    toggle.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-hidden', String(!open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    document.body.style.overflow = open ? 'hidden' : '';
  }
  toggle.addEventListener('click', () => setOpen(!document.body.classList.contains('menu-open')));
  menu.querySelectorAll('a[href]').forEach((l) => l.addEventListener('click', () => setOpen(false)));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
  window.addEventListener('resize', () => { if (innerWidth > 860) setOpen(false); });
})();

/* ---------- Reveal on view ---------- */
(() => {
  const els = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window) || STATIC_MOTION) { els.forEach((el) => el.classList.add('in')); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -60px 0px' });
  els.forEach((el) => io.observe(el));
})();

/* ---------- Animated counters ---------- */
(() => {
  const els = document.querySelectorAll('[data-value]');
  const run = (el) => {
    const val = el.dataset.value;
    const num = parseFloat(val.replace(/[^\d.]/g, ''));
    const suffix = val.replace(/[\d.,]/g, '');
    if (STATIC_MOTION) { el.textContent = val; return; }
    const duration = 2600, start = performance.now();
    (function step(t) {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 4);
      el.textContent = Math.round(num * eased) + suffix;
      if (p < 1) requestAnimationFrame(step);
    })(start);
  };
  if (!('IntersectionObserver' in window)) { els.forEach(run); return; }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { setTimeout(() => run(e.target), 900); io.unobserve(e.target); } });
  }, { threshold: 0.5 });
  els.forEach((el) => io.observe(el));
})();

/* ---------- Typed roles (slower, calmer) ---------- */
(() => {
  const ROLES = ['Fresher / Junior AI Engineer', 'RAG Systems Builder', 'LLM Evaluation · RAGAS', 'CS Student @ HCMOU'];
  const el = document.querySelector('[data-typed]');
  if (!el || STATIC_MOTION) return;
  let idx = 0, char = ROLES[0].length, deleting = false;
  function loop() {
    const cur = ROLES[idx];
    if (!deleting) {
      char++;
      el.textContent = cur.slice(0, char);
      if (char >= cur.length) { setTimeout(() => { deleting = true; loop(); }, 2800); return; }
      setTimeout(loop, 95 + Math.random() * 40);
    } else {
      char--;
      el.textContent = cur.slice(0, char);
      if (char <= 0) { deleting = false; idx = (idx + 1) % ROLES.length; setTimeout(loop, 450); return; }
      setTimeout(loop, 45);
    }
  }
  setTimeout(() => { deleting = true; loop(); }, 3400);
})();

/* ---------- Skill card spotlight (rAF-throttled) ---------- */
document.querySelectorAll('.skill-card').forEach((card) => {
  let raf = 0, ex = 0, ey = 0;
  card.addEventListener('mousemove', (e) => {
    ex = e.clientX; ey = e.clientY;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${ex - r.left}px`);
      card.style.setProperty('--my', `${ey - r.top}px`);
      raf = 0;
    });
  }, { passive: true });
});

/* ---------- Orbit nodes positioning ---------- */
function placeOrbitNodes() {
  document.querySelectorAll('.orbit-stage').forEach((stage) => {
    const w = stage.clientWidth, h = stage.clientHeight;
    const cx = w / 2, cy = h / 2, size = Math.min(w, h);
    stage.querySelectorAll('.orbit-node').forEach((node) => {
      const ring = parseFloat(node.dataset.ring);
      const angle = parseFloat(node.dataset.angle) * Math.PI / 180;
      const radius = (size * ring) / 2;
      node.style.left = `${cx + Math.cos(angle) * radius}px`;
      node.style.top = `${cy + Math.sin(angle) * radius}px`;
    });
  });
}
placeOrbitNodes();
window.addEventListener('resize', placeOrbitNodes);
window.addEventListener('load', placeOrbitNodes);
if ('ResizeObserver' in window) {
  const st = document.querySelector('.orbit-stage');
  if (st) new ResizeObserver(placeOrbitNodes).observe(st);
}

/* ---------- Gentle magnetic CTA buttons ---------- */
if (!REDUCED_MOTION && !window.matchMedia('(hover: none)').matches) {
  document.querySelectorAll('.hero-ctas .btn').forEach((btn) => {
    btn.addEventListener('mousemove', (e) => {
      const r = btn.getBoundingClientRect();
      const x = e.clientX - r.left - r.width / 2;
      const y = e.clientY - r.top - r.height / 2;
      btn.style.transform = `translate(${x * 0.1}px, ${y * 0.14}px)`;
    });
    btn.addEventListener('mouseleave', () => { btn.style.transform = ''; });
  });
}

/* ---------- Console 3D tilt (soft) ---------- */
(() => {
  if (REDUCED_MOTION || window.matchMedia('(hover: none)').matches) return;
  const consoleEl = document.querySelector('.console');
  const heroRight = document.querySelector('.hero-right');
  if (!consoleEl || !heroRight) return;
  let raf = 0, ex = 0, ey = 0;
  heroRight.addEventListener('mousemove', (e) => {
    ex = e.clientX; ey = e.clientY;
    if (raf) return;
    raf = requestAnimationFrame(() => {
      const r = consoleEl.getBoundingClientRect();
      const px = (ex - r.left) / r.width - 0.5;
      const py = (ey - r.top) / r.height - 0.5;
      consoleEl.style.transform = `rotateY(${px * 3}deg) rotateX(${py * -2.2}deg)`;
      raf = 0;
    });
  });
  heroRight.addEventListener('mouseleave', () => { consoleEl.style.transform = ''; });
})();

/* ---------- Live terminal log feed (slow) ---------- */
(() => {
  const body = document.getElementById('terminal-body');
  if (!body) return;
  const LINES = [
    { lvl: 'req', msg: 'POST /ask · "compare LoRA vs QLoRA"' },
    { lvl: 'inf', msg: 'route → <span class="v">comparison</span> path' },
    { lvl: 'inf', msg: 'bm25.search · top-k=50' },
    { lvl: 'inf', msg: 'dense.search · <span class="v">bge-large-en-v1.5</span>' },
    { lvl: 'ok',  msg: 'RRF fused · 74 candidates' },
    { lvl: 'ok',  msg: 'cross-encoder rerank · top-8' },
    { lvl: 'inf', msg: 'grade_docs · 6/8 relevant' },
    { lvl: 'ok',  msg: 'generate · ollama <span class="v">qwen2.5</span>' },
    { lvl: 'ok',  msg: 'ragas.faithfulness · <span class="v">0.91</span>' },
    { lvl: 'req', msg: 'POST /prescription · image 1.2MB' },
    { lvl: 'inf', msg: 'agents ×3 · qwen2.5-vl · paddleocr · gemma3' },
    { lvl: 'warn', msg: 'field "dosage" disagree → ask user' },
    { lvl: 'ok',  msg: 'qdrant hybrid · <span class="v">bge-m3</span> dense+sparse' },
    { lvl: 'ok',  msg: 'answer · 4 citations · 1.4s' },
    { lvl: 'inf', msg: 'captum.IG · word attribution' },
    { lvl: 'ok',  msg: 'bamibert · human 0.97 · AI 0.03' },
    { lvl: 'warn', msg: 'low context recall → retry (1/2)' },
    { lvl: 'ok',  msg: 'GET /health · 200 OK · 9ms' },
  ];
  const LBL = { ok: 'OK', warn: 'WRN', req: 'REQ', inf: 'INF' };
  let i = Math.floor(Math.random() * LINES.length);
  const pad2 = (n) => String(n).padStart(2, '0');
  const nowStr = () => { const d = new Date(); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };
  const maxRows = () => Math.max(6, Math.floor((body.clientHeight - 28) / 21) + 1);

  function addLine(animate = true) {
    const l = LINES[i++ % LINES.length];
    const row = document.createElement('div');
    row.className = 'log-row';
    if (!animate) row.style.animation = 'none';
    row.innerHTML = `<span class="ts">${nowStr()}</span><span class="lvl ${l.lvl}">${LBL[l.lvl]}</span><span class="msg">${l.msg}</span>`;
    body.appendChild(row);
    const max = maxRows();
    while (body.children.length > max) body.firstElementChild.remove();
  }
  for (let k = 0; k < maxRows(); k++) addLine(false);
  if (STATIC_MOTION) return;
  setInterval(() => { if (heroActive()) addLine(); }, 2800);
})();

/* ---------- Live metrics + sparklines (slow) ---------- */
(() => {
  const rec = document.getElementById('m-rec');
  const fai = document.getElementById('m-fai');
  const lat = document.getElementById('m-lat');
  const ctx = document.getElementById('m-ctx');
  const q = document.getElementById('m-q');
  const scoreEl = document.getElementById('loss-readout');
  const queryEl = document.getElementById('epoch-readout');
  if (!rec) return;

  const sparks = ['spark-1', 'spark-2', 'spark-3', 'spark-4'].map((id) => document.getElementById(id));
  const data = sparks.map(() => Array.from({ length: 16 }, () => Math.random() * 0.5 + 0.3));
  const colorKeys = ['cyan', 'mint', 'violet', 'cyan'];
  const paths = sparks.map((svg, k) => {
    svg.innerHTML = `<path class="area" stroke="none"/><path class="ln" fill="none" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>`;
    return { area: svg.querySelector('.area'), ln: svg.querySelector('.ln'), key: colorKeys[k] };
  });
  function paint() {
    paths.forEach((p) => {
      p.ln.setAttribute('stroke', `rgb(${PAL[p.key]})`);
      p.area.setAttribute('fill', `rgba(${PAL[p.key]}, 0.14)`);
    });
  }
  function draw(k) {
    const arr = data[k], w = 50, h = 18, step = w / (arr.length - 1);
    let d = '';
    arr.forEach((v, i) => { d += (i ? 'L' : 'M') + (i * step).toFixed(1) + ',' + (h - v * h).toFixed(1) + ' '; });
    paths[k].ln.setAttribute('d', d);
    paths[k].area.setAttribute('d', d + `L${w},${h} L0,${h} Z`);
  }
  window.addEventListener('themechange', paint);
  paint();

  let r = 0.91, f = 0.88, l = 640, c = 0.84, queries = 1284;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function tick() {
    r = clamp(r + (Math.random() - 0.5) * 0.02, 0.84, 0.97);
    f = clamp(f + (Math.random() - 0.5) * 0.02, 0.8, 0.96);
    l = clamp(l + (Math.random() - 0.5) * 60, 420, 980);
    c = clamp(c + (Math.random() - 0.5) * 0.02, 0.76, 0.93);
    queries += 1 + Math.floor(Math.random() * 3);
    rec.textContent = r.toFixed(2);
    fai.textContent = f.toFixed(2);
    lat.textContent = Math.round(l);
    ctx.textContent = c.toFixed(2);
    q.textContent = queries.toLocaleString('en-US');
    if (scoreEl) scoreEl.textContent = `score · ${(0.85 + Math.random() * 0.1).toFixed(3)}`;
    if (queryEl) queryEl.textContent = `query ${queries}`;
    [r / 0.97, f / 0.96, 1 - l / 1100, c / 0.93].forEach((v, k) => { data[k].shift(); data[k].push(clamp(v * 0.9, 0.05, 0.95)); });
    sparks.forEach((_, k) => draw(k));
  }
  tick();
  if (!STATIC_MOTION) setInterval(() => { if (heroActive()) tick(); }, 3200);
})();

/* ---------- Canvas helpers ---------- */
function fitCanvas(canvas, ctx) {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { W: rect.width, H: rect.height };
}
/* pre-rendered radial glow sprite — far cheaper than a gradient per particle per frame */
function glowSprite(rgb, size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, `rgba(${rgb}, 0.9)`);
  grd.addColorStop(0.35, `rgba(${rgb}, 0.35)`);
  grd.addColorStop(1, `rgba(${rgb}, 0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  return c;
}

/* ============================================================
   Hero background canvas — slow constellation + rare meteors
   ============================================================ */
(() => {
  const canvas = document.getElementById('hero-bg-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, sprites = {};
  const mouse = { x: -9999, y: -9999 };
  const stars = [], meteors = [];
  let running = false, lastMeteor = 0, nextMeteor = 6000;

  function buildSprites() { sprites = { star: glowSprite(PAL.star), cyan: glowSprite(PAL.cyan), violet: glowSprite(PAL.violet) }; }
  function resize() {
    ({ W, H } = fitCanvas(canvas, ctx));
    stars.length = 0;
    const count = Math.min(innerWidth < 700 ? 40 : 75, Math.floor(W * H / 14000));
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * W, y: Math.random() * H,
        r: Math.random() * 1.3 + 0.35, a: Math.random() * 0.6 + 0.25,
        tw: Math.random() * Math.PI * 2, ts: Math.random() * 0.008 + 0.003,
        vx: (Math.random() - 0.5) * 0.04, vy: (Math.random() - 0.5) * 0.04,
      });
    }
    if (STATIC_MOTION) frame(0);
  }

  function frame(now) {
    if (!heroActive() && !STATIC_MOTION) { running = false; return; }
    ctx.clearRect(0, 0, W, H);

    // connections first (under the stars)
    ctx.lineWidth = 0.5;
    for (let i = 0; i < stars.length; i++) {
      const a = stars[i];
      for (let j = i + 1; j < stars.length; j++) {
        const b = stars[j];
        const dx = a.x - b.x, dy = a.y - b.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 11000) {
          ctx.strokeStyle = `rgba(${PAL.line}, ${(1 - d2 / 11000) * 0.09})`;
          ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
    }

    for (const s of stars) {
      if (!STATIC_MOTION) {
        s.x += s.vx; s.y += s.vy;
        if (s.x < 0) s.x = W; else if (s.x > W) s.x = 0;
        if (s.y < 0) s.y = H; else if (s.y > H) s.y = 0;
        s.tw += s.ts;
      }
      const alpha = s.a * (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(s.tw)));
      let px = s.x, py = s.y;
      const dx = s.x - mouse.x, dy = s.y - mouse.y, d = Math.hypot(dx, dy);
      if (d < 180 && d > 0.01) { const f = (180 - d) / 180 * 10; px += dx / d * f; py += dy / d * f; }
      const gs = s.r * 9;
      ctx.globalAlpha = alpha * 0.5;
      ctx.drawImage(sprites.star, px - gs / 2, py - gs / 2, gs, gs);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = `rgb(${PAL.star})`;
      ctx.beginPath(); ctx.arc(px, py, s.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (!STATIC_MOTION) {
      if (now - lastMeteor > nextMeteor) {
        const fromLeft = Math.random() < 0.5;
        meteors.push({
          x: fromLeft ? -40 : W + 40, y: Math.random() * H * 0.55,
          vx: (fromLeft ? 1 : -1) * (1.4 + Math.random() * 0.9), vy: 0.5 + Math.random() * 0.6,
          hue: Math.random() < 0.5 ? 'cyan' : 'violet',
        });
        lastMeteor = now; nextMeteor = 7000 + Math.random() * 5000;
      }
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i];
        m.x += m.vx; m.y += m.vy;
        if (m.x < -200 || m.x > W + 200 || m.y > H + 100) { meteors.splice(i, 1); continue; }
        const tx = m.x - m.vx * 40, ty = m.y - m.vy * 40;
        const g = ctx.createLinearGradient(tx, ty, m.x, m.y);
        g.addColorStop(0, `rgba(${PAL[m.hue]}, 0)`);
        g.addColorStop(1, `rgba(${PAL[m.hue]}, 0.6)`);
        ctx.strokeStyle = g; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(m.x, m.y); ctx.stroke();
        ctx.drawImage(sprites[m.hue], m.x - 6, m.y - 6, 12, 12);
      }
      requestAnimationFrame(frame);
    }
  }
  function start() { if (!running && !STATIC_MOTION && heroActive()) { running = true; requestAnimationFrame(frame); } }
  wakers.push(start);

  window.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
  }, { passive: true });
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 150); });
  window.addEventListener('themechange', () => { buildSprites(); if (STATIC_MOTION) frame(0); });
  buildSprites(); resize(); start();
})();

/* ============================================================
   Console mini canvas — retrieval graph with slow signals
   ============================================================ */
(() => {
  const canvas = document.getElementById('hero-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, sprites = {}, layers = [];
  const mouse = { x: -1000, y: -1000, active: false };
  const particles = [], signals = [];
  let running = false, lastSpawn = 0;
  const t0 = performance.now();

  function buildSprites() { sprites = { cyan: glowSprite(PAL.cyan), violet: glowSprite(PAL.violet), mint: glowSprite(PAL.mint) }; }
  function resize() {
    ({ W, H } = fitCanvas(canvas, ctx));
    layers = [];
    const cols = [3, 5, 6, 5, 3], padding = 40, colGap = (W - padding * 2) / (cols.length - 1);
    cols.forEach((n, ci) => {
      const x = padding + colGap * ci, rowGap = (H - 80) / (n + 1), layer = [];
      for (let i = 0; i < n; i++) {
        const y = 40 + rowGap * (i + 1);
        layer.push({ x, y, bx: x, by: y, phase: Math.random() * Math.PI * 2, act: Math.random() * 0.5, target: Math.random() });
      }
      layers.push(layer);
    });
    particles.length = 0;
    for (let i = 0; i < 24; i++) {
      particles.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - 0.5) * 0.08, vy: (Math.random() - 0.5) * 0.08, r: Math.random() * 1.1 + 0.4, a: Math.random() * 0.5 + 0.2 });
    }
    if (STATIC_MOTION) frame(performance.now());
  }

  function frame(now) {
    if (!heroActive() && !STATIC_MOTION) { running = false; return; }
    const t = (now - t0) / 1000;
    ctx.clearRect(0, 0, W, H);

    ctx.strokeStyle = PAL.grid; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < W; x += 32) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let y = 0; y < H; y += 32) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();

    ctx.fillStyle = `rgb(${PAL.star})`;
    for (const p of particles) {
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > W) p.vx *= -1;
      if (p.y < 0 || p.y > H) p.vy *= -1;
      ctx.globalAlpha = p.a * 0.4;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const layer of layers) for (const n of layer) {
      n.x = n.bx + Math.sin(t * 0.45 + n.phase) * 3;
      n.y = n.by + Math.cos(t * 0.35 + n.phase) * 3;
      if (mouse.active) {
        const dx = n.x - mouse.x, dy = n.y - mouse.y, d = Math.hypot(dx, dy);
        if (d < 80 && d > 0.01) { const f = (80 - d) / 80 * 10; n.x += dx / d * f; n.y += dy / d * f; }
      }
      n.act += (n.target - n.act) * 0.02;
      if (Math.random() < 0.003) n.target = Math.random();
    }

    ctx.lineWidth = 0.6;
    for (let li = 0; li < layers.length - 1; li++) {
      for (const a of layers[li]) for (const b of layers[li + 1]) {
        ctx.strokeStyle = `rgba(${PAL.line}, ${0.05 + 0.08 * Math.min(a.act, b.act)})`;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }

    if (!STATIC_MOTION && now - lastSpawn > 260 && layers.length > 1) {
      const li = Math.floor(Math.random() * (layers.length - 1));
      const from = layers[li][Math.floor(Math.random() * layers[li].length)];
      const to = layers[li + 1][Math.floor(Math.random() * layers[li + 1].length)];
      signals.push({ from, to, t: 0, speed: 0.005 + Math.random() * 0.005, hue: Math.random() < 0.5 ? 'cyan' : 'violet' });
      lastSpawn = now;
    }
    for (let i = signals.length - 1; i >= 0; i--) {
      const s = signals[i];
      s.t += s.speed;
      if (s.t >= 1) { signals.splice(i, 1); continue; }
      const e = s.t < 0.5 ? 2 * s.t * s.t : 1 - Math.pow(-2 * s.t + 2, 2) / 2; // ease-in-out
      const x = s.from.x + (s.to.x - s.from.x) * e;
      const y = s.from.y + (s.to.y - s.from.y) * e;
      ctx.globalAlpha = 0.85;
      ctx.drawImage(sprites[s.hue], x - 12, y - 12, 24, 24);
      ctx.globalAlpha = 1;
      s.to.act = Math.min(1, s.to.act + 0.015);
    }

    layers.forEach((layer, li) => {
      const edge = li === 0 || li === layers.length - 1;
      for (const n of layer) {
        const r = 4 + n.act * 2.2;
        ctx.globalAlpha = 0.35 * n.act;
        ctx.drawImage(sprites.cyan, n.x - r * 4, n.y - r * 4, r * 8, r * 8);
        ctx.globalAlpha = 1;
        ctx.fillStyle = edge ? `rgba(${PAL.violet}, ${0.55 + n.act * 0.45})` : `rgba(${PAL.cyan}, ${0.5 + n.act * 0.5})`;
        ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = `rgba(${PAL.ring}, ${0.1 + n.act * 0.18})`;
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(n.x, n.y, r + 2, 0, Math.PI * 2); ctx.stroke();
      }
    });

    if (!STATIC_MOTION) requestAnimationFrame(frame);
  }
  function start() { if (!running && !STATIC_MOTION && heroActive()) { running = true; requestAnimationFrame(frame); } }
  wakers.push(start);

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.active = true;
  });
  canvas.addEventListener('mouseleave', () => { mouse.active = false; });
  let rt; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 150); });
  window.addEventListener('themechange', () => { buildSprites(); if (STATIC_MOTION) frame(performance.now()); });
  buildSprites(); resize(); start();
})();

/* ---------- Footer year ---------- */
{ const y = document.getElementById('year'); if (y) y.textContent = new Date().getFullYear(); }
