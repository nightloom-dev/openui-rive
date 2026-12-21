/* @ds-bundle: {"format":4,"namespace":"Blueprint","components":[{"name":"Surface"},{"name":"Text"},{"name":"Number"},{"name":"Button"},{"name":"Slider"},{"name":"LineChart"}]} */
(function () {
  "use strict";

  var W = window, D = document;
  var SVG_NS = "http://www.w3.org/2000/svg";
  var uid = 0;

  /* ───────────── motion: one set of numbers for the whole system ─────────────
     The law of this style: everything is a line a pen draws. Nothing fades in from nowhere; it is drawn,
     measured and latched to the grid. Materials are ink and wire: fast, exact, almost no overshoot, and a
     click at the end. A material is a spring (stiffness k, damping c); a detent is a spring that latches.
     motion.energy scales how alive everything is: 0 is calm, 1 is the design, up to 1.6. */

  var mq = W.matchMedia ? W.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var motion = {
    reduced: !!(mq && mq.matches),
    energy: 1,
    grid: 8,            // px: contours, the selection frame and the pen's detents latch to it
    major: 5,           // every fifth grid line is a major one
    springs: {
      ui:       { k: 380, c: 30 },   // fades and reveals: settles without a visible overshoot
      wire:     { k: 520, c: 42 },   // Surface, Button: a stiff wire, dimension and extension lines
      snap:     { k: 900, c: 56 },   // Slider jaw, chart probe and mark: travel into a detent
      plot:     { k: 420, c: 38 },   // LineChart: every vertex of the line
      band:     { k: 700, c: 50 },   // Tabs: leading edge of the rubber frame
      bandTail: { k: 240, c: 26 },   // Tabs: trailing edge, let go a moment later
      leader:   { k: 240, c: 17 },   // Slider: the callout follows its jaw late; the only soft thing here
      core:     { k: 260, c: 32.3 }  // the plotter pen: a servo with a speed limit on each axis
    },
    penSpeed: 1500,     // px per second, per axis: the pen's rapid travel
    inkSpeed: 3000,     // px per second: how fast a contour is drawn
    wetMs: 240,         // a fresh stroke stays wet this long behind the pen
    dryMs: 900,         // and this long to dry to its resting weight (CSS)
    antsSpeed: 12,      // px per second: the dashed frame of the active object
    lightPeriod: 9000,  // ms, one pass of the calibration line down and across the grid
    sheenPeriod: 7000,  // ms between pen passes around the primary button
    drawMs: 1000,       // line chart: axes, then the line, left to right
    cometMs: 1100,      // a pen pass runs the length of the line
    cometEvery: 2600,   // ms between passes when the chart runs them by itself
    coolMs: 1200,       // revision mark dries from accent to its own colour (CSS)
    staggerMs: 28,      // per digit, from the lowest
    waveSpeed: 900      // px per second: the re-inking front, on the grid and to the other cards
  };

  function assign(a, b) { if (b) for (var k in b) if (b[k] !== undefined) a[k] = b[k]; return a; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mod(n, m) { return ((n % m) + m) % m; }
  function h(tag, cls, text) { var e = D.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function sv(tag, attrs) { var e = D.createElementNS(SVG_NS, tag); if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function now() { return W.performance ? performance.now() : Date.now(); }
  function en() { return motion.reduced ? 0 : motion.energy; }
  function f1(n) { return (Math.round(n * 10) / 10).toString(); }
  function f2(n) { return (Math.round(n * 100) / 100).toString(); }

  /* one requestAnimationFrame loop; a task returns false when it has come to rest */
  var tasks = [], raf = 0, last = 0, inFrame = false;
  function frame(t) {
    raf = 0; inFrame = true;
    var dt = Math.min(0.05, (t - last) / 1000);
    if (!(dt > 0)) dt = 0.016;
    last = t;
    var live = tasks.slice();
    for (var i = 0; i < live.length; i++) {
      if (live[i](dt, t) === false) { var j = tasks.indexOf(live[i]); if (j > -1) tasks.splice(j, 1); }
    }
    inFrame = false;
    if (tasks.length) raf = W.requestAnimationFrame(frame);
  }
  /* a task started from inside a frame joins the next one; there is never a second loop */
  function run(task) {
    if (tasks.indexOf(task) < 0) tasks.push(task);
    if (!raf && !inFrame) { last = now(); raf = W.requestAnimationFrame(frame); }
  }

  function Spring(x, cfg, eps) { this.x = x; this.t = x; this.v = 0; this.k = cfg.k; this.c = cfg.c; this.eps = eps || 0.01; }
  Spring.prototype.step = function (dt) {
    if (motion.reduced) { this.x = this.t; this.v = 0; return false; }
    /* energy moves the damping between critical (calm) and the material's own (alive) */
    var cc = 2 * Math.sqrt(this.k), e = motion.energy, c = this.c;
    if (c < cc) c = e <= 1 ? cc + (c - cc) * e : c / (1 + (e - 1) * 0.9);
    var n = Math.max(1, Math.ceil(dt / 0.004)), hh = dt / n;
    while (n--) { this.v += (-this.k * (this.x - this.t) - c * this.v) * hh; this.x += this.v * hh; }
    if (Math.abs(this.v) < this.eps * 4 && Math.abs(this.x - this.t) < this.eps) { this.x = this.t; this.v = 0; return false; }
    return true;
  };
  Spring.prototype.jump = function (x) { this.x = this.t = x; this.v = 0; };

  /* a detent: the same spring, but it does not creep into place. Inside the capture distance it latches,
     and that is the click: `clicked` is raised once, for the owner to answer and clear. */
  function Detent(x, cfg, cap) { Spring.call(this, x, cfg, 0.01); this.cap = cap || 0.6; this.clicked = false; }
  Detent.prototype = Object.create(Spring.prototype);
  Detent.prototype.step = function (dt) {
    var away = this.x !== this.t;
    var moving = Spring.prototype.step.call(this, dt);
    if (moving && Math.abs(this.x - this.t) < this.cap && Math.abs(this.v) < 900) { this.x = this.t; this.v = 0; moving = false; }
    if (away && !moving) this.clicked = true;
    return moving;
  };
  function clicked(s) { if (!s.clicked) return false; s.clicked = false; return !motion.reduced; }

  /* the speed profile of a plotter: accelerate, cruise, brake */
  function trap(p) {
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    var a = 0.22, v = 1 / (1 - a);
    return p < a ? 0.5 * v * p * p / a : p > 1 - a ? 1 - 0.5 * v * (1 - p) * (1 - p) / a : v * (p - a / 2);
  }

  /* ───────────── ink: trim paths ─────────────
     A stroke is shown through intervals [a0, b0, a1, b1, …] in px along its path. dash() turns them into a
     dash pattern, so one path can be a contour with gaps, a pen that has drawn part of it, or a run of dashes. */

  function dash(el, iv, len) {
    if (!iv.length) { if (el.__off !== 1) { el.__off = 1; el.style.visibility = "hidden"; } return; }
    if (el.__off === 1) { el.__off = 0; el.style.visibility = ""; }
    var arr = [], i;
    for (i = 0; i < iv.length; i += 2) { if (i) arr.push(f2(iv[i] - iv[i - 1])); arr.push(f2(iv[i + 1] - iv[i])); }
    arr.push(f2(len + 4));
    el.setAttribute("stroke-dasharray", arr.join(" "));
    el.setAttribute("stroke-dashoffset", f2(-iv[0]));
  }
  /* the part of the sorted intervals `iv` that lies inside [a, b] */
  function within(iv, a, b) {
    var out = [];
    if (b <= a) return out;
    for (var i = 0; i < iv.length; i += 2) {
      var x = Math.max(iv[i], a), y = Math.min(iv[i + 1], b);
      if (y - x > 0.01) out.push(x, y);
    }
    return out;
  }
  /* the same on a closed path of length P, where [a, b] may run past the seam */
  function around(iv, a, b, P) {
    if (b - a >= P) return iv.slice();
    a = mod(a, P); b = a + Math.max(0, Math.min(P, b - a));
    if (b <= P) return within(iv, a, b);
    return within(iv, 0, b - P).concat(within(iv, a, P));
  }
  function sorted(iv) {
    var p = [], i;
    for (i = 0; i < iv.length; i += 2) p.push([iv[i], iv[i + 1]]);
    p.sort(function (m, n) { return m[0] - n[0]; });
    var out = [];
    for (i = 0; i < p.length; i++) {
      if (out.length && p[i][0] <= out[out.length - 1] + 0.01) out[out.length - 1] = Math.max(out[out.length - 1], p[i][1]);
      else out.push(p[i][0], p[i][1]);
    }
    return out;
  }
  /* cut intervals into dashes: for a pencil line, a hidden line, a past revision */
  function chop(iv, on, off) {
    var out = [];
    for (var i = 0; i < iv.length; i += 2) for (var x = iv[i]; x < iv[i + 1]; x += on + off) out.push(x, Math.min(iv[i + 1], x + on));
    return out;
  }

  /* ───────────── the pointer: position and speed, shared by every object ───────────── */

  var ptr = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0, inside: false, touch: false, n: 0 };
  var sceneFns = [];
  function sceneTick(dt, t) {
    if (t - ptr.t > 40) { var k = Math.exp(-dt * 7); ptr.vx *= k; ptr.vy *= k; }
    for (var i = 0; i < sceneFns.length; i++) sceneFns[i](dt, t);
    return sceneFns.length > 0 && !motion.reduced;
  }
  function scene(fn) { sceneFns.push(fn); run(sceneTick); }
  D.addEventListener("pointermove", function (e) {
    var t = now(), dt = t - ptr.t;
    if (ptr.t && dt > 0 && dt < 120) {
      ptr.vx += ((e.clientX - ptr.x) / Math.max(8, dt) * 1000 - ptr.vx) * 0.4;
      ptr.vy += ((e.clientY - ptr.y) / Math.max(8, dt) * 1000 - ptr.vy) * 0.4;
    }
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = t; ptr.inside = true; ptr.touch = e.pointerType === "touch"; ptr.n++;
    if (sceneFns.length) run(sceneTick);
  }, { passive: true });
  D.documentElement.addEventListener("pointerleave", function () { ptr.inside = false; ptr.n++; if (sceneFns.length) run(sceneTick); });

  /* ───────────── the energy bus: every event is an impulse with a place and a power ─────────────
     kind: "ui" (a press, a release), "data" (a value changed), "stream" (the model is writing).
     pulse: true re-inks the contour of the card the impulse was born in. */

  var subs = [];
  var bus = {
    on: function (fn) { subs.push(fn); return function () { var i = subs.indexOf(fn); if (i > -1) subs.splice(i, 1); }; },
    emit: function (ev) {
      if (motion.reduced) return;
      ev = assign({ x: W.innerWidth / 2, y: W.innerHeight / 2, power: 0.4, kind: "ui", pulse: false, quiet: false, t: now() }, ev);
      ev.px = ev.x + W.scrollX; ev.py = ev.y + W.scrollY;
      for (var i = 0; i < subs.length; i++) subs[i](ev);
    }
  };
  function emitFrom(el, ev) {
    var r = el.getBoundingClientRect();
    bus.emit(assign({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, ev));
  }

  /* ───────────── calibration: the one thing that moves by itself on the backdrop ─────────────
     It keeps the name `light` so a screen written for another skin of the same schema can start and stop it. */

  var light = {
    period: motion.lightPeriod,
    on: true,
    start: function () { this.on = true; if (sceneFns.length) run(sceneTick); },
    stop: function () { this.on = false; }
  };

  if (mq) {
    var onMq = function (e) { motion.reduced = !!e.matches; fieldsDirty(); if (sceneFns.length) run(sceneTick); };
    if (mq.addEventListener) mq.addEventListener("change", onMq); else if (mq.addListener) mq.addListener(onMq);
  }

  function setEnergy(v) {
    motion.energy = clamp(+v || 0, 0, 1.6);
    D.documentElement.classList.toggle("bp-calm", motion.energy < 0.05);
    D.documentElement.style.setProperty("--bp-e", f2(motion.energy));
    fieldsDirty();
    if (sceneFns.length) run(sceneTick);
  }

  /* ───────────── the crawling dashed frame of whatever is active, focused or selected ─────────────
     One phase for every frame on the page, so they crawl in step. */

  var ants = [], antPhase = 0, antsOn = false;
  function antsTick(dt) {
    var e = en();
    if (!ants.length || e <= 0) return;
    antPhase = mod(antPhase + dt * motion.antsSpeed * e, 4800);
    for (var i = 0; i < ants.length; i++) ants[i].setAttribute("stroke-dashoffset", f2(-mod(antPhase * (ants[i].__ant || 1), 8)));
  }
  function crawl(el, on, speed) {
    var i = ants.indexOf(el);
    el.__ant = speed || 1;
    if (on && i < 0) { ants.push(el); if (!antsOn) { antsOn = true; scene(antsTick); } }
    else if (!on && i > -1) ants.splice(i, 1);
  }

  function rgbOf(el, name, fallback) {
    var p = h("i"); p.style.cssText = "position:absolute;width:0;height:0;color:var(" + name + ")";
    el.appendChild(p);
    var m = W.getComputedStyle(p).color.match(/[\d.]+/g);
    p.remove();
    return m ? "rgb(" + m[0] + "," + m[1] + "," + m[2] + ")" : fallback || "rgb(241,244,238)";
  }

  /* ───────────── the backdrop: a millimetre grid in document coordinates ─────────────
     Minor lines every motion.grid px, a major one every fifth. A thin calibration line passes over it.
     Every impulse of the bus is a re-inking front: the grid lines inside the ring are brighter for a moment. */

  var fields = [], inst = { n: 0, rect: null, pen: null };
  function fieldsDirty() { for (var i = 0; i < fields.length; i++) fields[i].redraw(); instTouch(); }
  function instTouch() { inst.n++; if (sceneFns.length) run(sceneTick); }

  function Field(host, o) {
    o = assign({ fixed: false }, o);
    var cv = h("canvas", "bp-field" + (o.fixed ? " bp-field--fixed" : ""));
    cv.setAttribute("aria-hidden", "true");
    host.insertBefore(cv, host.firstChild);
    var ctx = cv.getContext && cv.getContext("2d");
    if (!ctx) return null;
    var ink = rgbOf(host, "--ink"), acc = rgbOf(host, "--accent", "rgb(255,178,36)");
    var w = 0, hh = 0, dpr = 1, ox = 0, oy = 0, ripples = [], dirty = true, had = false, calPrev = null, lastCal = -1e9;
    var G = motion.grid, MJ = motion.major;

    function size() {
      dpr = Math.min(2, W.devicePixelRatio || 1);
      w = o.fixed ? W.innerWidth : host.clientWidth;
      hh = o.fixed ? W.innerHeight : host.clientHeight;
      cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(hh * dpr));
      if (!o.fixed) { cv.style.width = w + "px"; cv.style.height = hh + "px"; }
      dirty = true;
    }
    bus.on(function (ev) {
      ripples.push({ x: ev.px, y: ev.py, t0: ev.t, p: ev.power, reach: 110 + 1000 * ev.power, a: ev.kind !== "ui" });
      if (ripples.length > 8) ripples.shift();
    });

    function grid() {
      var i0 = Math.ceil(ox / G), j0 = Math.ceil(oy / G), i, j, x, y;
      ctx.fillStyle = ink;
      ctx.globalAlpha = 0.05;
      for (i = i0; (x = i * G - ox) < w; i++) if (i % MJ) ctx.fillRect(x, 0, 1, hh);
      for (j = j0; (y = j * G - oy) < hh; j++) if (j % MJ) ctx.fillRect(0, y, w, 1);
      ctx.globalAlpha = 0.11;
      for (i = i0; (x = i * G - ox) < w; i++) if (!(i % MJ)) ctx.fillRect(x, 0, 1, hh);
      for (j = j0; (y = j * G - oy) < hh; j++) if (!(j % MJ)) ctx.fillRect(0, y, w, 1);
    }
    /* every grid line that crosses the ring r0..r1, as 1 px rectangles in the current path */
    function ring(cx, cy, r1, r0) {
      var i, j, x, y, d, a, b;
      r0 = Math.max(0, r0);
      for (j = Math.ceil((cy - r1 + oy) / G); (y = j * G - oy) <= cy + r1; j++) {
        if (y < -1 || y > hh) continue;
        d = y - cy; a = Math.sqrt(Math.max(0, r1 * r1 - d * d));
        if (Math.abs(d) < r0) { b = Math.sqrt(r0 * r0 - d * d); ctx.rect(cx - a, y, a - b, 1); ctx.rect(cx + b, y, a - b, 1); }
        else ctx.rect(cx - a, y, 2 * a, 1);
      }
      for (i = Math.ceil((cx - r1 + ox) / G); (x = i * G - ox) <= cx + r1; i++) {
        if (x < -1 || x > w) continue;
        d = x - cx; a = Math.sqrt(Math.max(0, r1 * r1 - d * d));
        if (Math.abs(d) < r0) { b = Math.sqrt(r0 * r0 - d * d); ctx.rect(x, cy - a, 1, a - b); ctx.rect(x, cy + b, 1, a - b); }
        else ctx.rect(x, cy - a, 1, 2 * a);
      }
    }
    function paint(rp, cal) {
      var i, x, y, q;
      ctx.clearRect(0, 0, w, hh);
      grid();
      if (cal) {
        /* the calibration line: one thin pass, with a tick where it crosses a major line */
        ctx.fillStyle = ink; ctx.globalAlpha = 0.07;
        if (cal.h) ctx.fillRect(0, cal.p, w, 1); else ctx.fillRect(cal.p, 0, 1, hh);
        ctx.globalAlpha = 0.16;
        if (cal.h) { for (i = Math.ceil(ox / (G * MJ)); (x = i * G * MJ - ox) < w; i++) ctx.fillRect(x, cal.p - 3, 1, 7); }
        else for (i = Math.ceil(oy / (G * MJ)); (y = i * G * MJ - oy) < hh; i++) ctx.fillRect(cal.p - 3, y, 7, 1);
      }
      for (q = 0; q < rp.length; q++) {
        var r = rp[q];
        ctx.fillStyle = r.acc ? acc : ink;
        ctx.beginPath(); ring(r.x, r.y, r.r, r.r - 10); ctx.globalAlpha = Math.min(0.8, r.a * 1.3); ctx.fill();    // the wet front
        ctx.beginPath(); ring(r.x, r.y, r.r - 10, r.r - 56); ctx.globalAlpha = Math.min(0.4, r.a * 0.42); ctx.fill(); // drying behind it
        ctx.globalAlpha = Math.min(0.5, r.a * 0.7); ctx.strokeStyle = r.acc ? acc : ink; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, 6.2832); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    function strip(c) { if (!c) return; if (c.h) ctx.rect(0, c.p - 5, w, 11); else ctx.rect(c.p - 5, 0, 11, hh); }

    function draw(dt, t) {
      if (!w || !hh) return;
      var e = en(), i, rp = [];
      for (i = ripples.length - 1; i >= 0; i--) {
        var rr = ripples[i], age = (t - rr.t0) / 1000, rad = 14 + motion.waveSpeed * age;
        if (rad > rr.reach) { ripples.splice(i, 1); continue; }
        if (age < 0 || e <= 0) continue;
        rp.push({ x: rr.x - ox, y: rr.y - oy, r: rad, a: rr.p * Math.pow(1 - rad / rr.reach, 1.3) * Math.min(1.4, 0.3 + 0.7 * e), acc: rr.a });
      }
      var cal = null;
      if (e > 0 && light.on) {
        var u = mod(t, light.period) / light.period;
        cal = u < 0.5 ? { h: true, p: Math.round(u * 2 * (hh + 40)) - 20 } : { h: false, p: Math.round((u - 0.5) * 2 * (w + 40)) - 20 };
      }
      var full = dirty || rp.length > 0 || had;
      if (!full && !cal && !calPrev) return;
      if (!full && t - lastCal < 33) return;               // the calibration line alone runs at 30 fps
      if (!o.fixed) { var hr = host.getBoundingClientRect(); ox = Math.round(hr.left + W.scrollX); oy = Math.round(hr.top + W.scrollY); }
      else { ox = Math.round(W.scrollX); oy = Math.round(W.scrollY); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (full) paint(rp, cal);
      else { ctx.save(); ctx.beginPath(); strip(calPrev); strip(cal); ctx.clip(); paint(rp, cal); ctx.restore(); }  // only the strip the line left and the one it entered
      had = rp.length > 0; calPrev = cal; lastCal = t; dirty = false;
    }

    size();
    if (W.ResizeObserver && !o.fixed) new ResizeObserver(size).observe(host);
    W.addEventListener("resize", size);
    if (o.fixed) W.addEventListener("scroll", function () { dirty = true; if (motion.reduced) draw(0, now()); }, { passive: true });
    if (motion.reduced) draw(0, now());
    scene(draw);
    var f = { el: cv, redraw: function () { dirty = true; if (motion.reduced) draw(0, now()); } };
    fields.push(f);
    return f;
  }

  /* ───────────── instruments: rulers on two edges, a crosshair over the whole canvas, the selection frame ─────────────
     Rulers count document pixels. They carry the cursor, the extents of the active card and the pen. */

  function Instruments(host, o) {
    var fixed = !!o.fixed, S = motion.springs, G = motion.grid, MJ = motion.major;
    var top = h("canvas", "bp-ruler bp-ruler--x" + (fixed ? " is-fixed" : "")), left = h("canvas", "bp-ruler bp-ruler--y" + (fixed ? " is-fixed" : ""));
    var ov = sv("svg", { "class": "bp-overlay" + (fixed ? " is-fixed" : ""), "aria-hidden": "true" });
    var cx = sv("line", { "class": "bp-cross" }), cy = sv("line", { "class": "bp-cross" });
    var sel = sv("g", { "class": "bp-select" }), selRect = sv("rect"), grips = sv("path", { "class": "bp-select__grips" });
    var selW = sv("text", { "text-anchor": "middle" }), selH = sv("text", { "text-anchor": "middle" });
    top.setAttribute("aria-hidden", "true"); left.setAttribute("aria-hidden", "true");
    sel.appendChild(selRect); sel.appendChild(grips); sel.appendChild(selW); sel.appendChild(selH);
    ov.appendChild(cx); ov.appendChild(cy); ov.appendChild(sel);
    host.appendChild(left); host.appendChild(top); host.appendChild(ov);
    sel.style.display = "none"; cx.style.display = "none"; cy.style.display = "none";
    var tc = top.getContext && top.getContext("2d"), lc = left.getContext && left.getContext("2d");
    if (!tc || !lc) return null;
    var ink = rgbOf(host, "--ink"), bg = rgbOf(host, "--backdrop", "rgb(11,47,85)"), acc = rgbOf(host, "--accent", "rgb(255,178,36)");
    var mono = (W.getComputedStyle(host).getPropertyValue("--font-mono") || "").trim() || "monospace";
    var w = 0, hh = 0, dpr = 1, R = 18, seenPtr = -1, seenInst = -1, lsx = -1, lsy = -1, stale = true;

    function size() {
      dpr = Math.min(2, W.devicePixelRatio || 1);
      w = fixed ? W.innerWidth : host.clientWidth;
      hh = fixed ? W.innerHeight : host.clientHeight;
      R = parseFloat(W.getComputedStyle(host).getPropertyValue("--bp-ruler")) || 18;
      top.width = Math.max(1, Math.round(w * dpr)); top.height = Math.max(1, Math.round(R * dpr));
      left.width = Math.max(1, Math.round(R * dpr)); left.height = Math.max(1, Math.round(hh * dpr));
      top.style.width = w + "px"; top.style.height = R + "px"; left.style.width = R + "px"; left.style.height = hh + "px";
      ov.setAttribute("width", w); ov.setAttribute("height", hh);
      stale = true;
      if (sceneFns.length) run(sceneTick);
    }
    /* one ruler strip, `len` long and R thick. `o0` is the document coordinate of its start; with flip the
       strip is drawn turned a quarter, so positions run the other way and numbers read upward. */
    function rule(c, len, o0, flip, a0, a1, pen, cur, live, axis) {
      var i, v, fs = R < 16 ? 8 : 9, base = R - (R < 16 ? 6 : 7);
      function at(p) { return flip ? len - p : p; }
      c.clearRect(0, 0, len, R);
      c.globalAlpha = 0.94; c.fillStyle = bg; c.fillRect(0, 0, len, R);
      c.fillStyle = ink; c.font = "500 " + fs + "px " + mono; c.textBaseline = "alphabetic";
      if (a1 > a0) {                                        // the extents of the active card
        c.globalAlpha = 0.13; c.fillRect(Math.min(at(a0), at(a1)), 0, a1 - a0, R);
        c.globalAlpha = 0.95; c.fillRect(at(a0), 0, 1, R); c.fillRect(at(a1), 0, 1, R);
      }
      for (i = Math.ceil((o0 + R) / G); (v = i * G - o0) < len; i++) {
        var major = !(i % MJ);
        c.globalAlpha = major ? 0.62 : 0.3;
        c.fillRect(at(v), R - (major ? 7 : 3), 1, major ? 7 : 3);
        if (!(i % (MJ * 2))) { c.globalAlpha = 0.78; c.fillText(String(i * G), at(v) + 3, base); }
      }
      c.globalAlpha = 0.5; c.fillRect(0, R - 1, len, 1);
      if (pen != null) { v = Math.round(at(pen)); c.globalAlpha = 1; c.fillStyle = acc; c.fillRect(v, 0, 1, R); c.fillRect(v - 2, R - 4, 5, 4); c.fillStyle = ink; }
      if (live) {                                           // the cursor: a hairline and an inked tag with its coordinate
        v = Math.round(at(cur));
        var s = axis + " " + Math.round(cur + o0), tw = c.measureText(s).width + 6, x = v + 4;
        if (x + tw > len - 2 || (flip && x + tw > len - R - 2)) x = v - 4 - tw;
        c.globalAlpha = 1; c.fillRect(v, 0, 1, R);
        c.fillRect(x, 2, tw, R - 5);
        c.fillStyle = bg; c.fillText(s, x + 3, base); c.fillStyle = ink;
      }
    }
    function rulers() {
      var hr = fixed ? null : host.getBoundingClientRect(), hx = fixed ? 0 : hr.left, hy = fixed ? 0 : hr.top;
      var ox = Math.round(hx + W.scrollX), oy = Math.round(hy + W.scrollY);
      var px = ptr.x - hx, py = ptr.y - hy, live = ptr.inside && !ptr.touch && px >= 0 && py >= 0 && px <= w && py <= hh;
      var a = inst.rect, pen = inst.pen;
      lc.setTransform(0, -dpr, dpr, 0, 0, hh * dpr);        // the Y ruler is the same strip, turned a quarter
      rule(lc, hh, oy, true, a ? a.t - oy : 0, a ? a.t + a.h - oy : 0, pen ? pen.y - hy : null, py, live && py > R, "Y");
      tc.setTransform(dpr, 0, 0, dpr, 0, 0);
      rule(tc, w, ox, false, a ? a.l - ox : 0, a ? a.l + a.w - ox : 0, pen ? pen.x - hx : null, px, live && px > R, "X");
      /* the corner where the rulers meet */
      tc.globalAlpha = 1; tc.fillStyle = bg; tc.fillRect(0, 0, R, R);
      tc.fillStyle = ink; tc.globalAlpha = 0.5; tc.fillRect(R - 1, 0, 1, R); tc.fillRect(0, R - 1, R, 1);
      tc.globalAlpha = 0.8; tc.fillRect(Math.round(R / 2) - 3, Math.round(R / 2), 7, 1); tc.fillRect(Math.round(R / 2), Math.round(R / 2) - 3, 1, 7);
      /* the crosshair: the same two numbers, drawn across everything */
      var show = live && !motion.reduced && px > R && py > R;
      cx.style.display = cy.style.display = show ? "" : "none";
      if (show) {
        var X = Math.round(px) + 0.5, Y = Math.round(py) + 0.5;
        cx.setAttribute("x1", X); cx.setAttribute("x2", X); cx.setAttribute("y1", R); cx.setAttribute("y2", hh);
        cy.setAttribute("y1", Y); cy.setAttribute("y2", Y); cy.setAttribute("x1", R); cy.setAttribute("x2", w);
      }
    }
    function instTick() {
      var sx = W.scrollX, sy = W.scrollY;
      if (!stale && seenPtr === ptr.n && seenInst === inst.n && sx === lsx && sy === lsy) return;
      stale = false; seenPtr = ptr.n; seenInst = inst.n; lsx = sx; lsy = sy;
      rulers();
    }

    /* drag on bare ground: a selection frame with its W × H, latched to the grid.
       Letting go collapses it into its centre, and the collapse is an impulse. */
    var mL = new Detent(0, S.wire, 0.5), mR = new Detent(0, S.wire, 0.5), mT = new Detent(0, S.wire, 0.5), mB = new Detent(0, S.wire, 0.5);
    var mA = new Spring(0, S.ui, 0.004), mDrag = false, mStart = null, mEnd = null, mW = 0, mH = 0;
    function snap(v) { return Math.round(v / G) * G; }
    function ground(n) {
      if (n === host) return true;
      if (!n || n.nodeType !== 1 || !host.contains(n)) return false;
      if (n.closest(".bp-card, .bp-inset, .bp-btn, .bp-tabs, .bp-slider, .bp-chart, a, button, input, textarea, select, label, summary, [contenteditable], [tabindex]")) return false;
      return n.children.length > 0;
    }
    function mTick(dt) {
      var m = false, sp = [mL, mR, mT, mB, mA], i;
      for (i = 0; i < sp.length; i++) if (sp[i].step(dt)) m = true;
      var hr = fixed ? null : host.getBoundingClientRect(), dx = (fixed ? 0 : hr.left) + W.scrollX, dy = (fixed ? 0 : hr.top) + W.scrollY;
      var x = mL.x - dx, y = mT.x - dy, wd = Math.max(0, mR.x - mL.x), ht = Math.max(0, mB.x - mT.x), a = clamp(mA.x, 0, 1);
      if (mEnd && wd < 2 && ht < 2) {
        bus.emit({ x: mEnd.x - W.scrollX, y: mEnd.y - W.scrollY, power: mEnd.p, kind: "ui" });
        mEnd = null; mA.jump(0); a = 0; m = false;
      }
      if (a < 0.01 && !mDrag && !mEnd) { sel.style.display = "none"; crawl(selRect, false); return false; }
      sel.style.display = ""; sel.style.opacity = f2(a);
      selRect.setAttribute("x", f1(x + 0.5)); selRect.setAttribute("y", f1(y + 0.5)); selRect.setAttribute("width", f1(wd)); selRect.setAttribute("height", f1(ht));
      grips.setAttribute("d", [[x, y], [x + wd, y], [x + wd, y + ht], [x, y + ht]].map(function (p) { return "M" + f1(p[0] - 2) + "," + f1(p[1] - 2) + "h5v5h-5z"; }).join(""));
      var big = wd > 44 && ht > 20 && !mEnd;
      selW.style.display = selH.style.display = big ? "" : "none";
      if (big) {
        selW.textContent = "W " + mW; selW.setAttribute("x", f1(x + wd / 2)); selW.setAttribute("y", f1(y - 7));
        selH.textContent = "H " + mH; selH.setAttribute("transform", "translate(" + f1(x + wd + 13) + "," + f1(y + ht / 2) + ") rotate(90)");
      }
      return m || mDrag || !!mEnd;
    }
    host.addEventListener("pointerdown", function (e) {
      if (e.button || !ground(e.target)) return;
      if (e.pointerType === "touch" || motion.reduced) { bus.emit({ x: e.clientX, y: e.clientY, power: 0.3, kind: "ui", quiet: true }); return; }
      var x = snap(e.clientX + W.scrollX), y = snap(e.clientY + W.scrollY);
      mStart = { x: x, y: y };
      mL.jump(x); mR.jump(x); mT.jump(y); mB.jump(y); mW = mH = 0;
      mDrag = true; mEnd = null; mA.t = 1;
      crawl(selRect, true, 2);
      try { host.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
      run(mTick);
    });
    host.addEventListener("pointermove", function (e) {
      if (!mDrag) return;
      var x = snap(e.clientX + W.scrollX), y = snap(e.clientY + W.scrollY);
      mL.t = Math.min(mStart.x, x); mR.t = Math.max(mStart.x, x); mT.t = Math.min(mStart.y, y); mB.t = Math.max(mStart.y, y);
      mW = mR.t - mL.t; mH = mB.t - mT.t;
      run(mTick);
    });
    function mUp(e) {
      if (!mDrag) return;
      mDrag = false;
      var wd = mR.t - mL.t, ht = mB.t - mT.t, mx = (mL.t + mR.t) / 2, my = (mT.t + mB.t) / 2;
      if (wd < G || ht < G) { mA.t = 0; bus.emit({ x: e.clientX, y: e.clientY, power: 0.3, kind: "ui", quiet: true }); }
      else { mEnd = { x: mx, y: my, p: clamp(0.3 + wd * ht / 400000, 0.3, 0.75) }; mL.t = mR.t = mx; mT.t = mB.t = my; }
      run(mTick);
    }
    host.addEventListener("pointerup", mUp);
    host.addEventListener("pointercancel", mUp);

    size();
    if (W.ResizeObserver && !fixed) new ResizeObserver(size).observe(host);
    W.addEventListener("resize", size);
    W.addEventListener("scroll", function () { if (sceneFns.length) run(sceneTick); }, { passive: true });
    if (D.fonts && D.fonts.ready) D.fonts.ready.then(function () { stale = true; if (sceneFns.length) run(sceneTick); });
    scene(instTick);
    return { top: top, left: left, overlay: ov };
  }

  /* ───────────── the generation core: a plotter pen ─────────────
     One pen for the screen. Each axis is a servo with its own speed limit, so a rapid move is a dogleg:
     a diagonal until one axis arrives, then straight. Pen up, it leaves a thin dashed track that fades;
     pen down, the reticle closes onto the point it is writing. */

  var core = (function () {
    var svg = null, head, ring, dot, tk, trailG, S = motion.springs;
    var x = new Spring(0, S.core, 0.2), y = new Spring(0, S.core, 0.2), a = new Spring(0, S.ui, 0.004), dn = new Spring(1, S.snap, 0.004);
    var target = null, off = { x: 0, y: 0 }, shown = false, lastX = 0, lastY = 0, waiters = [], trail = null, trails = [], beatT = -1, beatP = 0, latched = false, chase = 0;
    function ensure() {
      if (svg) return;
      svg = sv("svg", { "class": "bp-pen", "aria-hidden": "true" });
      trailG = sv("g"); head = sv("g", { "class": "bp-pen__head" });
      ring = sv("circle", { "class": "bp-pen__ring", r: 6 }); dot = sv("circle", { "class": "bp-pen__dot", r: 1.5 }); tk = sv("path", { "class": "bp-pen__ticks" });
      head.appendChild(ring); head.appendChild(tk); head.appendChild(dot);
      svg.appendChild(trailG); svg.appendChild(head);
      D.body.appendChild(svg);
    }
    /* a critically damped servo with a speed limit */
    function servo(s, dt) {
      if (motion.reduced) { s.x = s.t; s.v = 0; return false; }
      var n = Math.max(1, Math.ceil(dt / 0.004)), hh = dt / n, vm = motion.penSpeed;
      while (n--) {
        s.v += (-s.k * (s.x - s.t) - s.c * s.v) * hh;
        if (s.v > vm) s.v = vm; else if (s.v < -vm) s.v = -vm;
        s.x += s.v * hh;
      }
      if (Math.abs(s.v) < s.eps * 4 && Math.abs(s.x - s.t) < s.eps) { s.x = s.t; s.v = 0; return false; }
      return true;
    }
    function penTick(dt, t) {
      var i, e = en();
      if (target) {
        if (!target.isConnected) target = null;
        else { var r = target.getBoundingClientRect(); x.t = r.left + r.width / 2 + off.x; y.t = r.top + r.height / 2 + off.y; }
      }
      var m1 = servo(x, dt), m2 = servo(y, dt), m3 = a.step(dt);
      var ddx = x.t - x.x, ddy = y.t - y.x, dist = Math.sqrt(ddx * ddx + ddy * ddy), sp = Math.sqrt(x.v * x.v + y.v * y.v);
      if (target && target.__pen) {
        /* the target is the head of a stroke being drawn: once the pen has caught it, it is that head */
        if (!latched && (dist < 90 || t - chase > 240)) latched = true;
        if (latched) { x.x = x.t; y.x = y.t; x.v = y.v = 0; dist = 0; sp = 0; }
      }
      var up = shown && dist > 14 && sp > 80;               // travelling: the pen is up
      dn.t = up ? 0 : 1;
      var m4 = dn.step(dt);
      if (up) {
        if (!trail) { trail = { el: sv("polyline", { "class": "bp-pen__trail" }), pts: [f1(x.x) + "," + f1(y.x)], lx: x.x, ly: y.x, end: 0 }; trailG.appendChild(trail.el); trails.push(trail); }
        if (Math.abs(x.x - trail.lx) + Math.abs(y.x - trail.ly) > 3) { trail.pts.push(f1(x.x) + "," + f1(y.x)); trail.lx = x.x; trail.ly = y.x; trail.el.setAttribute("points", trail.pts.join(" ")); }
      } else if (trail) { trail.end = t; trail = null; }
      for (i = trails.length - 1; i >= 0; i--) {
        var tr = trails[i];
        if (!tr.end) { tr.el.style.opacity = f2(0.7 * Math.min(1, e + 0.3)); continue; }
        var age = (t - tr.end) / 620;
        if (age >= 1) { tr.el.remove(); trails.splice(i, 1); } else tr.el.style.opacity = f2(0.7 * (1 - age) * Math.min(1, e + 0.3));
      }
      var bt = 0;
      if (beatT >= 0) { var bp = (t - beatT) / 260; if (bp >= 1) beatT = -1; else bt = (1 - bp) * (1 - bp) * beatP; }
      var d = clamp(dn.x, 0, 1), rr = 6.5 - 3.2 * d + 2.5 * bt, t0 = rr + 2, t1 = t0 + 2 + 4 * (1 - d) + 5 * bt;
      svg.style.opacity = f2(clamp(a.x, 0, 1));
      head.setAttribute("transform", "translate(" + f1(x.x) + "," + f1(y.x) + ")");
      ring.setAttribute("r", f2(rr));
      tk.setAttribute("d", "M" + f1(t0) + ",0H" + f1(t1) + "M" + f1(-t0) + ",0H" + f1(-t1) + "M0," + f1(t0) + "V" + f1(t1) + "M0," + f1(-t0) + "V" + f1(-t1));
      var px = x.x - lastX, py = y.x - lastY;
      if (shown && px * px + py * py > 90 * 90) { lastX = x.x; lastY = y.x; bus.emit({ x: x.x, y: y.x, power: 0.1, kind: "stream", quiet: true }); }
      inst.pen = a.x > 0.05 ? { x: x.x, y: y.x } : null; inst.n++;
      var near = dist < 10;                                 // arrived: the pen is exact, it does not hover
      for (i = waiters.length - 1; i >= 0; i--) if (near || t > waiters[i].until) waiters.splice(i, 1)[0].done();
      return m1 || m2 || m3 || m4 || !!target || waiters.length > 0 || trails.length > 0 || beatT >= 0;
    }
    function arrive(ms) {
      return new Promise(function (done) {
        if (motion.reduced) { done(); return; }
        waiters.push({ done: done, until: now() + (ms || 1400) }); run(penTick);
      });
    }
    return {
      show: function (at) { ensure(); if (at) { x.jump(at.x); y.jump(at.y); lastX = at.x; lastY = at.y; } shown = true; a.t = 1; run(penTick); },
      hide: function () { if (!svg) return; shown = false; target = null; a.t = 0; run(penTick); },
      to: function (px, py) { ensure(); target = null; latched = false; x.t = px; y.t = py; run(penTick); return arrive(); },
      follow: function (node, ox, oy) { ensure(); if (node !== target) { latched = false; chase = now(); } target = node; off = { x: ox || 0, y: oy || 0 }; run(penTick); return arrive(); },
      beat: function (power) {
        if (!svg || !shown || motion.reduced) return;
        bus.emit({ x: x.x, y: y.x, power: power || 0.2, kind: "stream", quiet: true });
        beatT = now(); beatP = clamp((power || 0.2) * 2.5, 0.3, 1) * en(); run(penTick);
      },
      get shown() { return shown; },
      get x() { return x.x; },
      get y() { return y.x; }
    };
  })();

  /* ───────────── Surface: a sheet on the grid ─────────────
     A card is a contour latched to the grid, four registration marks and, when it is measured, two dimension lines.
     It never sways. The card an impulse was born in has its contour re-inked from that point; the other cards
     answer with a run of dashes along the contour, the moment the front reaches them. */

  var cards = [];
  bus.on(function (ev) {
    if (ev.quiet) return;
    var e = en();
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i], r = c.el.getBoundingClientRect();
      if (!r.width) continue;
      if (ev.x >= r.left && ev.x <= r.right && ev.y >= r.top && ev.y <= r.bottom) { if (ev.pulse) c.pulse(ev); continue; }
      var pw = ev.power - 0.18;
      if (pw <= 0 || e <= 0) continue;
      var dx = clamp(ev.x, r.left, r.right) - ev.x, dy = clamp(ev.y, r.top, r.bottom) - ev.y, d = Math.sqrt(dx * dx + dy * dy);
      var s = pw / (1 + d / 320) * e;
      if (s < 0.02) continue;
      c.answer(ev.x, ev.y, s, ev.t + d / motion.waveSpeed * 1000, ev.kind !== "ui");
    }
  });
  var refit = [], refitOn = false;
  function refitAll() { for (var i = 0; i < refit.length; i++) refit[i](); }

  function cardInk(el, o) {
    var S = motion.springs, G = motion.grid, GAP = 8;
    var svg = sv("svg", { "class": "bp-card__ink", "aria-hidden": "true" });
    var outline = sv("path", { "class": "bp-card__outline" }), runEl = sv("path", { "class": "bp-card__run" }), wet = sv("path", { "class": "bp-card__wet" });
    var antsEl = sv("rect", { "class": "bp-card__ants" }), headEl = sv("circle", { "class": "bp-card__head", r: 0.5 });
    var dimG = sv("g", { "class": "bp-card__dim" }), dimW = sv("path"), dimH = sv("path");
    var txtW = sv("text", { "text-anchor": "middle" }), txtH = sv("text", { "text-anchor": "middle" });
    var marks = [], i;
    [outline, runEl, wet, antsEl, dimG, headEl].forEach(function (n) { svg.appendChild(n); });
    headEl.__pen = true;
    [dimW, dimH, txtW, txtH].forEach(function (n) { dimG.appendChild(n); });
    for (i = 0; i < 4; i++) {
      var mk = { el: sv("path", { "class": "bp-card__mark", d: "M-5,0H5M0,-5V5" }), rot: new Detent(0, S.wire, 0.5), a: new Spring(0.55, S.ui, 0.004), due: 0 };
      svg.appendChild(mk.el); marks.push(mk);
    }
    el.insertBefore(svg, el.firstChild);
    el.setAttribute("data-bp-live", "");
    dash(wet, [], 0); dash(runEl, [], 0);

    var w = 0, hgt = 0, P = 0, ox = 0, oy = 0, docL = 0, docT = 0, base = [], fitExtra = 0, fitQueued = false;
    var over = false, touchOff = 0, streaming = false, born = null, pulse = null, ans = null, queue = [], dimUntil = 0, near = -1;
    var dim = new Spring(0, S.wire, 0.004), antA = new Spring(0, S.ui, 0.004);

    /* where on the contour (px clockwise from the top-left corner) is the point nearest to a viewport point */
    function perim(px, py) {
      var r = el.getBoundingClientRect(), x = clamp(px - r.left - ox, 0, w), y = clamp(py - r.top - oy, 0, hgt);
      var dT = y, dB = hgt - y, dL = x, dR = w - x, m = Math.min(dT, dB, dL, dR);
      return m === dT ? x : m === dR ? w + y : m === dB ? w + hgt + (w - x) : 2 * w + hgt + (hgt - y);
    }
    function place() {
      var r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var L = r.left + W.scrollX, T = r.top + W.scrollY, l = L, t = T, rt = L + r.width - 1, b = T + r.height - 1;
      if (o.snap) { l = Math.round(L / G) * G; t = Math.round(T / G) * G; rt = Math.max(l + G, Math.round((L + r.width) / G) * G); b = Math.max(t + G, Math.round((T + r.height) / G) * G); }
      var nx = l - L, ny = t - T, nw = rt - l, nh = b - t;
      docL = l; docT = t;
      if (Math.abs(nx - ox) < 0.02 && Math.abs(ny - oy) < 0.02 && nw === w && nh === hgt) return;
      ox = nx; oy = ny; w = nw; hgt = nh; P = 2 * (w + hgt);
      el.style.setProperty("--bp-ix", f2(ox) + "px"); el.style.setProperty("--bp-iy", f2(oy) + "px");
      el.style.setProperty("--bp-iw", (w + 1) + "px"); el.style.setProperty("--bp-ih", (hgt + 1) + "px");
      svg.style.left = f2(ox) + "px"; svg.style.top = f2(oy) + "px";
      svg.setAttribute("width", w + 1); svg.setAttribute("height", hgt + 1);
      var d = "M.5,.5H" + (w + 0.5) + "V" + (hgt + 0.5) + "H.5Z";
      outline.setAttribute("d", d); wet.setAttribute("d", d); runEl.setAttribute("d", d);
      antsEl.setAttribute("x", 4.5); antsEl.setAttribute("y", 4.5); antsEl.setAttribute("width", w - 8); antsEl.setAttribute("height", hgt - 8);
      base = [GAP, w - GAP, w + GAP, w + hgt - GAP, w + hgt + GAP, 2 * w + hgt - GAP, 2 * w + hgt + GAP, P - GAP];
      txtW.textContent = String(w); txtH.textContent = String(hgt);
      if (over) { inst.rect = { l: docL, t: docT, w: w, h: hgt }; instTouch(); }
      paint(now());
      run(sheetTick);
    }
    function measure() {
      var r = el.getBoundingClientRect();
      if (!r.width) return;
      if (o.snap && o.fit) {
        /* the sheet rounds its own height up to the grid, so stacked sheets keep even gaps */
        var natural = r.height - fitExtra, want = Math.ceil((natural - 0.02) / G) * G - natural;
        if (want < 0.02 || want > G - 0.02) want = 0;
        if (Math.abs(want - fitExtra) > 0.05 && !fitQueued) {
          fitQueued = true;
          W.requestAnimationFrame(function () { fitQueued = false; fitExtra = want; el.style.setProperty("--bp-fit", f2(want) + "px"); place(); });
        }
      }
      place();
    }

    function paint(t) {
      var e = en(), i, iv;
      /* the contour: what the pen has drawn so far */
      if (born) {
        var hs = mod(born.s0 + Math.min(born.head, P), P);     // where the pen is on the contour
        headEl.setAttribute("cx", f1(hs < w ? hs : hs < w + hgt ? w : hs < 2 * w + hgt ? 2 * w + hgt - hs : 0));
        headEl.setAttribute("cy", f1(hs < w ? 0 : hs < w + hgt ? hs - w : hs < 2 * w + hgt ? hgt : P - hs));
        dash(outline, sorted(around(base, born.s0, born.s0 + born.head, P)), P);
        dash(wet, sorted(around(base, born.s0 + born.tail, born.s0 + born.head, P)), P);
        wet.setAttribute("class", "bp-card__wet is-accent");
      } else {
        dash(outline, base, P);
        if (pulse) {
          var q = trap((t - pulse.t0) / pulse.ms) * P / 2, qt = trap((t - pulse.t0 - motion.wetMs * (0.6 + 0.6 * e)) / pulse.ms) * P / 2;
          iv = around(base, pulse.s0 + qt, pulse.s0 + q, P).concat(around(base, pulse.s0 - q, pulse.s0 - qt, P));
          dash(wet, sorted(iv), P);
          wet.setAttribute("class", "bp-card__wet" + (pulse.acc ? " is-accent" : ""));
        } else dash(wet, [], P);
      }
      /* the answer to someone else's impulse: dashes run both ways round from the side the front arrived at */
      if (ans) {
        var u = (t - ans.t0) / ans.ms, lead = u * P / 2, len = Math.min(P / 2, 36 + 220 * ans.s), tail = Math.max(0, lead - len);
        lead = Math.min(lead, P / 2);
        iv = around(base, ans.s0 + tail, ans.s0 + lead, P).concat(around(base, ans.s0 - lead, ans.s0 - tail, P));
        dash(runEl, chop(sorted(iv), 5, 4), P);
        runEl.style.opacity = f2(clamp(ans.s * 4, 0.25, 1) * Math.pow(Math.max(0, 1 - u * 0.8), 0.7));
        runEl.setAttribute("class", "bp-card__run" + (ans.acc ? " is-accent" : ""));
      } else dash(runEl, [], P);
      /* registration marks */
      var cx = [0.5, w + 0.5, w + 0.5, 0.5], cy = [0.5, 0.5, hgt + 0.5, hgt + 0.5];
      for (i = 0; i < 4; i++) {
        marks[i].el.setAttribute("transform", "translate(" + cx[i] + "," + cy[i] + ") rotate(" + f1(marks[i].rot.x) + ")");
        marks[i].el.style.opacity = f2(clamp(marks[i].a.x, 0, 1));
      }
      /* the frame of the active card */
      var aa = clamp(antA.x, 0, 1);
      antsEl.style.opacity = f2(aa * (streaming ? 0.95 : 0.5));
      antsEl.style.visibility = aa < 0.01 ? "hidden" : "visible";
      /* dimension lines: out from the middle, a slash at each end, the number in the gap */
      var p = clamp(dim.x, 0, 1);
      dimG.style.visibility = p < 0.01 ? "hidden" : "";
      if (p >= 0.01) {
        var mx = w / 2, my = hgt / 2, hw = p * w / 2, hh2 = p * hgt / 2, gw = Math.min(hw, 16), gh = Math.min(hh2, 14), Y = -7.5, X = w + 8.5, s = "", z = "";
        s += "M" + f1(mx - hw) + "," + Y + "H" + f1(mx - gw) + "M" + f1(mx + gw) + "," + Y + "H" + f1(mx + hw);
        z += "M" + X + "," + f1(my - hh2) + "V" + f1(my - gh) + "M" + X + "," + f1(my + gh) + "V" + f1(my + hh2);
        if (p > 0.97) {
          s += "M-2.5," + (Y + 3) + "l6,-6M" + (w - 2.5) + "," + (Y + 3) + "l6,-6M.5,-3V-12M" + (w + 0.5) + ",-3V-12";
          z += "M" + (X - 3) + ",3.5l6,-6M" + (X - 3) + "," + (hgt + 3.5) + "l6,-6M" + (w + 4) + ",.5H" + (w + 13) + "M" + (w + 4) + "," + (hgt + 0.5) + "H" + (w + 13);
        }
        dimW.setAttribute("d", s); dimH.setAttribute("d", z);
        txtW.setAttribute("x", f1(mx)); txtW.setAttribute("y", Y + 3);
        txtH.setAttribute("transform", "translate(" + (X - 3) + "," + f1(my) + ") rotate(90)");
        txtW.style.opacity = txtH.style.opacity = f2(clamp((p - 0.5) * 2.5, 0, 1));
        txtW.style.display = w < 64 ? "none" : ""; txtH.style.display = hgt < 56 ? "none" : "";
      }
    }

    function sheetTick(dt, t) {
      var busy = false, e = en(), i;
      for (i = queue.length - 1; i >= 0; i--) if (t >= queue[i].t0) { ans = queue[i]; queue.splice(i, 1); }
      if (queue.length) busy = true;
      if (over && touchOff && t > touchOff) { touchOff = 0; leave(); }
      if (touchOff) busy = true;

      if (born) {
        var p = (t - born.t0) / born.ms;
        born.head = P * trap(p); born.tail = P * trap((t - born.t0 - motion.wetMs) / born.ms);
        el.style.setProperty("--bp-fill", f2(clamp(p, 0, 1)));
        if (p >= 1 && born.stage === 0) {
          born.stage = 1; born.t1 = t;
          var corners = [0, w, w + hgt, 2 * w + hgt], order = [0, 1, 2, 3].sort(function (m, n) { return mod(corners[m] - born.s0, P) - mod(corners[n] - born.s0, P); });
          for (i = 0; i < 4; i++) marks[order[i]].due = t + i * 40;
        }
        if (born.stage === 1 && t - born.t1 > 170) {
          born.stage = 2; dimUntil = t + 1100;
          el.classList.remove("is-unborn"); el.classList.add("is-born");
          W.setTimeout(function () { el.classList.remove("is-born"); }, 1300);
          born.done();
        }
        if (born.stage === 2 && born.tail >= P) { born = null; el.style.removeProperty("--bp-fill"); }
        busy = true;
      }
      for (i = 0; i < 4; i++) {
        var m = marks[i];
        if (m.due) { busy = true; if (t >= m.due) { m.due = 0; m.a.x = 1; m.rot.x = 45; m.hidden = false; } }   // stamped: a cross, turned into place
        m.a.t = m.hidden ? 0 : over && o.glint ? 1 : 0.55;
        m.rot.t = over && o.glint && !m.hidden ? (i === near ? 45 : 15) * Math.min(1, e) : 0;
        if (m.a.step(dt)) busy = true;
        if (m.rot.step(dt)) busy = true;
        if (clicked(m.rot)) m.a.x = Math.min(1.6, m.a.x + 0.5 * e);          // the click: a flash of wet ink
      }
      if (pulse) { if (t - pulse.t0 > pulse.ms + motion.wetMs * 1.3) pulse = null; busy = true; }
      if (ans) { if (t - ans.t0 > ans.ms * 1.25) ans = null; busy = true; }
      dim.t = !born && ((over && o.glint) || streaming || t < dimUntil) ? 1 : born && born.stage === 2 ? 1 : 0;
      if (t < dimUntil) busy = true;
      antA.t = (over || streaming) && !(born && born.stage < 2) ? 1 : 0;
      if (dim.step(dt)) busy = true;
      if (antA.step(dt)) busy = true;
      crawl(antsEl, antA.x > 0.01, streaming ? 2.4 : 1);
      paint(t);
      return busy;
    }

    function enter(e) {
      over = true;
      var r = el.getBoundingClientRect(), x = e.clientX - r.left - ox, y = e.clientY - r.top - oy;
      near = (y > hgt / 2 ? (x > w / 2 ? 2 : 3) : (x > w / 2 ? 1 : 0));
      inst.rect = { l: docL, t: docT, w: w, h: hgt }; instTouch();
      run(sheetTick);
    }
    function leave() {
      over = false; near = -1;
      if (inst.rect && inst.rect.l === docL && inst.rect.t === docT) { inst.rect = null; instTouch(); }
      run(sheetTick);
    }

    var c = {
      el: el,
      answer: function (px, py, s, at, acc) { queue.push({ s0: perim(px, py), s: s, t0: at || now(), ms: 420 + 160 * Math.min(1, s * 3), acc: !!acc }); if (queue.length > 4) queue.shift(); run(sheetTick); },
      /* kept for screens written for another skin: a push becomes a run of dashes from the side it came from */
      kick: function (vx, vy, at) {
        var r = el.getBoundingClientRect(), l = Math.sqrt(vx * vx + vy * vy) || 1;
        c.answer(r.left + r.width / 2 - vx / l * 4000, r.top + r.height / 2 - vy / l * 4000, clamp(l / 260, 0.05, 1), at, false);
      },
      pulse: function (ev) {
        if (motion.reduced || born) return;
        var r = el.getBoundingClientRect();
        pulse = { t0: now(), ms: clamp(P / 2 / motion.inkSpeed * 1000 * 1.6, 360, 700), s0: ev && ev.x != null ? perim(ev.x, ev.y) : perim(r.left, r.top), acc: !ev || ev.kind !== "ui" };
        run(sheetTick);
      },
      streaming: function (on) {
        if (motion.reduced) return;
        streaming = !!on;
        el.classList.toggle("is-streaming", streaming);
        if (!on) dimUntil = now() + 260;
        run(sheetTick);
      },
      hide: function () {
        born = null; pulse = null; ans = null; queue = [];
        el.style.opacity = "0"; el.classList.remove("is-born", "is-unborn"); el.style.removeProperty("--bp-fill");
      },
      /* the pen draws the sheet in order: contour, registration marks, dimension lines, then what is inside */
      birth: function (origin) {
        el.classList.remove("is-born");
        el.style.opacity = "";
        if (motion.reduced) { el.classList.remove("is-unborn"); return Promise.resolve(); }
        place();
        for (var k = 0; k < 4; k++) { marks[k].hidden = true; marks[k].a.jump(0); marks[k].rot.jump(0); marks[k].due = 0; }
        dim.jump(0); pulse = null;
        el.classList.add("is-unborn"); el.style.setProperty("--bp-fill", "0");
        return new Promise(function (done) {
          born = { t0: now(), ms: clamp(P / motion.inkSpeed * 1000, 360, 900), s0: origin ? perim(origin.x, origin.y) : 0, head: 0, tail: 0, stage: 0, t1: 0, done: done };
          paint(born.t0); run(sheetTick);
          if (core.shown) core.follow(headEl);
        });
      },
      patch: function () { emitFrom(el, { power: 0.5, kind: "data", pulse: true }); }
    };
    el.addEventListener("pointerenter", function (e) { if (e.pointerType !== "touch") enter(e); });
    el.addEventListener("pointermove", function (e) {
      if (!over || e.pointerType === "touch") return;
      var r = el.getBoundingClientRect(), x = e.clientX - r.left - ox, y = e.clientY - r.top - oy, n = (y > hgt / 2 ? (x > w / 2 ? 2 : 3) : (x > w / 2 ? 1 : 0));
      if (n !== near) { near = n; run(sheetTick); }
    });
    el.addEventListener("pointerleave", function (e) { if (e.pointerType !== "touch") leave(); });
    el.addEventListener("pointerdown", function (e) { if (e.pointerType === "touch") { touchOff = 0; enter(e); } });
    function lift(e) { if (e.pointerType === "touch" && over) { touchOff = now() + 900; run(sheetTick); } }
    el.addEventListener("pointerup", lift);
    el.addEventListener("pointercancel", lift);

    if (W.ResizeObserver) new ResizeObserver(measure).observe(el);
    refit.push(place);
    if (!refitOn) {
      refitOn = true;
      W.addEventListener("resize", refitAll);
      if (W.ResizeObserver) new ResizeObserver(refitAll).observe(D.documentElement);
      if (D.fonts && D.fonts.ready) D.fonts.ready.then(refitAll);
    }
    measure();
    cards.push(c);
    return c;
  }

  function Surface(el, o) {
    o = assign({ level: "card", glint: true, physics: true, field: true, rulers: true, snap: true, fit: true }, o);
    if (o.level === "backdrop") {
      el.classList.add("bp-backdrop");
      var fixed = o.field === "viewport";
      return { el: el, field: o.field ? Field(el, { fixed: fixed }) : null, instruments: o.field && o.rulers ? Instruments(el, { fixed: fixed }) : null };
    }
    if (o.level === "inset") { el.classList.add("bp-inset"); return { el: el }; }
    el.classList.add("bp-card");
    return o.physics ? cardInk(el, o) : { el: el };
  }

  /* ───────────── Text: lettering ─────────────
     Tokens are lettered left to right, wet at first: heavier and brighter, then dry. A title is ruled off
     with a line the pen draws. Under the cursor a pencil guideline shoots out along the line being read. */

  function Text(el, o) {
    o = assign({ style: "", tone: "ink", reveal: false, live: false, rule: null, guide: true }, o);
    el.classList.add("bp-text");
    if (o.style) el.classList.add("text-" + o.style);
    if (o.tone && o.tone !== "ink") el.classList.add("bp-text--" + o.tone);
    if (o.text != null) el.textContent = o.text;
    var cl = el.classList, role = o.style || (cl.contains("text-title") ? "title" : cl.contains("text-display") ? "display" : cl.contains("text-body") ? "body" : "label");
    var ruled = o.rule == null ? role === "title" : !!o.rule, guided = o.guide && role !== "label";
    var original = null, timer = 0, st = 0, liveEl = null, S = motion.springs;
    var ruleW = 0, ruleT0 = -1, ruleMs = 0, ruleFrom = 0;
    var g0 = new Detent(0, S.wire, 0.6), g1 = new Detent(0, S.wire, 0.6), gOn = false, gLine = -1, gX = 0, lh = 0, fs = 0;
    el.setAttribute("data-bp-live", "");
    if (ruled) el.setAttribute("data-bp-rule", "");

    /* how far the lettering of the last line runs: text nodes only, a block inside does not count */
    function inkWidth() {
      var r = el.getBoundingClientRect(), right = r.left, rg = D.createRange(), w = D.createTreeWalker(el, 4, null), n, i;
      while ((n = w.nextNode())) {
        rg.selectNodeContents(n);
        var rs = rg.getClientRects();
        for (i = 0; i < rs.length; i++) if (rs[i].width > 0 && rs[i].bottom > r.bottom - (lh || 24) - 8) right = Math.max(right, rs[i].right);
      }
      return Math.max(0, Math.min(r.width, right - r.left + 2));
    }
    function metrics() { var cs = W.getComputedStyle(el); fs = parseFloat(cs.fontSize) || 13; lh = parseFloat(cs.lineHeight) || fs * 1.6; }
    function textTick(dt, t) {
      var busy = false;
      if (ruleT0 >= 0) {
        var p = (t - ruleT0) / ruleMs;
        el.style.setProperty("--bp-rule", f1(ruleFrom + (ruleW - ruleFrom) * trap(p)) + "px");
        if (p >= 1) { ruleT0 = -1; el.classList.remove("is-wet"); } else busy = true;
      }
      if (guided) {
        var a = g0.step(dt), b = g1.step(dt);
        if (a || b) busy = true;
        var wd = Math.max(0, g1.x - g0.x);
        if (!gOn && wd < 1) { el.style.removeProperty("--bp-gw"); el.style.removeProperty("--bp-g0"); el.style.removeProperty("--bp-gy"); }
        else { el.style.setProperty("--bp-g0", f1(g0.x) + "px"); el.style.setProperty("--bp-gw", f1(wd) + "px"); }
      }
      return busy;
    }
    /* rule the title off: the pen draws the line from where it stood to the end of the lettering */
    function rule(animate, from) {
      if (!ruled) return;
      metrics();
      ruleW = inkWidth();
      if (!animate || motion.reduced) { ruleT0 = -1; el.classList.remove("is-wet"); el.style.setProperty("--bp-rule", f1(ruleW) + "px"); return; }
      ruleFrom = from || 0; ruleT0 = now(); ruleMs = clamp(Math.abs(ruleW - ruleFrom) / motion.inkSpeed * 2600, 180, 460);
      el.classList.add("is-wet");
      run(textTick);
    }

    function restore() {
      W.clearTimeout(timer); W.clearTimeout(st);
      el.removeAttribute("aria-busy");
      if (original !== null) { el.textContent = original; original = null; if (liveEl) el.insertBefore(liveEl, el.firstChild); }
    }
    /* a finished text comes in line by line, each one lettered left to right */
    function reveal() {
      restore();
      if (motion.reduced || el.children.length > (liveEl ? 1 : 0)) { rule(false); return; }
      if (liveEl) liveEl.remove();
      var text = el.textContent, parts = text.split(/(\s+)/), words = [];
      original = text;
      el.textContent = "";
      parts.forEach(function (p) {
        if (!p) return;
        if (/^\s+$/.test(p)) { el.appendChild(D.createTextNode(" ")); return; }
        var w = h("span", "", p); w.style.display = "inline-block"; el.appendChild(w); words.push(w);
      });
      var lines = [], top = null;
      words.forEach(function (w) {
        var t = w.offsetTop;
        if (top === null || Math.abs(t - top) > 2) { lines.push([]); top = t; }
        lines[lines.length - 1].push(w.textContent);
      });
      el.textContent = "";
      lines.forEach(function (ws, i) { var l = h("span", "bp-line", ws.join(" ")); l.style.setProperty("--i", i); el.appendChild(l); });
      if (ruled) { el.style.setProperty("--bp-rule", "0px"); W.setTimeout(function () { rule(true); }, 260 + lines.length * 110); }
      timer = W.setTimeout(restore, 1100 + lines.length * 110);
    }
    /* the text arrives token by token, the way a model writes it; the pen rides the last token */
    function stream(text, opt) {
      opt = assign({ rate: 15, core: true }, opt);
      restore();
      return new Promise(function (done) {
        if (motion.reduced) { el.textContent = text; if (liveEl) el.insertBefore(liveEl, el.firstChild); rule(false); done(); return; }
        var parts = text.split(/(\s+)/).filter(Boolean), i = 0, n = 0, tail = h("span", "bp-tail");
        original = text;
        el.textContent = ""; el.appendChild(tail); el.setAttribute("aria-busy", "true");
        if (ruled) el.style.setProperty("--bp-rule", "0px");
        if (opt.core) core.follow(tail, 6, 0);
        (function next() {
          if (i >= parts.length) { st = W.setTimeout(function () { restore(); rule(false); }, 800); if (ruled) rule(true, ruleW); done(); return; }
          var p = parts[i++], space = /^\s+$/.test(p);
          if (space) el.insertBefore(D.createTextNode(" "), tail);
          else {
            el.insertBefore(h("span", "bp-token", p), tail);
            if (opt.core && n++ % 5 === 0) core.beat(0.1);
            if (ruled) { ruleW = Math.max(0, tail.getBoundingClientRect().left - el.getBoundingClientRect().left); el.style.setProperty("--bp-rule", f1(ruleW) + "px"); }
          }
          st = W.setTimeout(next, space ? 0 : 1000 / opt.rate * (0.55 + Math.random() * 0.9));
        })();
      });
    }
    function setLive(on) {
      if (on && !liveEl) {
        liveEl = h("span", "bp-live"); liveEl.setAttribute("aria-hidden", "true");
        liveEl.appendChild(h("i")); liveEl.appendChild(h("i"));
        el.insertBefore(liveEl, el.firstChild);
      } else if (!on && liveEl) { liveEl.remove(); liveEl = null; }
    }

    if (guided) {
      var aim = function (e) {
        if (e.pointerType === "touch" || motion.reduced || en() <= 0) return;
        if (!lh) metrics();
        var r = el.getBoundingClientRect(), n = Math.max(1, Math.round((r.height - (ruled ? 6 : 0)) / lh));
        var line = clamp(Math.floor((e.clientY - r.top) / lh), 0, n - 1), x = clamp(e.clientX - r.left, 0, r.width);
        gX = x;
        if (line !== gLine || !gOn) {
          /* the guideline latches to the line under the cursor and shoots out both ways from it */
          gLine = line; gOn = true; g0.jump(x); g1.jump(x);
          el.style.setProperty("--bp-gy", f1(line * lh + (lh - 1.32 * fs) / 2 + 1.02 * fs + 2) + "px");
        }
        g0.t = 0; g1.t = r.width;
        run(textTick);
      };
      el.addEventListener("pointerenter", aim);
      el.addEventListener("pointermove", aim);
      el.addEventListener("pointerleave", function () { if (!gOn) return; gOn = false; gLine = -1; g0.t = gX; g1.t = gX; run(textTick); });
    }
    if (W.ResizeObserver) new ResizeObserver(function () { lh = 0; if (ruleT0 < 0 && original === null) rule(false); }).observe(el);
    if (D.fonts && D.fonts.ready) D.fonts.ready.then(function () { lh = 0; if (ruleT0 < 0 && original === null) rule(false); });

    if (o.live) setLive(true);
    rule(false);
    if (o.reveal) reveal();
    return {
      el: el, reveal: reveal, stream: stream, setLive: setLive,
      set: function (t) { restore(); el.textContent = t; if (liveEl) el.insertBefore(liveEl, el.firstChild); rule(true); }
    };
  }

  /* ───────────── Number: a dimension ─────────────
     The main figure is lettered in single-line glyphs: each digit is one pen path on a 6 × 10 grid with
     chamfered corners. A digit that changes is pencilled in at once, so the value always reads, and then
     inked by the pen; what it replaced stays for a moment as a dashed ghost. Under the figure runs its
     dimension line with a slash at each end. Small figures are set in the type face and re-inked in place. */

  var GLYPH = {
    "0": "2,0 4,0 6,2 6,8 4,10 2,10 0,8 0,2 2,0",
    "1": "0.8,2.4 3.2,0 3.2,10|0.8,10 5.6,10",
    "2": "0,2 2,0 4,0 6,2 6,4 0,10 6,10",
    "3": "0,1.6 1.6,0 4,0 6,2 6,3.2 4.2,5 2.2,5 4.2,5 6,6.8 6,8 4,10 1.6,10 0,8.4",
    "4": "4.4,10 4.4,0 0,6.6 6,6.6",
    "5": "5.6,0 0.6,0 0.2,4.4 1.6,3.8 4,3.8 6,5.8 6,8 4,10 1.6,10 0,8.4",
    "6": "5.4,1.2 4.2,0 2,0 0,2 0,8 2,10 4,10 6,8 6,6 4,4 2,4 0,6",
    "7": "0,0 6,0 2.4,10",
    "8": "4,4.8 5.6,3.2 5.6,1.6 4,0 2,0 0.4,1.6 0.4,3.2 2,4.8 4,4.8 6,6.8 6,8 4,10 2,10 0,8 0,6.8 2,4.8",
    "9": "0.6,8.8 1.8,10 4,10 6,8 6,2 4,0 2,0 0,2 0,4 2,6 4,6 6,4",
    "-": "0.6,5 5.4,5",
    "+": "0.6,5 5.4,5|3,2.6 3,7.4",
    ".": "3,9.2 3,10",
    ",": "3,9.2 3,10 2.2,11.6",
    ":": "3,3 3,3.8|3,8.2 3,9",
    "/": "5.2,0 0.8,10",
    "$": "5.8,2.4 4.4,1 1.6,1 0.2,2.4 0.2,3.6 1.6,5 4.4,5 5.8,6.4 5.8,7.6 4.4,9 1.6,9 0.2,7.6|3,-0.7 3,10.7",
    "%": "5.6,0.4 0.4,9.6|1.3,0 2.6,1.3 1.3,2.6 0,1.3 1.3,0|4.7,7.4 6,8.7 4.7,10 3.4,8.7 4.7,7.4",
    "\u20ac": "6,1.6 4.4,0 2.8,0 1.2,1.6 1.2,8.4 2.8,10 4.4,10 6,8.4|0,3.9 4.2,3.9|0,6.1 4.2,6.1",
    "\u20bd": "1.4,10 1.4,0 4,0 6,1.6 6,3.6 4,5.2 0,5.2|0,7.4 4.4,7.4",
    "\u00d7": "0.8,2.6 5.2,7.4|5.2,2.6 0.8,7.4",
    "k": "0.6,0 0.6,10|5.2,3.4 0.6,7.4|2.5,5.8 5.6,10",
    "M": "0,10 0,0 3,5.6 6,0 6,10",
    "B": "0,5 4.2,5 5.8,3.6 5.8,1.6 4.2,0 0,0 0,10 4.2,10 6,8.4 6,6.6 4.2,5"
  };
  var G_NARROW = { ".": 1, ",": 1, ":": 1 }, G_SPACE = { " ": 1, "\u00a0": 1, "\u202f": 1, "\u2009": 1 };
  var G_GAP = 2.6, gcache = {};
  /* a glyph as one pen path: its strokes joined by pen-up moves. `down` lists where the pen is on the paper. */
  function glyph(ch, u, top) {
    var key = ch + "@" + u + "@" + top, g = gcache[key];
    if (g) return g;
    if (G_SPACE[ch]) return (gcache[key] = { d: "", len: 0, down: [], adv: 3 * u, text: false });
    var src = GLYPH[ch === "\u2212" ? "-" : ch];
    if (!src) return (gcache[key] = { d: "", len: 0, down: [], adv: (6 + G_GAP) * u, text: true });
    var narrow = !!G_NARROW[ch], dx = narrow ? -2 : 0, d = "", len = 0, down = [], px = 0, py = 0, first = true, path = [];
    src.split("|").forEach(function (stroke) {
      stroke.split(" ").forEach(function (pt, i) {
        var c = pt.split(","), x = (+c[0] + dx) * u, y = +c[1] * u + top;
        if (first) { d += "M" + f2(x) + "," + f2(y); first = false; }
        else {
          var seg = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py));
          d += "L" + f2(x) + "," + f2(y);
          if (i > 0) { if (down.length && down[down.length - 1] === len) down[down.length - 1] = len + seg; else down.push(len, len + seg); }
          len += seg;
        }
        px = x; py = y; path.push([x, y, len]);
      });
    });
    return (gcache[key] = { d: d, len: len, down: down, adv: ((narrow ? 2 : 6) + G_GAP) * u, text: false, path: path });
  }

  /* the point of a glyph path `at` px along it */
  function glyphAt(g, at) {
    var p = g.path, i;
    for (i = 1; i < p.length; i++) if (p[i][2] >= at) { var seg = p[i][2] - p[i - 1][2] || 1, k = (at - p[i - 1][2]) / seg; return [p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k]; }
    return p.length ? [p[p.length - 1][0], p[p.length - 1][1]] : [0, 0];
  }

  var TRI = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1.6 11 10.4H1z"/></svg>';

  function NumberView(el, o) {
    o = assign({ value: 0, decimals: 0, prefix: "", suffix: "", unit: "", group: ",", point: ".", style: "", intro: false, delta: null, deltaDecimals: 1, deltaSuffix: "%", emit: true, flash: true, plot: null, dimension: null }, o);
    el.classList.add("bp-num");
    if (o.style) el.classList.add("number-" + o.style);
    el.textContent = "";
    el.setAttribute("role", "img");
    var plot = o.plot == null ? (o.style === "hero" || o.style === "lg") : !!o.plot;
    var dimOn = plot && (o.dimension == null ? o.style === "hero" : !!o.dimension);
    var valEl = h("span", "bp-num__value"), unitEl = h("span", "bp-num__unit", o.unit), body;
    var svg = null, dimEl = null, headEl = null;
    if (plot) {
      el.classList.add("is-plot");
      svg = sv("svg", { "class": "bp-num__svg", "aria-hidden": "true" });
      headEl = sv("circle", { "class": "bp-num__head", r: 0.5 }); headEl.__pen = true; svg.appendChild(headEl);
      if (dimOn) { dimEl = sv("path", { "class": "bp-num__dim" }); svg.appendChild(dimEl); }
      valEl.appendChild(svg);
    } else { body = h("span", "bp-num__chars"); valEl.appendChild(body); }
    valEl.appendChild(unitEl);
    el.appendChild(valEl);

    var cols = {}, order = [], value = 0, chip = null, delta = null, lastEmit = 0, flip = false;
    var u = 0, top = 0, fsz = 0, total = 0, wetOff = 0;
    var dw = new Detent(0, motion.springs.wire, 0.5);

    /* the figure as cells, keyed by place so a digit keeps its column when the number grows */
    function cells(v) {
      var fx = Math.abs(v).toFixed(o.decimals).split("."), ints = fx[0], fr = fx[1] || "", out = [], i;
      if (v < 0) out.push({ k: "sign", ch: "\u2212", n: 99 });
      for (i = 0; i < o.prefix.length; i++) out.push({ k: "pre" + i, ch: o.prefix.charAt(i), n: 99 });
      for (i = 0; i < ints.length; i++) {
        var place = ints.length - 1 - i;
        out.push({ k: "i" + place, ch: ints.charAt(i), n: fr.length + place });
        if (place > 0 && place % 3 === 0 && o.group) out.push({ k: "g" + place, ch: o.group, n: 99 });
      }
      if (fr) {
        out.push({ k: "pt", ch: o.point, n: 99, frac: true });
        for (i = 0; i < fr.length; i++) out.push({ k: "f" + i, ch: fr.charAt(i), n: fr.length - 1 - i, frac: true });
      }
      for (i = 0; i < o.suffix.length; i++) out.push({ k: "suf" + i, ch: o.suffix.charAt(i), n: 99 });
      return out;
    }
    function label(v) {
      var fx = Math.abs(v).toFixed(o.decimals).split("."), s = fx[0].replace(/\B(?=(\d{3})+(?!\d))/g, o.group);
      var out = (v < 0 ? "\u2212" : "") + o.prefix + s + (fx[1] ? o.point + fx[1] : "") + o.suffix + (o.unit ? " " + o.unit : "");
      if (delta !== null) out += ", " + (delta > 0 ? "+" : delta < 0 ? "\u2212" : "") + Math.abs(delta).toFixed(o.deltaDecimals).replace(".", o.point) + o.deltaSuffix;
      return out;
    }

    /* ── plotted figures ── */
    function metrics() {
      var f = parseFloat(W.getComputedStyle(el).fontSize) || 32;
      if (f === fsz) return false;
      fsz = f; u = Math.round(f * 0.07 * 100) / 100; top = Math.ceil(u * 1.2);
      var hgt = Math.ceil(top + 10 * u + (dimOn ? 5.6 * u : 2 * u));
      svg.setAttribute("height", hgt);
      svg.style.verticalAlign = "-" + f1(hgt - (top + 10 * u)) + "px";
      svg.style.setProperty("--bp-sw", f2(Math.max(1.25, f * 0.031)) + "px");
      return true;
    }
    function makeCol(frac) {
      var c = { g: sv("g", { "class": "bp-num__col" + (frac ? " is-frac" : "") }), ghost: sv("path", { "class": "bp-num__ghost" }), pencil: sv("path", { "class": "bp-num__pencil" }),
        ink: sv("path", { "class": "bp-num__ink" }), wet: sv("path", { "class": "bp-num__wet" + (o.flash ? " is-accent" : "") }), txt: null, ch: null, gl: null, t0: -1, ms: 0, due: 0, gT: -1, hot: false };
      c.g.appendChild(c.ghost); c.g.appendChild(c.pencil); c.g.appendChild(c.ink); c.g.appendChild(c.wet);
      dash(c.ghost, [], 0); dash(c.pencil, [], 0); dash(c.wet, [], 0);
      return c;
    }
    function heat(c) { if (!o.flash || c.hot) return; c.hot = true; c.ink.classList.add("is-hot"); }
    function cool(c) { if (!c.hot) return; c.hot = false; c.ink.classList.remove("is-hot"); }
    function settle(c) {
      c.t0 = -1;
      if (c.gl && c.gl.d) dash(c.ink, c.gl.down, c.gl.len); else dash(c.ink, [], 0);
      dash(c.wet, [], 0); dash(c.pencil, [], 0);
      cool(c);
    }
    function put(c, ch, immediate, n, t) {
      if (c.ch === ch && c.u === u) return;
      var old = c.gl, same = c.ch === ch;
      c.ch = ch; c.u = u; c.gl = glyph(ch, u, top);
      if (c.gl.text) {
        if (!c.txt) { c.txt = sv("text", { "class": "bp-num__text", "text-anchor": "middle" }); c.g.appendChild(c.txt); }
        c.txt.textContent = ch; c.txt.setAttribute("x", f1(3 * u)); c.txt.setAttribute("y", f1(top + 10 * u)); c.txt.setAttribute("font-size", f1(10 * u / 0.73));
      } else if (c.txt) { c.txt.remove(); c.txt = null; }
      c.pencil.setAttribute("d", c.gl.d); c.ink.setAttribute("d", c.gl.d); c.wet.setAttribute("d", c.gl.d);
      if (immediate || same || !c.gl.d) { settle(c); return; }
      if (old && old.d) { c.ghost.setAttribute("d", old.d); dash(c.ghost, chop(old.down, 3, 3), old.len); c.gT = t; }
      dash(c.pencil, c.gl.down, c.gl.len); dash(c.ink, [], 0); dash(c.wet, [], 0);
      c.due = t + Math.min(n * motion.staggerMs, 220); c.t0 = -2;
      c.ms = clamp(c.gl.len / 0.62, 90, 230);
      heat(c);
    }
    function layout(list, immediate, t) {
      var x = 0, seen = {}, i, c;
      order = [];
      for (i = 0; i < list.length; i++) {
        var cell = list[i];
        c = cols[cell.k];
        if (!c) { c = cols[cell.k] = makeCol(cell.frac); svg.appendChild(c.g); }
        seen[cell.k] = 1;
        put(c, cell.ch, immediate, Math.min(cell.n, 8), t);
        c.g.setAttribute("transform", "translate(" + f2(x) + ",0)"); c.x = x;
        x += c.gl.adv; order.push(c);
      }
      for (var k in cols) if (!seen[k]) { cols[k].g.remove(); delete cols[k]; }
      total = Math.max(0, x - G_GAP * u);
      svg.setAttribute("width", Math.ceil(total + 1));
      dw.t = total;
      if (immediate) dw.jump(total);
    }
    function paintDim() {
      if (!dimEl) return;
      var y = Math.round(top + 13.4 * u) + 0.5, wd = Math.max(0, dw.x), s = 1.3 * u;
      dimEl.setAttribute("d", "M.5," + y + "H" + f1(wd) + "M.5," + f1(y - 1.9 * u) + "V" + f1(y + 1.5 * u) + "M" + f1(wd) + "," + f1(y - 1.9 * u) + "V" + f1(y + 1.5 * u) +
        "M" + f1(0.5 - s) + "," + f1(y + s) + "l" + f1(2 * s) + "," + f1(-2 * s) + "M" + f1(wd - s) + "," + f1(y + s) + "l" + f1(2 * s) + "," + f1(-2 * s));
    }
    function numTick(dt, t) {
      var busy = false, i;
      if (plot) {
        for (i = 0; i < order.length; i++) {
          var c = order[i];
          if (c.gT >= 0) {
            var ga = 1 - (t - c.gT) / 420;
            if (ga <= 0) { c.gT = -1; dash(c.ghost, [], 0); } else { c.ghost.style.opacity = f2(0.6 * ga); busy = true; }
          }
          if (c.t0 === -2) { if (t >= c.due) c.t0 = t; else busy = true; }
          if (c.t0 >= 0) {
            var head = c.gl.len * trap((t - c.t0) / c.ms), tail = c.gl.len * trap((t - c.t0 - motion.wetMs * 0.45) / c.ms);
            if (tail >= c.gl.len || motion.reduced) settle(c);
            else {
              dash(c.ink, within(c.gl.down, 0, head), c.gl.len); dash(c.wet, within(c.gl.down, tail, head), c.gl.len); busy = true;
              if (head < c.gl.len) { var hp = glyphAt(c.gl, head); headEl.setAttribute("cx", f1(c.x + hp[0])); headEl.setAttribute("cy", f1(hp[1])); }
            }
          }
        }
        if (dw.step(dt)) busy = true;
        if (clicked(dw) && dimEl) { dimEl.classList.add("is-wet"); wetOff = t + 90; }
        if (wetOff) { if (t >= wetOff) { wetOff = 0; dimEl.classList.remove("is-wet"); } else busy = true; }
        paintDim();
      }
      return busy;
    }

    /* ── figures set in type ── */
    function typeset(list, immediate, stagger) {
      var seen = {}, i, c, dirty = order.length !== list.length;
      order = [];
      for (i = 0; i < list.length; i++) {
        var cell = list[i];
        c = cols[cell.k];
        if (!c) { c = cols[cell.k] = { el: h("span", "bp-num__ch" + (cell.frac ? " is-frac" : "")), ch: null }; dirty = true; }
        seen[cell.k] = 1; order.push(c);
        if (c.ch !== cell.ch) {
          c.ch = cell.ch; c.el.textContent = cell.ch;
          c.el.classList.remove("is-wet-a", "is-wet-b", "is-plain");
          if (!immediate && !motion.reduced) {
            flip = !flip;
            c.el.classList.add(flip ? "is-wet-a" : "is-wet-b"); if (!o.flash) c.el.classList.add("is-plain");
            c.el.style.animationDelay = stagger ? i * 34 + "ms" : "";
          }
        }
      }
      for (var k in cols) if (!seen[k]) { cols[k].el.remove(); delete cols[k]; dirty = true; }
      if (dirty) for (i = 0; i < order.length; i++) body.appendChild(order[i].el);
    }

    function set(v, opt) {
      opt = opt || {};
      v = +v || 0;
      var prev = value, t = now(), immediate = !!opt.immediate || motion.reduced;
      value = v;
      if (plot) { metrics(); layout(cells(v), immediate, t); if (immediate) { paintDim(); } }
      else typeset(cells(v), immediate, false);
      if (opt.delta !== undefined) setDelta(opt.delta);
      el.setAttribute("aria-label", label(v));
      if (!immediate) {
        var rel = Math.abs(v - prev) / Math.max(Math.abs(prev), 1e-9);
        if (!opt.quiet && rel > 0) {
          if (dimEl && en() > 0) { dimEl.classList.add("is-wet"); wetOff = t + 90; }   // the dimension is taken again
          if (o.emit && opt.emit !== false && t - lastEmit > 260 && rel > 0.0005) {
            lastEmit = t;
            emitFrom(valEl, { power: clamp(0.12 + rel * 5, 0.12, 0.6), kind: "data", pulse: rel > 0.01 });
          }
        }
        if (plot) run(numTick);
      }
    }
    function setDelta(d) {
      if (d === null) { if (chip) { chip.remove(); chip = null; } delta = null; return; }
      d = +d || 0;
      if (!chip) { chip = h("span", "bp-delta"); chip.innerHTML = TRI + "<span></span>"; el.appendChild(chip); }
      var dir = d > 0 ? "up" : d < 0 ? "down" : "flat", changed = delta !== null && d !== delta;
      delta = d;
      chip.setAttribute("data-dir", dir);
      chip.lastChild.textContent = (d > 0 ? "+" : d < 0 ? "\u2212" : "") + Math.abs(d).toFixed(o.deltaDecimals).replace(".", o.point) + o.deltaSuffix;
      if (changed && !motion.reduced) {
        /* the revision triangle is drawn again and dries */
        flip = !flip;
        chip.classList.remove("is-rev-a", "is-rev-b");
        chip.classList.add(flip ? "is-rev-a" : "is-rev-b");
      }
      el.setAttribute("aria-label", label(value));
    }
    function format(f) {
      if (f.prefix != null) o.prefix = f.prefix;
      if (f.suffix != null) o.suffix = f.suffix;
      if (f.unit != null) { o.unit = f.unit; unitEl.textContent = f.unit; }
      set(value, { immediate: true });
    }
    /* letter the figure from the left, one glyph after another, then take its dimension */
    function intro(v) {
      var target = v == null ? value : v, t = now(), i;
      set(target, { immediate: true });
      if (motion.reduced) return;
      if (plot) {
        var k = 0;
        for (i = 0; i < order.length; i++) {
          var c = order[i];
          if (!c.gl || !c.gl.d) continue;
          dash(c.ink, [], 0); dash(c.pencil, [], 0);
          c.due = t + k * 62; c.t0 = -2; c.ms = clamp(c.gl.len / 0.62, 90, 200); heat(c); k++;
        }
        dw.x = 0; dw.v = 0; dw.t = total;
        if (core.shown) { headEl.setAttribute("cx", 0); headEl.setAttribute("cy", f1(top)); core.follow(headEl); }
        run(numTick);
      } else {
        for (i = 0; i < order.length; i++) { order[i].ch = null; }
        typeset(cells(target), false, true);
      }
    }

    if (plot) W.addEventListener("resize", function () { if (metrics()) { for (var k in cols) cols[k].u = -1; set(value, { immediate: true }); } });
    if (plot && D.fonts && D.fonts.ready) D.fonts.ready.then(function () { fsz = 0; if (metrics()) { for (var k in cols) cols[k].u = -1; set(value, { immediate: true }); } });
    set(o.value, { immediate: true });
    if (o.intro) intro(o.value);
    if (o.delta !== null) setDelta(o.delta);

    return { el: el, set: set, setDelta: setDelta, format: format, intro: intro, get value() { return value; } };
  }

  /* ───────────── Button: an outlined key ─────────────
     Near the cursor its edges run on past the corners as extension lines. Pressed, it is hatched at 45°;
     let go, the hatching drains off down its own lines and the pen goes once round the key. */

  var liveBtns = [], proxOn = false;
  function proximity(dt, t) {
    var fresh = ptr.inside && !ptr.touch && t - ptr.t < 160, e = en();
    for (var i = 0; i < liveBtns.length; i++) {
      var b = liveBtns[i];
      if (b.sheen && e > 0 && !b.down && t >= b.next) { b.next = t + motion.sheenPeriod; if (!D.hidden && b.el.offsetWidth) b.pass(-1); }
      if (ptr.touch || b.el.disabled || b.over || b.down) continue;
      if (!fresh) { if (b.near && (!ptr.inside || t - ptr.t > 1800)) { b.near = 0; b.aim(); } continue; }
      if (!b.rect || t - b.rectT > 400) { b.rect = b.el.getBoundingClientRect(); b.rectT = t; }
      var r = b.rect, dx = ptr.x < r.left ? ptr.x - r.left : ptr.x > r.right ? ptr.x - r.right : 0, dy = ptr.y < r.top ? ptr.y - r.top : ptr.y > r.bottom ? ptr.y - r.bottom : 0;
      var d = Math.sqrt(dx * dx + dy * dy), near = d > 0 && d < 80 ? Math.pow(1 - d / 80, 1.5) : 0;
      if (near || b.near) { b.near = near; b.aim(); }
    }
  }

  function Button(el, o) {
    o = assign({ variant: "secondary", size: "md", sheen: false, magnetic: true }, o);
    el.classList.add("bp-btn", "bp-btn--" + o.variant);
    if (o.size === "sm") el.classList.add("bp-btn--sm");
    if (o.sheen) el.setAttribute("data-sheen", "");
    if (o.label != null) el.textContent = o.label;
    if (el.tagName === "BUTTON" && !el.getAttribute("type")) el.setAttribute("type", "button");
    if (o.icon) el.insertBefore(icon(o.icon), el.firstChild);
    if (!o.magnetic) return { el: el };

    el.setAttribute("data-bp-live", "");
    var S = motion.springs, PITCH = 5, OUT = 3;
    var svg = sv("svg", { "class": "bp-btn__ink", "aria-hidden": "true" }), hatchSvg = sv("svg", { "class": "bp-btn__hatch" });
    var outline = sv("path", { "class": "bp-btn__outline" }), wet = sv("path", { "class": "bp-btn__wet" }), extEl = sv("path", { "class": "bp-btn__ext" }), antsEl = sv("rect", { "class": "bp-btn__ants" });
    [hatchSvg, outline, extEl, wet, antsEl].forEach(function (n) { svg.appendChild(n); });
    el.appendChild(svg);
    dash(wet, [], 0);
    var w = 0, hgt = 0, P = 0, lines = [], hT0 = -1, dT0 = -1, runT0 = -1, runMs = 0, runS0 = 0, runBoth = true, focused = false, wetExt = 0;
    var ext = new Detent(0, S.wire, 0.3);
    var b = { el: el, rect: null, rectT: 0, over: false, down: false, near: 0, mx: 0.5, my: 0.5, sheen: o.variant === "primary" && o.sheen, next: now() + 2600, aim: aim, pass: pass };

    function measure() {
      var nw = el.offsetWidth, nh = el.offsetHeight;
      if (!nw || (nw === w && nh === hgt)) return;
      w = nw; hgt = nh; P = 2 * (w + hgt + 4 * OUT);
      outline.setAttribute("d", "M.5,.5H" + (w - 0.5) + "V" + (hgt - 0.5) + "H.5Z");
      wet.setAttribute("d", "M" + (-OUT + 0.5) + "," + (-OUT + 0.5) + "H" + (w + OUT - 0.5) + "V" + (hgt + OUT - 0.5) + "H" + (-OUT + 0.5) + "Z");
      antsEl.setAttribute("x", -4.5); antsEl.setAttribute("y", -4.5); antsEl.setAttribute("width", w + 9); antsEl.setAttribute("height", hgt + 9);
      hatchSvg.setAttribute("width", w); hatchSvg.setAttribute("height", hgt);
      hatchSvg.textContent = ""; lines = [];
    }
    function aim() {
      var e = en();
      ext.t = el.disabled ? 0 : b.down ? 4 * e : b.over ? 10 * e : b.near > 0 ? 6 * b.near * e : 0;
      run(keyTick);
    }
    /* the pen goes round the key: both ways from a point, or once round from the top-left corner */
    function pass(s0) {
      if (motion.reduced || !w) return;
      runBoth = s0 >= 0; runS0 = runBoth ? s0 : 0; runT0 = now(); runMs = runBoth ? 300 : clamp(P / 0.9, 380, 640);
      run(keyTick);
    }
    function hatch() {
      if (lines.length || !w) return;
      for (var x = PITCH; x < w + hgt; x += PITCH) { var l = sv("line"); l.__x = x; hatchSvg.appendChild(l); lines.push(l); }
    }
    function keyTick(dt, t) {
      var m = false, e = en(), i;
      if (ext.step(dt)) m = true;
      if (clicked(ext) && ext.t > 7) { extEl.classList.add("is-wet"); wetExt = t + 100; }
      if (wetExt) { if (t >= wetExt) { wetExt = 0; extEl.classList.remove("is-wet"); } else m = true; }
      var L = Math.max(0, ext.x);
      if (L > 0.75) {
        var a = f1(L), x1 = w - 0.5, y1 = hgt - 0.5;
        extEl.setAttribute("d", "M.5,.5h-" + a + "M.5,.5v-" + a + "M" + x1 + ",.5h" + a + "M" + x1 + ",.5v-" + a + "M" + x1 + "," + y1 + "h" + a + "M" + x1 + "," + y1 + "v" + a + "M.5," + y1 + "h-" + a + "M.5," + y1 + "v" + a);
        extEl.style.visibility = "";
      } else extEl.style.visibility = "hidden";

      if (hT0 >= 0) {
        /* hatching sweeps in left to right; draining, the top of every line runs down it */
        var f = clamp((t - hT0) / 130, 0, 1), g = dT0 >= 0 ? clamp((t - dT0) / 340, 0, 1) : 0, n = lines.length;
        for (i = 0; i < n; i++) {
          var s = n > 1 ? i / (n - 1) : 0, fi = clamp(f * 1.6 - s * 0.6, 0, 1), gi = clamp(g * 1.5 - s * 0.5, 0, 1), x = lines[i].__x;
          gi *= gi;
          if (fi - gi < 0.004) { lines[i].style.display = "none"; continue; }
          lines[i].style.display = "";
          lines[i].setAttribute("x1", f1(x - gi * hgt)); lines[i].setAttribute("y1", f1(gi * hgt));
          lines[i].setAttribute("x2", f1(x - fi * hgt)); lines[i].setAttribute("y2", f1(fi * hgt));
        }
        if (g >= 1) { hT0 = dT0 = -1; hatchSvg.style.display = "none"; }
        else if (dT0 >= 0 || f < 1) m = true;
      }
      if (runT0 >= 0) {
        var wl = (40 + 50 * e), q, qt;
        if (runBoth) {
          q = trap((t - runT0) / runMs) * P / 2; qt = Math.max(0, q - wl) + trap((t - runT0 - runMs) / 200) * wl;
          dash(wet, sorted(around([0, P], runS0 + qt, runS0 + q, P).concat(around([0, P], runS0 - q, runS0 - qt, P))), P);
          if (t - runT0 > runMs + 200) { runT0 = -1; dash(wet, [], 0); }
        } else {
          q = trap((t - runT0) / runMs) * P; qt = Math.max(0, q - wl * 1.6) + trap((t - runT0 - runMs) / 240) * wl * 1.6;
          dash(wet, sorted(around([0, P], qt, q, P)), P);
          if (t - runT0 > runMs + 240) { runT0 = -1; dash(wet, [], 0); }
        }
        m = true;
      }
      return m;
    }
    function track(e) {
      if (!b.rect) { b.rect = el.getBoundingClientRect(); b.rectT = now(); }
      b.mx = clamp((e.clientX - b.rect.left) / (b.rect.width || 1), 0, 1); b.my = clamp((e.clientY - b.rect.top) / (b.rect.height || 1), 0, 1);
    }
    function press() {
      if (el.disabled) return;
      b.down = true; el.classList.add("is-pressed");
      if (!motion.reduced) { measure(); hatch(); hT0 = now(); dT0 = -1; hatchSvg.style.display = ""; }
      aim();
    }
    function up(fire) {
      if (!b.down) return;
      b.down = false; el.classList.remove("is-pressed");
      if (hT0 >= 0) dT0 = now();
      if (fire && !motion.reduced) {
        ext.v += 160 * en();                                   // the extension lines flick out
        /* the contour is gone over again from the point of the press */
        var x = b.mx * w, y = b.my * hgt, dT = y, dB = hgt - y, dL = x, dR = w - x, mn = Math.min(dT, dB, dL, dR), W2 = w + 2 * OUT, H2 = hgt + 2 * OUT;
        pass(mn === dT ? x + OUT : mn === dR ? W2 + y + OUT : mn === dB ? W2 + H2 + (w - x) + OUT : 2 * W2 + H2 + (hgt - y) + OUT);
        emitFrom(el, { power: 0.45, kind: "ui", pulse: true });
      }
      aim();
    }
    function focus() { focused = !!(el.matches && el.matches(":focus-visible")); antsEl.style.visibility = focused ? "visible" : "hidden"; crawl(antsEl, focused, 1.5); }
    el.addEventListener("pointerenter", function (e) {
      if (el.disabled || e.pointerType === "touch") return;
      b.rect = el.getBoundingClientRect(); b.rectT = now(); b.over = true; b.near = 0; track(e); aim();
    });
    el.addEventListener("pointermove", function (e) { if (b.over) track(e); });
    el.addEventListener("pointerleave", function () { b.over = false; b.rect = null; up(false); aim(); });
    el.addEventListener("pointerdown", function (e) { b.rect = el.getBoundingClientRect(); b.rectT = now(); track(e); press(); });
    el.addEventListener("pointerup", function () { up(true); });
    el.addEventListener("pointercancel", function () { b.over = false; up(false); aim(); });
    el.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { b.mx = 0; b.my = 0.5; press(); } });
    el.addEventListener("keyup", function (e) { if (e.key === "Enter" || e.key === " ") up(true); });
    el.addEventListener("focus", focus);
    el.addEventListener("blur", focus);
    /* a screen may replace the label with textContent; the ink layer goes back in */
    if (W.MutationObserver) new MutationObserver(function () { if (!svg.isConnected) { el.appendChild(svg); w = 0; measure(); } }).observe(el, { childList: true });
    if (W.ResizeObserver) new ResizeObserver(function () { measure(); }).observe(el);
    measure(); focus(); extEl.style.visibility = "hidden"; hatchSvg.style.display = "none";

    liveBtns.push(b);
    if (!proxOn) { proxOn = true; scene(proximity); }
    return {
      el: el,
      /* a key that has just been generated: wiped in left to right, then the pen goes once round it */
      pop: function (delay) {
        if (motion.reduced) { el.style.opacity = ""; return; }
        el.style.opacity = "0";
        W.setTimeout(function () {
          el.style.opacity = "";
          el.classList.remove("is-pop"); void el.offsetWidth; el.classList.add("is-pop");
          W.setTimeout(function () { el.classList.remove("is-pop"); }, 420);
          measure(); ext.x = 12 * en(); ext.v = 0; pass(-1); aim();
        }, delay || 0);
      },
      hide: function () { el.style.opacity = "0"; }
    };
  }

  /* Tabs: a group of ghost keys and one selection frame. The frame is a rubber line: its leading edge is
     pulled to the new tab at once, the trailing edge is let go a moment later, and while it is stretched
     the frame is pinched in the middle. Like every selected thing, its dashes crawl. */
  function Tabs(el, o) {
    o = assign({ size: "sm", onChange: null }, o);
    el.classList.add("bp-tabs");
    if (!el.getAttribute("role")) el.setAttribute("role", "group");
    var btns = [].slice.call(el.querySelectorAll("button")), active = 0, ready = false, Hh = 0;
    var S = motion.springs, L = new Detent(0, S.band, 0.5), Rt = new Detent(0, S.band, 0.5), Y = new Spring(0, S.ui, 0.05);
    var svg = sv("svg", { "class": "bp-tabs__ink", "aria-hidden": "true" }), frame = sv("path", { "class": "bp-tabs__frame" }), flash = sv("path", { "class": "bp-tabs__wet" });
    var hold = null, wetT = -1;
    svg.appendChild(frame); svg.appendChild(flash);
    btns.forEach(function (b, i) {
      Button(b, { variant: "ghost", size: o.size, magnetic: false });
      b.classList.add("bp-tabs__tab");
      if (b.getAttribute("aria-pressed") === "true") active = i;
      b.addEventListener("click", function () { select(i); });
    });
    el.appendChild(svg);
    function box(i) { var b = btns[i]; return { l: b.offsetLeft, r: b.offsetLeft + b.offsetWidth, y: b.offsetTop, h: b.offsetHeight }; }
    function paint(t) {
      var r = Math.max(Rt.x, L.x + 8), l = Math.min(L.x, r - 8), tw = Math.max(1, Rt.t - L.t), stretch = Math.max(0, (r - l) / tw - 1);
      var sag = Math.min(Hh * 0.24, stretch * 8) * Math.min(1, en() + 0.15), y = Math.round(Y.x) + 0.5, y1 = y + Hh - 1, mid = (l + r) / 2;
      var d = "M" + f1(l + 0.5) + "," + y + "Q" + f1(mid) + "," + f1(y + sag) + " " + f1(r - 0.5) + "," + y + "V" + y1 + "Q" + f1(mid) + "," + f1(y1 - sag) + " " + f1(l + 0.5) + "," + y1 + "Z";
      frame.setAttribute("d", d); flash.setAttribute("d", d);
      var wa = wetT >= 0 ? Math.max(0, 1 - (t - wetT) / 420) : 0;
      flash.style.opacity = f2(wa);
      if (wetT >= 0 && wa <= 0) wetT = -1;
    }
    function bandTick(dt, t) {
      if (hold && t >= hold.due) { if (hold.left) { L.k = S.bandTail.k; L.c = S.bandTail.c; L.t = hold.v; } else { Rt.k = S.bandTail.k; Rt.c = S.bandTail.c; Rt.t = hold.v; } hold = null; }
      var a = L.step(dt), b = Rt.step(dt), c = Y.step(dt), moving = a || b || c || !!hold;
      if ((clicked(L) | clicked(Rt)) && !moving && en() > 0) wetT = t;          // latched: the frame is inked for a moment
      crawl(frame, true, moving ? 5 : 1);
      paint(t);
      return moving || wetT >= 0;
    }
    function place() {
      if (!btns.length || !btns[active].offsetWidth) return;
      var g = box(active); L.jump(g.l); Rt.jump(g.r); Y.jump(g.y); Hh = g.h; hold = null; ready = true; paint(now());
      svg.style.opacity = "1"; crawl(frame, true, 1);
    }
    function select(i, silent) {
      if (i === active && ready) return;
      active = i;
      btns.forEach(function (b, j) { b.setAttribute("aria-pressed", String(j === i)); });
      if (!ready) { place(); return; }
      var g = box(i), right = g.l >= L.t, t = now();
      /* the leading edge goes now; the trailing one is held for a beat and then let go */
      if (right) { Rt.k = S.band.k; Rt.c = S.band.c; Rt.t = g.r; hold = { left: true, v: g.l, due: t + 90 }; }
      else { L.k = S.band.k; L.c = S.band.c; L.t = g.l; hold = { left: false, v: g.r, due: t + 90 }; }
      Y.t = g.y; Hh = g.h;
      if (motion.reduced) { L.jump(g.l); Rt.jump(g.r); hold = null; }
      run(bandTick);
      if (!silent) { emitFrom(btns[i], { power: 0.3, kind: "ui" }); if (o.onChange) o.onChange(i, btns[i]); }
    }
    if (W.ResizeObserver) new ResizeObserver(place).observe(el);
    if (D.fonts && D.fonts.ready) D.fonts.ready.then(place);
    place();
    return { el: el, select: select, get index() { return active; } };
  }

  /* ───────────── Slider: a rule and a caliper ─────────────
     The track is a measuring rule with a fixed jaw at its start. The thumb is the sliding jaw: it travels on a
     stiff spring and latches into its step with a click, and every tick it passes flicks. The value sits on a
     leader with a kink; the leader follows the jaw late, on the only soft spring in the system. Thrown, the
     jaw slides on dry friction and then latches. */

  function Slider(el, o) {
    o = assign({ min: 0, max: 100, step: 1, value: 50, ticks: null, decimals: null, prefix: "", suffix: "", point: ".", group: ",", label: "", bubble: true, flick: true, onInput: null, onChange: null }, o);
    if (o.decimals === null) o.decimals = (String(o.step).split(".")[1] || "").length;
    el.classList.add("bp-slider");
    el.textContent = "";

    var rail = h("div", "bp-slider__rail"), svg = sv("svg", { "class": "bp-slider__ink", "aria-hidden": "true" }), thumb = h("div", "bp-slider__thumb");
    var beam = sv("line", { "class": "bp-slider__beam" }), span = sv("line", { "class": "bp-slider__span" }), ticksG = sv("g", { "class": "bp-slider__ticks" });
    var fixed = sv("path", { "class": "bp-slider__jaw", d: "M0,-7V13L-4,9V4H-9V-7Z" }), ghost = sv("line", { "class": "bp-slider__ghost" });
    var jawG = sv("g"), jaw = sv("path", { "class": "bp-slider__jaw", d: "M0,-7V13L4,9V4H11V-7Z" }), index = sv("path", { "class": "bp-slider__index", d: "M5.5,-4V1" }), antsEl = sv("rect", { "class": "bp-slider__ants", x: -4.5, y: -11.5, width: 20, height: 29 });
    var leadG = sv("g", { "class": "bp-slider__leader" }), leader = sv("path"), dotEl = sv("circle", { r: 1.6 }), valT = sv("text"), headEl = sv("circle", { "class": "bp-slider__head", r: 0.5 });
    jawG.appendChild(jaw); jawG.appendChild(index); jawG.appendChild(antsEl);
    leadG.appendChild(leader); leadG.appendChild(dotEl); leadG.appendChild(valT);
    [beam, ticksG, span, fixed, ghost, jawG, headEl].forEach(function (n) { svg.appendChild(n); });
    headEl.__pen = true;
    if (o.bubble) svg.appendChild(leadG);
    rail.appendChild(svg); rail.appendChild(thumb);
    el.appendChild(rail);
    thumb.setAttribute("role", "slider");
    thumb.setAttribute("tabindex", "0");
    thumb.setAttribute("aria-valuemin", o.min);
    thumb.setAttribute("aria-valuemax", o.max);
    if (o.label) thumb.setAttribute("aria-label", o.label);

    var S = motion.springs, Wd = 0, CY = 14, X0 = 12, X1 = 12, value = snapV(o.value), ticks = [];
    var steps = Math.round((o.max - o.min) / o.step), detents = steps <= 24;
    var xs = new Detent(0, S.snap, 0.4), lx = new Spring(0, S.leader, 0.03), ld = new Detent(1, S.snap, 0.02), show = new Spring(0, S.ui, 0.004);
    var dragging = false, hovered = false, focused = false, samples = [], lastEmit = 0, glide = null, ghostX = -1, introT0 = -1, lastX = 0, wetJ = 0, sl = 0, flip = false, lp = 1;

    function snapV(v) { var n = Math.round((v - o.min) / o.step); return clamp(+(o.min + n * o.step).toFixed(10), o.min, o.max); }
    function toX(v) { return X0 + (v - o.min) / ((o.max - o.min) || 1) * Math.max(0, X1 - X0); }
    function fromX(x) { return snapV(o.min + clamp((x - X0) / Math.max(1, X1 - X0), 0, 1) * (o.max - o.min)); }
    function text(v) { return o.prefix + v.toFixed(o.decimals).replace(".", o.point) + o.suffix; }
    function aria() { thumb.setAttribute("aria-valuenow", value); thumb.setAttribute("aria-valuetext", text(value)); }
    function write(animate) {
      var s = text(value);
      valT.textContent = s; sl = s.length * 7.3 + 8;
      if (animate && !motion.reduced) { flip = !flip; valT.setAttribute("class", flip ? "is-wet-a" : "is-wet-b"); }
    }

    function buildTicks() {
      var n = o.ticks || (detents ? steps + 1 : 25), i, lastLabel = null;
      ticksG.textContent = ""; ticks = [];
      for (i = 0; i < n; i++) {
        var x = X0 + (n > 1 ? i / (n - 1) : 0) * Math.max(0, X1 - X0), major = i % 4 === 0 || i === n - 1;
        var t = { x: x, major: major, el: sv("line", major ? { "class": "is-major" } : null), f: 0, side: 0, label: null, shown: true };
        t.el.setAttribute("x1", f1(Math.round(x) + 0.5)); t.el.setAttribute("x2", f1(Math.round(x) + 0.5)); t.el.setAttribute("y1", CY + 4); t.el.setAttribute("y2", CY + (major ? 12 : 8));
        ticksG.appendChild(t.el);
        if (major) {
          if (lastLabel && x - lastLabel.x < 30) { if (i === n - 1 && lastLabel !== ticks[0]) { lastLabel.label.remove(); lastLabel.label = null; } else { ticks.push(t); continue; } }
          t.label = sv("text", { x: f1(x), y: CY + 24, "text-anchor": i === 0 ? "start" : i === n - 1 ? "end" : "middle" });
          t.label.textContent = trim(o.min + (n > 1 ? i / (n - 1) : 0) * (o.max - o.min), o.point);
          ticksG.appendChild(t.label); lastLabel = t;
        }
        ticks.push(t);
      }
    }
    function paint(t) {
      if (!Wd) return;
      var e = en(), X = clamp(xs.x, X0, X1), i, tk, head = X1;          // a jaw cannot leave its rule, however lively the spring
      if (introT0 >= 0) head = X0 + (X1 - X0) * trap((t - introT0) / 320);     // the rule is being drawn
      beam.setAttribute("x1", X0); beam.setAttribute("x2", f1(head)); beam.setAttribute("y1", CY + 0.5); beam.setAttribute("y2", CY + 0.5);
      span.setAttribute("x1", X0); span.setAttribute("x2", f1(Math.min(X, head))); span.setAttribute("y1", CY + 0.5); span.setAttribute("y2", CY + 0.5);
      fixed.setAttribute("transform", "translate(" + (X0 + 0.5) + "," + (CY + 0.5) + ")");
      jawG.setAttribute("transform", "translate(" + f2(X + 0.5) + "," + (CY + 0.5) + ")");
      jawG.style.visibility = introT0 >= 0 && t - introT0 < 320 ? "hidden" : "";
      thumb.style.transform = "translate3d(" + f2(X - 14) + "px,0,0)";
      headEl.setAttribute("cx", f1(introT0 >= 0 && t - introT0 < 320 ? head : X)); headEl.setAttribute("cy", CY);
      for (i = 0; i < ticks.length; i++) {
        tk = ticks[i];
        var on = tk.x <= head + 0.5;
        if (on !== tk.shown) { tk.shown = on; tk.el.style.visibility = on ? "" : "hidden"; if (tk.label) tk.label.style.visibility = on ? "" : "hidden"; }
        if (tk.f > 0 || tk.hot) {
          tk.el.setAttribute("y2", f1(CY + (tk.major ? 12 : 8) + 5 * tk.f * Math.min(1.2, e)));
          tk.el.style.opacity = tk.f > 0 ? "1" : "";
          tk.hot = tk.f > 0;
        }
      }
      var a = clamp(show.x, 0, 1), gs = hovered && !dragging && !glide && ghostX >= 0 && Math.abs(ghostX - X) > 2;
      ghost.style.visibility = gs ? "" : "hidden";
      if (gs) { ghost.setAttribute("x1", f1(Math.round(ghostX) + 0.5)); ghost.setAttribute("x2", f1(Math.round(ghostX) + 0.5)); ghost.setAttribute("y1", CY - 9); ghost.setAttribute("y2", CY + 14); }
      if (o.bubble) {
        /* the leader: from the measuring edge up to a kink, then a shelf the value stands on */
        var d = ld.x, by = CY - 7, ey = CY - 26.5, ex = lx.x + 12 * d, sx = ex + sl * d, len = Math.sqrt((ex - X) * (ex - X) + (ey - by) * (ey - by)) + Math.abs(sx - ex);
        leader.setAttribute("d", "M" + f2(X + 0.5) + "," + by + "L" + f2(ex) + "," + ey + "H" + f2(sx));
        if (lp < 1) dash(leader, [0, len * lp], len); else if (leader.hasAttribute("stroke-dasharray")) { leader.removeAttribute("stroke-dasharray"); leader.removeAttribute("stroke-dashoffset"); leader.style.visibility = ""; }
        dotEl.setAttribute("cx", f2(X + 0.5)); dotEl.setAttribute("cy", by);
        valT.setAttribute("x", f2(Math.min(ex, sx) + 4)); valT.setAttribute("y", ey - 5);
        valT.style.opacity = f2(d * d * (lp >= 1 ? 1 : 0));
        leadG.style.opacity = f2((introT0 >= 0 && lp <= 0 ? 0 : 1) * (0.74 + 0.26 * a));
      }
    }
    function ruleTick(dt, t) {
      var e = en(), m = false, i;
      if (introT0 >= 0) {
        var it = t - introT0;
        if (it < 320) { xs.x = X0; xs.v = 0; lx.jump(X0); lastX = X0; }      // the jaw waits at the fixed one until the rule is drawn
        lp = clamp((it - 560) / 220, 0, 1);
        if (it > 800) { introT0 = -1; lp = 1; } else m = true;
      }
      if (glide) {
        /* thrown: dry friction takes the same speed off every frame */
        var dec = 3200 * dt;
        glide.x += glide.v * dt;
        if (Math.abs(glide.v) <= dec || glide.x <= X0 || glide.x >= X1) { setValue(fromX(glide.x)); glide = null; if (o.onChange) o.onChange(value); }
        else { glide.v -= (glide.v > 0 ? 1 : -1) * dec; setValue(fromX(glide.x)); }
        m = true;
      }
      ld.t = xs.t + 18 + sl > Wd ? -1 : 1;
      lx.t = xs.x;
      if (xs.step(dt)) m = true;
      if (lx.step(dt)) m = true;
      if (ld.step(dt)) m = true;
      if (show.step(dt)) m = true;
      clicked(ld);
      if (clicked(xs) && e > 0) {                           // latched into the step: the click runs up the leader
        lx.v += (xs.x >= lastX ? 1 : -1) * 70 * e;
        jaw.classList.add("is-wet"); wetJ = t + 110; m = true;
      }
      if (wetJ) { if (t >= wetJ) { wetJ = 0; jaw.classList.remove("is-wet"); } else m = true; }
      for (i = 0; i < ticks.length; i++) {
        var tk = ticks[i], side = xs.x > tk.x + 0.2 ? 1 : xs.x < tk.x - 0.2 ? -1 : 0;
        if (side && tk.side && side !== tk.side && e > 0) tk.f = 1;      // the jaw has passed this tick
        if (side) tk.side = side;
        if (tk.f > 0) { tk.f = Math.max(0, tk.f - dt / 0.17); m = true; }
      }
      lastX = xs.x;
      paint(t);
      return m;
    }
    function aim() {
      show.t = dragging || hovered || focused ? 1 : 0;
      var act = (focused && !el.classList.contains("is-pointer")) || dragging;
      antsEl.style.visibility = act ? "visible" : "hidden"; crawl(antsEl, act, 1.5);
      run(ruleTick);
    }
    function setValue(v, silent) {
      v = snapV(v);
      if (v === value) return;
      value = v;
      xs.t = toX(v);
      if ((dragging || glide) && !detents) { xs.x = xs.t; xs.v = 0; }       // under the hand a fine rule is rigid; coarse steps are travelled and clicked
      aria(); write(true);
      if (!silent) {
        var t = now();
        if (t - lastEmit > 140) { lastEmit = t; emitFrom(thumb, { power: 0.14, kind: "data" }); }
        if (o.onInput) o.onInput(v);
      }
      run(ruleTick);
    }
    function local(e) { var r = rail.getBoundingClientRect(); return { x: (e.clientX - r.left) * (Wd / (r.width || 1)), y: e.clientY - r.top - r.height / 2 }; }

    rail.addEventListener("pointerdown", function (e) {
      if (e.button) return;
      dragging = true; glide = null; el.classList.add("is-dragging", "is-pointer");
      try { rail.setPointerCapture(e.pointerId); } catch (err) {}
      var p = local(e);
      samples = [{ x: p.x, t: now() }];
      setValue(fromX(p.x));
      aim(); e.preventDefault();
      try { thumb.focus({ preventScroll: true }); } catch (err2) {}
    });
    rail.addEventListener("pointermove", function (e) {
      var p = local(e);
      if (dragging) {
        samples.push({ x: p.x, t: now() }); if (samples.length > 6) samples.shift();
        setValue(fromX(p.x)); run(ruleTick);
      } else if (hovered) {
        var gx = toX(fromX(p.x));                              // where the jaw would latch: a ghost hairline, step by step
        if (gx !== ghostX) { ghostX = gx; run(ruleTick); }
      }
    });
    function release() {
      if (!dragging) return;
      dragging = false; el.classList.remove("is-dragging");
      var a = samples[0], b = samples[samples.length - 1], dtm = b.t - a.t, thrown = false;
      if (o.flick && !motion.reduced && samples.length > 1 && dtm > 0 && now() - b.t < 90) {
        var v = (b.x - a.x) / dtm * 1000;
        if (Math.abs(v) > 500) { glide = { x: xs.t, v: clamp(v, -2600, 2600) }; thrown = true; }
      }
      if (!motion.reduced) emitFrom(thumb, { power: 0.4, kind: "ui", pulse: true });
      aim();
      if (!thrown && o.onChange) o.onChange(value);
    }
    rail.addEventListener("pointerup", release);
    rail.addEventListener("pointercancel", release);
    rail.addEventListener("pointerenter", function (e) { if (e.pointerType !== "touch") { hovered = true; ghostX = toX(fromX(local(e).x)); aim(); } });
    rail.addEventListener("pointerleave", function () { hovered = false; ghostX = -1; aim(); });
    thumb.addEventListener("focus", function () { focused = true; aim(); });
    thumb.addEventListener("blur", function () { focused = false; el.classList.remove("is-pointer"); aim(); });
    thumb.addEventListener("keydown", function (e) {
      var big = (o.max - o.min) / 10, v = value;
      el.classList.remove("is-pointer");
      switch (e.key) {
        case "ArrowRight": case "ArrowUp": v += e.shiftKey ? big : o.step; break;
        case "ArrowLeft": case "ArrowDown": v -= e.shiftKey ? big : o.step; break;
        case "PageUp": v += big; break;
        case "PageDown": v -= big; break;
        case "Home": v = o.min; break;
        case "End": v = o.max; break;
        default: return;
      }
      e.preventDefault(); glide = null; setValue(v); aim(); if (o.onChange) o.onChange(value);
    });

    function measure() {
      var w = rail.clientWidth;
      if (!w || w === Wd) return;
      Wd = w; X1 = Wd - 14; buildTicks();
      svg.setAttribute("width", Wd);
      xs.jump(toX(value)); lx.jump(xs.x); lastX = xs.x; ld.jump(xs.x + 18 + sl > Wd ? -1 : 1);
      for (var i = 0; i < ticks.length; i++) ticks[i].side = xs.x > ticks[i].x + 0.2 ? 1 : xs.x < ticks[i].x - 0.2 ? -1 : 0;
      paint(now());
    }
    write(false);
    if (W.ResizeObserver) new ResizeObserver(measure).observe(rail);
    measure(); aria(); aim();

    return {
      el: el,
      get value() { return value; },
      /* set from code; pass true to let onInput fire, as when a patch moves the jaw */
      set: function (v, fire) { glide = null; setValue(v, !fire); },
      /* a rule that has just been generated: the pen draws it, ticks and all, then the jaw runs out to its value */
      intro: function () {
        if (motion.reduced || !Wd) return;
        introT0 = now(); lp = 0; glide = null;
        xs.x = X0; xs.v = 0; lx.jump(X0); lastX = X0;
        for (var i = 0; i < ticks.length; i++) ticks[i].side = -1;
        if (core.shown) core.follow(headEl);
        run(ruleTick);
      }
    };
  }

  /* ───────────── LineChart: a plot ─────────────
     Axes and their ticks first, then the pen takes the line from left to right; every vertex it passes sends
     out a thin locator circle. New data moves the vertices on stiff springs, one a beat after the other,
     and the line as it stood stays for a while as a dashed past revision. The crosshair reads off on both
     axes, and a dimension line with the value stands from the point down to the axis. */

  function niceStep(raw) {
    if (!(raw > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), f = raw / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  function trim(n, pt) { return String(+n.toFixed(2)).replace(".", pt || "."); }
  function compact(v, o) {
    var a = Math.abs(v), pt = o.point, s = a >= 1e9 ? trim(v / 1e9, pt) + "B" : a >= 1e6 ? trim(v / 1e6, pt) + "M" : a >= 1e3 ? trim(v / 1e3, pt) + "k" : trim(v, pt);
    return o.prefix + s + o.suffix;
  }
  function poly(p) {
    var d = "";
    for (var i = 0; i < p.length; i++) d += (i ? "L" : "M") + f2(p[i][0]) + "," + f2(p[i][1]);
    return d;
  }

  function LineChart(el, o) {
    o = assign({ data: [], labels: null, domain: null, height: 240, ticks: 4, xTicks: 5, area: true, pulse: true, comet: true, draw: true, decimals: 0, prefix: "", suffix: "", unit: "", group: ",", point: ".", label: "", revision: true }, o);
    el.classList.add("bp-chart");
    el.textContent = "";
    var id = "bp-c" + (++uid), pad = { l: 46, r: 14, t: 14, b: 28 }, S = motion.springs, AX = 0.3;
    var Wd = 0, Ht = o.height, data = o.data.slice();

    var svg = sv("svg", { role: "img", height: Ht });
    var defs = sv("defs"), hatch = sv("pattern", { id: id + "h", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(-45)" });
    hatch.appendChild(sv("line", { x1: 0, y1: 0.5, x2: 6, y2: 0.5, "class": "bp-chart__hatch" }));
    function clipOf(k) { var c = sv("clipPath", { id: id + k }), r = sv("rect", { x: 0, y: pad.t - 12, width: 0, height: Ht - pad.t - pad.b + 24 }); c.appendChild(r); defs.appendChild(c); return r; }
    defs.appendChild(hatch);
    var clipRect = clipOf("c"), clipDim = clipOf("d"), clipWet = clipOf("w");
    var gGrid = sv("g", { "class": "bp-chart__grid" }), axis = sv("path", { "class": "bp-chart__axisline" }), tk = sv("path", { "class": "bp-chart__tick" });
    var gY = sv("g", { "class": "bp-chart__axis" }), gX = sv("g", { "class": "bp-chart__axis" });
    var area = sv("path", { "class": "bp-chart__area", "clip-path": "url(#" + id + "c)" });
    area.style.fill = "url(#" + id + "h)";
    var rev = sv("path", { "class": "bp-chart__rev" });
    var dim = sv("path", { "class": "bp-chart__line bp-chart__line--dim", "clip-path": "url(#" + id + "d)" });
    var line = sv("path", { "class": "bp-chart__line", "clip-path": "url(#" + id + "c)" });
    var wetL = sv("path", { "class": "bp-chart__wet", "clip-path": "url(#" + id + "w)" });
    var pts = sv("path", { "class": "bp-chart__pts", "clip-path": "url(#" + id + "c)" });
    var ringG = sv("g"), ringPool = [], ringN = 0;
    var markG = sv("g", { "class": "bp-chart__mark" }), markLine = sv("line"), markBox = sv("path", { d: "M0,-4.5L4.5,0L0,4.5L-4.5,0Z" }), markAnts = sv("rect", { x: -8, y: -8, width: 16, height: 16 });
    var crossV = sv("line", { "class": "bp-chart__cross" }), crossH = sv("line", { "class": "bp-chart__cross" }), dimLine = sv("path", { "class": "bp-chart__dimline" });
    var tagX = sv("g", { "class": "bp-chart__tag" }), tagXr = sv("rect"), tagXt = sv("text", { "text-anchor": "middle" });
    var tagY = sv("g", { "class": "bp-chart__tag" }), tagYr = sv("rect"), tagYt = sv("text", { "text-anchor": "end" });
    var end = sv("circle", { "class": "bp-chart__dot", r: 3 }), probe = sv("circle", { "class": "bp-chart__probe", r: 4 }), headEl = sv("circle", { "class": "bp-chart__head", r: 0.5 });
    headEl.__pen = true;
    markG.appendChild(markLine); markG.appendChild(markAnts); markG.appendChild(markBox);
    tagX.appendChild(tagXr); tagX.appendChild(tagXt); tagY.appendChild(tagYr); tagY.appendChild(tagYt);
    [defs, gGrid, axis, tk, gY, gX].forEach(function (n) { svg.appendChild(n); });
    if (o.area) svg.appendChild(area);
    [rev, dim, line, wetL, pts, ringG, markG, crossV, crossH, dimLine, end, probe, tagX, tagY, headEl].forEach(function (n) { svg.appendChild(n); });
    for (var ri = 0; ri < 12; ri++) { var rc = sv("circle", { "class": "bp-chart__ring", r: 0 }); ringG.appendChild(rc); ringPool.push({ el: rc, t0: -1, x: 0, y: 0, acc: true }); }
    var tip = h("div", "bp-chart__tip"), tipNumEl = h("span");
    tip.appendChild(tipNumEl);
    el.appendChild(svg); el.appendChild(tip);
    var tipNum = NumberView(tipNumEl, { value: 0, decimals: o.decimals, prefix: o.prefix, suffix: o.suffix, unit: o.unit, group: o.group, point: o.point, style: "md", emit: false, flash: false });

    var ys = [], sc = null, lo, hi, tickEls = [], pinged = [];
    var cx = new Detent(0, S.snap, 0.5), cy = new Spring(0, S.snap, 0.05), reveal = new Spring(0, S.ui, 0.05), ha = new Spring(0, S.ui, 0.004);
    var mk = new Detent(0, S.snap, 0.5), mkA = new Spring(0, S.ui, 0.004), mkI = -1;
    var hover = false, hi_i = -1, drawT = o.draw && !motion.reduced ? 0 : 1, started = false, tipW = 0, tipH = 0;
    var cometT = -1, cometMs = motion.cometMs, cometCb = null, timer = 0, fresh = false;
    var revA = 0, revHold = 0, lastSet = -1e9, wetA = 0, moved = false;

    function scale(d) {
      var a, b;
      if (o.domain) { a = o.domain[0]; b = o.domain[1]; }
      else {
        var mn = Math.min.apply(null, d), mx = Math.max.apply(null, d);
        if (!d.length) { mn = 0; mx = 1; }
        var padV = (mx - mn) * 0.1 || Math.abs(mx) * 0.1 || 1;
        a = mn >= 0 ? Math.max(0, mn - padV) : mn - padV; b = mx + padV;
      }
      var st = niceStep((b - a) / o.ticks), t = [];
      if (!o.domain) { a = Math.floor(a / st) * st; b = Math.ceil(b / st) * st; }
      for (var v = Math.ceil(a / st - 1e-9) * st; v <= b + st * 1e-6; v += st) t.push(+v.toFixed(10));
      return { lo: a, hi: b, ticks: t };
    }
    function retarget(jump) {
      var nx = scale(data);
      if (!jump && sc && lo && nx.lo === sc.lo && nx.hi === sc.hi && nx.ticks.length === sc.ticks.length && !fresh) return;
      fresh = false;
      sc = nx;
      var eps = (sc.hi - sc.lo) * 1e-4 || 1e-4;
      if (!lo || jump) { lo = new Spring(sc.lo, S.ui, eps); hi = new Spring(sc.hi, S.ui, eps); }
      else { lo.t = sc.lo; hi.t = sc.hi; lo.eps = hi.eps = eps; }
      ys.forEach(function (s) { s.eps = eps; });
      gGrid.textContent = ""; gY.textContent = ""; tickEls = [];
      sc.ticks.forEach(function (v) {
        var l = sv("line"), t = sv("text", { "class": "number-sm", "text-anchor": "end", "dominant-baseline": "middle" });
        t.textContent = compact(v, o);
        gGrid.appendChild(l); gY.appendChild(t);
        tickEls.push({ v: v, l: l, t: t });
      });
    }
    function xAt(i) { var n = ys.length; return pad.l + (n > 1 ? i / (n - 1) : 0.5) * (Wd - pad.l - pad.r); }
    function yAt(v) { var span = (hi.x - lo.x) || 1; return pad.t + (1 - (v - lo.x) / span) * (Ht - pad.t - pad.b); }
    function yOn(pp, x) {                                    // the height of the line at x
      var n = pp.length;
      if (!n) return Ht - pad.b;
      if (n < 2 || x <= pp[0][0]) return pp[0][1];
      if (x >= pp[n - 1][0]) return pp[n - 1][1];
      var fi = (x - pp[0][0]) / (pp[n - 1][0] - pp[0][0]) * (n - 1), i0 = Math.floor(fi);
      return pp[i0][1] + (pp[i0 + 1][1] - pp[i0][1]) * (fi - i0);
    }
    var xLab = [];
    function xLabels() {
      gX.textContent = ""; xLab = [];
      var n = ys.length, lab = o.labels;
      if (!lab || n < 2 || !Wd) return;
      var k = Math.min(o.xTicks, n), edge = -1e9, prev = null;
      for (var j = 0; j < k; j++) {
        var i = Math.round(j / (k - 1) * (n - 1)), s = lab[i] == null ? "" : String(lab[i]), wd = s.length * 6.3, x = xAt(i), last = j === k - 1;
        var left = j === 0 ? x : last ? x - wd : x - wd / 2;
        if (left < edge + 8) {                              // no room on a narrow plot: the label gives way, the last one stays
          if (!last || !prev || prev.j === 0) continue;
          prev.t.remove(); xLab[prev.i] = 0;
        }
        var t = sv("text", { "class": "number-sm", x: f1(x), y: Ht - 8, "text-anchor": j === 0 ? "start" : last ? "end" : "middle" });
        t.textContent = s;
        gX.appendChild(t); xLab[i] = 1; edge = left + wd; prev = { t: t, i: i, j: j };
      }
    }
    function describe() {
      var n = data.length;
      svg.setAttribute("aria-label", (o.label ? o.label + ". " : "") + (n ? "Line chart, " + n + " points, from " + compact(data[0], o) + " to " + compact(data[n - 1], o) + "." : "Line chart, no data."));
    }
    /* a thin locator circle leaves a point */
    function ping(x, y, acc, at) {
      if (motion.reduced || en() <= 0) return;
      var r = ringPool[ringN++ % ringPool.length];
      r.x = x; r.y = y; r.t0 = at || now(); r.acc = acc !== false;
      r.el.setAttribute("cx", f1(x)); r.el.setAttribute("cy", f1(y)); r.el.setAttribute("class", "bp-chart__ring" + (r.acc ? "" : " is-ink"));
    }

    function paint(t) {
      if (!Wd) return;
      var n = ys.length, pp = [], i, base = Ht - pad.b, e = en(), pw = Wd - pad.l - pad.r, ph = base - pad.t;
      for (i = 0; i < n; i++) pp.push([xAt(i), yAt(ys[i].x)]);
      var d = poly(pp), cr = "";
      line.setAttribute("d", d); dim.setAttribute("d", d); wetL.setAttribute("d", d);
      if (o.area) area.setAttribute("d", n > 1 ? d + "L" + f2(pp[n - 1][0]) + "," + base + "L" + f2(pp[0][0]) + "," + base + "Z" : "");
      for (i = 0; i < n; i++) cr += "M" + f1(pp[i][0] - 3) + "," + f1(pp[i][1]) + "h6M" + f1(pp[i][0]) + "," + f1(pp[i][1] - 3) + "v6";
      pts.setAttribute("d", cr);

      /* axes: one pen path, down the Y axis and along the X axis; a tick appears when the pen has passed it */
      var ap = drawT < AX ? trap(drawT / AX) : 1, la = ph + pw + 8, ahead = la * ap, ax = pad.l + 0.5, ay = Math.round(base) + 0.5, tks = "";
      axis.setAttribute("d", "M" + ax + "," + (pad.t - 4) + "V" + ay + "H" + (Wd - pad.r + 4));
      if (ap < 1) dash(axis, [0, ahead], la); else if (axis.hasAttribute("stroke-dasharray")) { axis.removeAttribute("stroke-dasharray"); axis.removeAttribute("stroke-dashoffset"); axis.style.visibility = ""; }
      for (i = 0; i < tickEls.length; i++) {
        var y = Math.round(yAt(tickEls[i].v)) + 0.5, te = tickEls[i], seen = ahead >= y - pad.t + 4;
        te.l.setAttribute("x1", pad.l); te.l.setAttribute("x2", f1(pad.l + pw * (ap < 1 ? clamp(ap * 2 - 1, 0, 1) : 1))); te.l.setAttribute("y1", y); te.l.setAttribute("y2", y);
        te.t.setAttribute("x", pad.l - 9); te.t.setAttribute("y", y); te.t.style.opacity = seen ? "" : "0";
        if (seen) tks += "M" + (pad.l - 4) + "," + y + "H" + pad.l;
      }
      for (i = 0; i < n; i++) if (ahead >= ph + 4 + pp[i][0] - pad.l) tks += "M" + (Math.round(pp[i][0]) + 0.5) + "," + ay + "v" + (xLab[i] ? 5 : 3);
      tk.setAttribute("d", tks);
      if (ap < 1) { headEl.setAttribute("cx", f1(ahead < ph + 4 ? ax : Math.min(Wd - pad.r, ax + ahead - ph - 4))); headEl.setAttribute("cy", f1(ahead < ph + 4 ? pad.t - 4 + ahead : ay)); }
      gX.style.opacity = ap < 1 ? f2(clamp(ap * 3 - 2, 0, 1)) : "";

      /* the line: revealed up to the pen; the stretch just behind the pen is wet */
      var full = Wd + 10, a = clamp(ha.x, 0, 1), lpn = drawT < 1 ? trap((drawT - AX) / (1 - AX)) : 1;
      var headX = drawT < 1 ? pad.l - 2 + (pw + 12) * lpn : reveal.x, wet0 = 0, wet1 = 0, wo = 0;
      clipRect.setAttribute("width", f2(Math.max(0, headX)));
      clipDim.setAttribute("x", f2(Math.max(0, headX))); clipDim.setAttribute("width", f2(Math.max(0, full - headX)));
      dim.style.opacity = f2(0.75 * a);
      if (drawT < 1 && drawT > AX) {
        var lag = motion.wetMs / motion.drawMs * (0.7 + 0.5 * e);
        wet1 = headX; wet0 = pad.l - 2 + (pw + 12) * trap((drawT - AX - lag) / (1 - AX)); wo = 1;
        headEl.setAttribute("cx", f1(Math.min(headX, pad.l + pw))); headEl.setAttribute("cy", f1(yOn(pp, headX)));
        for (i = 0; i < n; i++) if (!pinged[i] && pp[i][0] <= headX) { pinged[i] = 1; ping(pp[i][0], pp[i][1], true, t); }
      } else if (cometT >= 0) {
        var q = Math.min(1, cometT / 0.862), band = 60 + 50 * e;
        wet1 = pad.l + pw * q + 2; wet0 = cometT < 0.862 ? wet1 - band : wet1 - band * (1 - (cometT - 0.862) / 0.138); wo = 1;
      } else if (wetA > 0) { wet0 = 0; wet1 = full; wo = Math.min(1, wetA * 1.4) * 0.85; }
      clipWet.setAttribute("x", f2(Math.max(0, wet0))); clipWet.setAttribute("width", f2(Math.max(0, wet1 - wet0)));
      wetL.style.opacity = f2(wo * Math.min(1, 0.35 + 0.65 * e));
      rev.style.opacity = f2(0.6 * revA);
      if (n) {
        var shown = drawT >= 1;
        end.setAttribute("cx", f2(pp[n - 1][0])); end.setAttribute("cy", f2(pp[n - 1][1]));
        end.style.opacity = shown ? f2(1 - 0.6 * a) : "0";
        if (drawT >= 1 && cometT < 0) { headEl.setAttribute("cx", f1(pp[n - 1][0])); headEl.setAttribute("cy", f1(pp[n - 1][1])); }
      } else end.style.opacity = "0";

      for (i = 0; i < ringPool.length; i++) {
        var rg = ringPool[i];
        if (rg.t0 < 0) continue;
        var rp = (t - rg.t0) / 640;
        if (rp >= 1) { rg.t0 = -1; rg.el.style.opacity = "0"; continue; }
        if (rp < 0) { rg.el.style.opacity = "0"; continue; }
        rg.el.setAttribute("r", f2(3 + (7 + 6 * e) * (1 - (1 - rp) * (1 - rp))));
        rg.el.style.opacity = f2(0.8 * (1 - rp));
      }

      /* a standing mark, for a value picked outside the chart: a station on the line, framed as selected */
      var ma = clamp(mkA.x, 0, 1);
      if (ma > 0.001 && n > 1) {
        var my = yOn(pp, mk.x);
        markLine.setAttribute("x1", f2(mk.x)); markLine.setAttribute("x2", f2(mk.x)); markLine.setAttribute("y1", f2(my + 5)); markLine.setAttribute("y2", base);
        markBox.setAttribute("transform", "translate(" + f2(mk.x) + "," + f2(my) + ")");
        markAnts.setAttribute("transform", "translate(" + f2(mk.x) + "," + f2(my) + ")");
      }
      markG.style.opacity = f2(ma * (drawT >= 1 ? 1 : 0));

      /* the crosshair: read off on both axes; from the point to the axis stands a dimension line */
      var X = Math.round(cx.x) + 0.5, Y = Math.round(cy.x) + 0.5;
      crossV.setAttribute("x1", X); crossV.setAttribute("x2", X); crossV.setAttribute("y1", pad.t - 4); crossV.setAttribute("y2", ay);
      crossH.setAttribute("x1", pad.l); crossH.setAttribute("x2", Wd - pad.r); crossH.setAttribute("y1", Y); crossH.setAttribute("y2", Y);
      crossV.style.opacity = crossH.style.opacity = f2(a * 0.9);
      dimLine.setAttribute("d", "M" + X + "," + f1(cy.x) + "V" + ay + "M" + (X - 3.5) + "," + f1(cy.x + 3.5) + "l7,-7M" + (X - 3.5) + "," + (ay + 3.5) + "l7,-7");
      dimLine.style.opacity = f2(a);
      probe.setAttribute("cx", f2(cx.x)); probe.setAttribute("cy", f2(cy.x)); probe.style.opacity = f2(a);
      tagX.style.opacity = tagY.style.opacity = tip.style.opacity = f2(a);
      if (a > 0.001) {
        var wx = tagXt.textContent.length * 6.7 + 10, tx = clamp(cx.x, pad.l + wx / 2 - 6, Wd - wx / 2), wy = tagYt.textContent.length * 6.7 + 8;
        tagXr.setAttribute("x", f1(tx - wx / 2)); tagXr.setAttribute("y", ay + 5); tagXr.setAttribute("width", f1(wx)); tagXr.setAttribute("height", 16);
        tagXt.setAttribute("x", f1(tx)); tagXt.setAttribute("y", ay + 16.5);
        tagYr.setAttribute("x", f1(pad.l - 5 - wy)); tagYr.setAttribute("y", f1(Y - 8.5)); tagYr.setAttribute("width", f1(wy)); tagYr.setAttribute("height", 16);
        tagYt.setAttribute("x", pad.l - 9); tagYt.setAttribute("y", f1(Y + 3));
        var px = cx.x + 10 + tipW > Wd - 2 ? cx.x - 10 - tipW : cx.x + 10, py = clamp((cy.x + base) / 2 - tipH / 2, pad.t, Math.max(pad.t, base - tipH - 6));
        tip.style.transform = "translate3d(" + f1(px) + "px," + f1(py) + "px,0)";
      }
    }
    function plotTick(dt, t) {
      var busy = false, i, was = moved;
      moved = false;
      if (drawT < 1 && Wd) {
        drawT = motion.reduced ? 1 : Math.min(1, drawT + dt * 1000 / motion.drawMs); busy = true;
        if (drawT >= 1) reveal.jump(Wd + 10);
      }
      for (i = 0; i < ys.length; i++) {
        var s = ys[i];
        if (s.want != null) { if (t >= s.due) { s.t = s.want; s.want = null; } else { busy = true; moved = true; } }
        if (s.step(dt)) { busy = true; moved = true; s.live = true; }
        else if (s.live) {                                   // this vertex has come to rest: a locator, if it travelled
          s.live = false;
          if (s.ring && drawT >= 1 && Wd) ping(xAt(i), yAt(s.x), true, t);
          s.ring = false;
        }
      }
      if (lo.step(dt)) busy = true;
      if (hi.step(dt)) busy = true;
      if (hover && hi_i > -1 && ys[hi_i]) { cx.t = xAt(hi_i); cy.t = yAt(ys[hi_i].x); busy = true; }
      if (mkI > -1) mk.t = xAt(mkI);
      if (cometT >= 0) {
        var prev = cometT;
        cometT += dt * 1000 / cometMs; busy = true;
        if (prev < 0.862 && cometT >= 0.862) {                // the pen has reached the last point
          var n = ys.length;
          if (n && Wd) { ping(xAt(n - 1), yAt(ys[n - 1].x), true, t); ping(xAt(n - 1), yAt(ys[n - 1].x), true, t + 150); }
          if (cometCb) { var f = cometCb; cometCb = null; f(); }
        }
        if (cometT >= 1) cometT = -1;
      }
      if (revA > 0) { if (t > revHold && !moved) revA = Math.max(0, revA - dt / 0.9); busy = true; }
      if (wetA > 0) { if (!moved) wetA = Math.max(0, wetA - dt * 1000 / motion.dryMs); busy = true; }
      var sp = [cx, cy, reveal, ha, mk, mkA];
      for (i = 0; i < sp.length; i++) if (sp[i].step(dt)) busy = true;
      if (clicked(cx) && hover) ping(cx.x, cy.t, true, t);    // the probe has latched onto a point
      if (clicked(mk) && mkA.t > 0 && drawT >= 1) ping(mk.x, yAt(ys[mkI] ? ys[mkI].x : 0), false, t);
      for (i = 0; i < ringPool.length; i++) if (ringPool[i].t0 >= 0) busy = true;
      paint(t);
      return busy;
    }
    function point(e) {
      var n = ys.length;
      if (n < 1 || !Wd) return;
      var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * (Wd / (r.width || 1));
      var i = clamp(Math.round((x - pad.l) / Math.max(1, Wd - pad.l - pad.r) * (n - 1)), 0, n - 1);
      var entering = !hover;
      hover = true; ha.t = 1;
      if (i !== hi_i || entering) {
        hi_i = i;
        tagXt.textContent = o.labels && o.labels[i] != null ? String(o.labels[i]) : String(i + 1);
        tagYt.textContent = compact(data[i], o);
        tipNum.set(data[i], { immediate: entering });
        tipW = tip.offsetWidth; tipH = tip.offsetHeight;
      }
      cx.t = xAt(i); cy.t = yAt(ys[i].x);
      if (entering) { cx.jump(cx.t); cy.jump(cy.t); }
      if (drawT >= 1) reveal.t = cx.t;
      run(plotTick);
    }
    function leave() { hover = false; ha.t = 0; reveal.t = Wd + 10; run(plotTick); }
    svg.addEventListener("pointermove", point);
    svg.addEventListener("pointerdown", point);
    svg.addEventListener("pointerleave", leave);
    svg.addEventListener("pointercancel", leave);

    function layout() {
      var w = el.clientWidth;
      if (!w) return;
      Wd = w;
      svg.setAttribute("viewBox", "0 0 " + Wd + " " + Ht);
      xLabels();
      if (drawT >= 1 && !hover) reveal.jump(Wd + 10);
      if (mkI > -1) mk.jump(xAt(mkI));
      if (!started) { started = true; if (drawT >= 1) reveal.jump(Wd + 10); }
      paint(now()); run(plotTick);
    }
    /* same length: every vertex goes on its own stiff spring, each a beat after its neighbour.
       With a new format the plot is another drawing: the scale jumps and the pen takes the line again. */
    function set(d, labels, f) {
      d = (d || []).slice();
      if (labels) o.labels = labels;
      var t = now(), same = d.length === ys.length && ys.length > 0, redraw = false, e = en();
      /* what was drawn stays as a dashed past revision, taken at the start of a gesture */
      if (o.revision && ys.length > 1 && Wd && drawT >= 1 && e > 0) {
        if (t - lastSet > 240 || revA <= 0) rev.setAttribute("d", line.getAttribute("d") || "");
        revA = 1; revHold = t + 520;
      }
      lastSet = t;
      if (f) {
        if (f.domain !== undefined) o.domain = f.domain;
        if (f.prefix != null) o.prefix = f.prefix;
        if (f.suffix != null) o.suffix = f.suffix;
        if (f.label != null) o.label = f.label;
        tipNum.format({ prefix: o.prefix, suffix: o.suffix });
        fresh = true; redraw = same;
      }
      data = d;
      if (same && !redraw) {
        var st = Math.min(16, 460 / d.length) * Math.min(1, e + 0.25), big = 0, span = (sc.hi - sc.lo) || 1, ph = Ht - pad.t - pad.b;
        d.forEach(function (v, i) {
          var px = Math.abs(v - (ys[i].want != null ? ys[i].want : ys[i].t)) / span * ph;
          if (px > big) big = px;
          ys[i].want = v; ys[i].due = t + i * st; ys[i].ring = px > 2 && t - lastSet0 > 240;
        });
        if (big < 1.5 && !moved) revA = 0;                                           // nothing to compare: no ghost
        if (big > 0.5) wetA = 1;
        retarget(false);
        if (labels) xLabels();
      } else if (same) {
        d.forEach(function (v, i) { ys[i].jump(v); ys[i].want = null; });
        retarget(true);
        xLabels();
        if (drawT >= 1 && !motion.reduced && Wd) { drawT = AX; pinged = []; }
      } else {
        ys = d.map(function (v) { var s = new Spring(v, S.plot, 1e-4); s.want = null; s.due = 0; return s; });
        retarget(true);
        hi_i = -1; revA = 0;
        xLabels(); paint(t);
      }
      lastSet0 = t;
      describe();
      if (hover && hi_i > -1 && d[hi_i] != null) { tipNum.set(d[hi_i]); tagYt.textContent = compact(d[hi_i], o); }
      run(plotTick);
    }
    var lastSet0 = -1e9;
    function replay() { if (motion.reduced) return; drawT = 0; pinged = []; cometT = -1; revA = 0; wetA = 0; if (core.shown) core.follow(headEl); run(plotTick); }
    /* one pen pass down the line; done is called the moment it lands on the last point */
    function fire(ms, done) {
      if (motion.reduced || !Wd || drawT < 1 || en() <= 0) { if (done) done(); return; }
      if (cometCb) { var f = cometCb; cometCb = null; f(); }
      cometT = 0; cometMs = ms || motion.cometMs; cometCb = done || null; run(plotTick);
    }
    function mark(i) {
      if (i == null || i < 0) { mkI = -1; mkA.t = 0; crawl(markAnts, false); run(plotTick); return; }
      var firstTime = mkI < 0;
      mkI = clamp(i, 0, Math.max(0, ys.length - 1)); mkA.t = 1;
      if (firstTime && Wd) mk.jump(xAt(mkI));
      crawl(markAnts, true, 1);
      run(plotTick);
    }

    var ro = null;
    set(data);
    if (W.ResizeObserver) { ro = new ResizeObserver(layout); ro.observe(el); }
    layout();
    if (o.comet && o.pulse) timer = W.setInterval(function () { if (!D.hidden && cometT < 0) fire(); }, motion.cometEvery);

    return { el: el, set: set, replay: replay, fire: fire, mark: mark, destroy: function () { if (ro) ro.disconnect(); W.clearInterval(timer); crawl(markAnts, false); } };
  }

  /* ───────────── icons: small drawings on a 24 grid; one part of each is live and keeps being drawn (bundle.css) ───────────── */

  var ICONS = {
    surface: '<path d="M7 5h10M19 7v10M17 19H7M5 17V7"/><path d="M3.5 5h3M5 3.5v3M17.5 5h3M19 3.5v3M17.5 19h3M19 17.5v3M3.5 19h3M5 17.5v3"/><rect class="bp-i-live bp-i-ants" x="8.5" y="8.5" width="7" height="7"/>',
    text: '<path d="M5 7h14M5 12h10"/><path class="bp-i-type" d="M5 17h8"/><circle class="bp-i-live bp-i-caret" cx="14.5" cy="17" r="1.4"/>',
    number: '<path d="M4 17.5h16M4 15v5M20 15v5M2.8 18.7l2.4-2.4M18.8 18.7l2.4-2.4"/><path class="bp-i-live bp-i-digit" d="M7.5 6.2 9.5 4.5V11.5M13 4.5h4.5L14.6 11.5"/>',
    button: '<path d="M5.5 8h13v8h-13z"/><path d="M3 8h2.5M5.5 5.5V8M18.5 5.5V8M18.5 8H21M3 16h2.5M5.5 16v2.5M18.5 16v2.5M18.5 16H21"/><path class="bp-i-live bp-i-hatch" d="M10.5 8 8 12M14.5 8l-5 8M18.5 8l-5 8M18.5 14.4 17.5 16"/>',
    slider: '<path d="M3 9.5h18M3 9.5v3.5M7.5 9.5v2M12 9.5v3.5M16.5 9.5v2M21 9.5v3.5"/><path class="bp-i-live bp-i-jaw" d="M9 5.5v12l2.4-2.4V11.5H14v-6z"/>',
    chart: '<path d="M4.5 4v15.5H20M4.5 8H3M4.5 13H3M9 19.5V21M15 19.5V21"/><path class="bp-i-live bp-i-line" d="M7 15.5l4-5 3 2.5L19 7"/><circle class="bp-i-live bp-i-ring" cx="19" cy="7" r="2.2"/>',
    spark: '<circle cx="12" cy="12" r="4"/><path class="bp-i-spark" d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/><circle class="bp-i-live bp-i-core" cx="12" cy="12" r="1.2"/>'
  };
  function icon(name) {
    var s = sv("svg", { "class": "bp-icon bp-icon--" + name, viewBox: "0 0 24 24", "aria-hidden": "true" });
    s.innerHTML = ICONS[name] || "";
    return s;
  }

  /* ───────────── declarative mount: data-bp="number" data-value="48250.8" ───────────── */

  var kinds = { surface: Surface, text: Text, number: NumberView, button: Button, tabs: Tabs, slider: Slider, chart: LineChart };
  function mount(root) {
    var out = [], els = (root || D).querySelectorAll("[data-bp]");
    for (var i = 0; i < els.length; i++) {
      var el = els[i], make = kinds[el.getAttribute("data-bp")];
      if (!make || el.__blueprint) continue;
      var o = {}, ds = el.dataset;
      for (var k in ds) {
        if (k === "bp" || k === "bpLive" || k === "bpRule") continue;
        try { o[k] = JSON.parse(ds[k]); } catch (err) { o[k] = ds[k]; }
      }
      el.__blueprint = make(el, o);
      out.push(el.__blueprint);
    }
    return out;
  }

  D.documentElement.style.setProperty("--bp-e", f2(motion.energy));

  W.Blueprint = {
    version: "1.0.0",
    Surface: Surface, Text: Text, Number: NumberView, Button: Button, Tabs: Tabs, Slider: Slider, LineChart: LineChart,
    mount: mount, icon: icon, bus: bus, core: core, light: light, motion: motion, setEnergy: setEnergy, Spring: Spring, Detent: Detent,
    /* for tests: how many tasks are in the frame loop right now, and which */
    _stats: function () { return { tasks: tasks.length, names: tasks.map(function (f) { return f.name || "?"; }), ants: ants.length }; }
  };
})();
