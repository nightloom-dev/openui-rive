/* @ds-bundle: {"format":4,"namespace":"Atelier","components":[{"name":"Surface"},{"name":"Text"},{"name":"Number"},{"name":"Button"},{"name":"Slider"},{"name":"LineChart"}]} */
(function () {
  "use strict";

  var W = window, D = document;
  var SVG_NS = "http://www.w3.org/2000/svg";
  var uid = 0;

  /* ───────────── motion: one set of numbers for the whole system ─────────────
     Every object has its own material. A material is a spring: stiffness k, damping c.
     motion.energy scales how alive everything is: 0 is calm (no bounce, no bend), 1 is the design, up to 1.6. */

  var mq = W.matchMedia ? W.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var motion = {
    reduced: !!(mq && mq.matches),
    energy: 1,
    springs: {
      ui:         { k: 380, c: 30 },   // crosshair, fades: settles without a visible overshoot
      paper:      { k: 150, c: 13 },   // Surface: a card pushed by an impulse, heavy
      sway:       { k: 95,  c: 8 },    // Surface: tilt from a passing cursor
      lag:        { k: 70,  c: 9 },    // Surface: content follows its card late
      key:        { k: 300, c: 12 },   // Button: travel toward the cursor
      keycap:     { k: 460, c: 11 },   // Button: squash on press, rebound on release
      liquidLead: { k: 300, c: 24 },   // Tabs: leading edge of the blob
      liquidTail: { k: 70,  c: 10 },   // Tabs: trailing edge, late and overshooting
      num:        { k: 240, c: 15 },   // Number: a digit wheel; higher places are heavier
      snap:       { k: 600, c: 24 },   // Slider: thumb into its detent
      string:     { k: 640, c: 6.5 },  // Slider: the track rings after release
      reed:       { k: 300, c: 8 },    // Slider: tick marks
      trail:      { k: 120, c: 14 },   // Slider: value bubble position
      pendulum:   { k: 110, c: 5.5 },  // Slider: value bubble angle
      ribbon:     { k: 120, c: 8 },    // LineChart: every point of the line
      core:       { k: 95,  c: 13 }    // the generation core
    },
    lightPeriod: 15000, // ms, one loop of the light source
    sheenPeriod: 7000,  // ms, silk sheen on the primary button (CSS)
    drawMs: 900,        // line chart draws in, left to right
    cometMs: 1100,      // an impulse runs the length of the line
    cometEvery: 2600,   // ms between impulses when the chart runs them by itself
    coolMs: 1200,       // delta chip cools from tint to neutral (CSS)
    staggerMs: 28,      // per digit, from the lowest
    waveSpeed: 1100     // px per second: how fast an impulse reaches the other cards
  };

  function assign(a, b) { if (b) for (var k in b) if (b[k] !== undefined) a[k] = b[k]; return a; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mod(n, m) { return ((n % m) + m) % m; }
  function h(tag, cls, text) { var e = D.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function sv(tag, attrs) { var e = D.createElementNS(SVG_NS, tag); if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function now() { return W.performance ? performance.now() : Date.now(); }
  function en() { return motion.reduced ? 0 : motion.energy; }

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

  /* ───────────── the pointer: position and speed, shared by every object ───────────── */

  var ptr = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0, inside: false, touch: false };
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
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = t; ptr.inside = true; ptr.touch = e.pointerType === "touch";
    if (sceneFns.length) run(sceneTick);
  }, { passive: true });
  D.documentElement.addEventListener("pointerleave", function () { ptr.inside = false; });

  /* ───────────── the energy bus: every event is an impulse with a place and a power ─────────────
     kind: "ui" (a press, a release), "data" (a value changed), "stream" (the model is writing).
     pulse: true runs light around the contour of the card the impulse was born in. */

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

  /* ───────────── light: one source, top-left, slowly drifting ───────────── */

  var light = {
    period: motion.lightPeriod,
    step: 480,
    _id: 0,
    at: function (ms) {
      var a = (ms % this.period) / this.period * Math.PI * 2;
      return { lx: 24 + 10 * Math.sin(a), ly: 10 + 6 * Math.cos(a), sx: 3 - 2.2 * Math.sin(a), sy: 3 - 1.4 * Math.cos(a) };
    },
    apply: function (ms) {
      var p = this.at(ms), s = D.documentElement.style;
      s.setProperty("--at-lx", p.lx.toFixed(2));
      s.setProperty("--at-ly", p.ly.toFixed(2));
      s.setProperty("--at-sx", p.sx.toFixed(2));
      s.setProperty("--at-sy", p.sy.toFixed(2));
    },
    start: function () {
      this.stop();
      if (motion.reduced) { this.apply(0); return; }
      var self = this;
      self.apply(now() + self.step);
      self._id = W.setInterval(function () { if (!D.hidden) self.apply(now() + self.step); }, self.step);
    },
    stop: function () { if (this._id) { W.clearInterval(this._id); this._id = 0; } }
  };

  if (mq) {
    var onMq = function (e) { motion.reduced = !!e.matches; light.start(); if (sceneFns.length) run(sceneTick); };
    if (mq.addEventListener) mq.addEventListener("change", onMq); else if (mq.addListener) mq.addListener(onMq);
  }
  light.start();

  function setEnergy(v) {
    motion.energy = clamp(+v || 0, 0, 1.6);
    D.documentElement.classList.toggle("at-calm", motion.energy < 0.05);
    if (sceneFns.length) run(sceneTick);
  }

  /* ───────────── the field: a grid of micro-dots on the backdrop that bends around the cursor
     and carries every impulse of the bus as a ring ───────────── */

  function rgbOf(el, name) {
    var p = h("i"); p.style.cssText = "position:absolute;width:0;height:0;color:var(" + name + ")";
    el.appendChild(p);
    var m = W.getComputedStyle(p).color.match(/[\d.]+/g);
    p.remove();
    return m ? "rgb(" + m[0] + "," + m[1] + "," + m[2] + ")" : "rgb(23,22,15)";
  }

  function Field(host, o) {
    o = assign({ pitch: 22, fixed: false }, o);
    var cv = h("canvas", "at-field" + (o.fixed ? " at-field--fixed" : ""));
    cv.setAttribute("aria-hidden", "true");
    host.insertBefore(cv, host.firstChild);
    var ctx = cv.getContext && cv.getContext("2d");
    if (!ctx) return null;
    var ink = rgbOf(host, "--ink"), acc = rgbOf(host, "--accent");
    var w = 0, hh = 0, dpr = 1, ripples = [], cs = 0, lastDraw = -1e9, dirty = true;

    function size() {
      dpr = Math.min(2, W.devicePixelRatio || 1);
      w = o.fixed ? W.innerWidth : host.clientWidth;
      hh = o.fixed ? W.innerHeight : host.clientHeight;
      cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(hh * dpr));
      if (!o.fixed) { cv.style.width = w + "px"; cv.style.height = hh + "px"; }
      dirty = true;
    }
    bus.on(function (ev) {
      ripples.push({ x: ev.px, y: ev.py, t0: ev.t, p: ev.power, a: ev.kind !== "ui" });
      if (ripples.length > 18) ripples.shift();
    });

    function draw(dt, t) {
      if (!w || !hh) return;
      var e = en();
      var want = ptr.inside && !ptr.touch && t - ptr.t < 2500 ? 1 : 0;
      cs += (want - cs) * Math.min(1, dt * 6);
      var active = ripples.length > 0 || cs > 0.02;
      if (!dirty && !active && (e <= 0 || t - lastDraw < 66)) return; // idle breathing runs at 15 fps
      lastDraw = t; dirty = false;

      var cxo = 0, cyo = 0;
      if (!o.fixed) { var hr = host.getBoundingClientRect(); cxo = hr.left; cyo = hr.top; }
      var P = o.pitch, R = 150, R2 = R * R;
      var x0 = o.fixed ? P / 2 - mod(W.scrollX, P) - P : P / 2, y0 = o.fixed ? P / 2 - mod(W.scrollY, P) - P : P / 2;
      var cols = Math.ceil(w / P) + 2, rows = Math.ceil(hh / P) + 2;
      var mx = ptr.x - cxo, my = ptr.y - cyo;
      var svx = clamp(ptr.vx * 0.012, -14, 14), svy = clamp(ptr.vy * 0.012, -14, 14);

      var rp = [], i, j, q;
      for (i = ripples.length - 1; i >= 0; i--) {
        var age = (t - ripples[i].t0) / 1000;
        if (age > 1.7) { ripples.splice(i, 1); continue; }
        if (age < 0) continue;
        rp.push({ x: ripples[i].x - W.scrollX - cxo, y: ripples[i].y - W.scrollY - cyo, r: 36 + 560 * age, a: ripples[i].p * Math.pow(1 - age / 1.7, 2), acc: ripples[i].a });
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, hh);
      ctx.fillStyle = ink;
      var hot = [];
      for (j = 0; j < rows; j++) {
        var by = y0 + j * P;
        for (i = 0; i < cols; i++) {
          var bx = x0 + i * P, dx = 0, dy = 0, g = 0, ga = 0, ux, uy, d;
          if (e > 0) {
            dy += Math.sin(t * 0.0011 + bx * 0.021 + by * 0.013) * 0.9 * e;
            g += 0.1 * Math.sin(t * 0.0007 - (bx + by) * 0.006);
          }
          if (cs > 0.01) {
            ux = bx - mx; uy = by - my; d = ux * ux + uy * uy;
            if (d < R2) {
              d = Math.sqrt(d) || 1;
              var f = 1 - d / R; f *= f;
              var push = 11 * e * f * cs;
              dx += ux / d * push + svx * f * e * cs; dy += uy / d * push + svy * f * e * cs;
              g += f * 0.75 * cs;
            }
          }
          for (q = 0; q < rp.length; q++) {
            ux = bx - rp[q].x; uy = by - rp[q].y; d = Math.sqrt(ux * ux + uy * uy) || 1;
            var band = d - rp[q].r;
            if (band > -110 && band < 110) {
              var s = Math.exp(-band * band / 4200) * rp[q].a;
              dx += ux / d * s * 10 * e; dy += uy / d * s * 10 * e;
              if (rp[q].acc) ga += s * 1.2; else g += s * 0.9;
            }
          }
          var al = 0.2 + 0.5 * clamp(g, -0.6, 1), sz = 1.5 + 1.7 * clamp(g, 0, 1), X = bx + dx, Y = by + dy;
          if (ga > 0.04) hot.push(X, Y, Math.min(1, ga));
          ctx.globalAlpha = al;
          if (sz < 1.7) ctx.fillRect(X - sz / 2, Y - sz / 2, sz, sz);
          else { ctx.beginPath(); ctx.arc(X, Y, sz / 2, 0, 6.2832); ctx.fill(); }
        }
      }
      if (hot.length) {
        ctx.fillStyle = acc;
        for (i = 0; i < hot.length; i += 3) {
          ctx.globalAlpha = 0.15 + 0.75 * hot[i + 2];
          ctx.beginPath(); ctx.arc(hot[i], hot[i + 1], 0.9 + 1.5 * hot[i + 2], 0, 6.2832); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    /* a tap or a click on the bare backdrop drops a ring into the field */
    host.addEventListener("pointerdown", function (e) { if (e.target === host) bus.emit({ x: e.clientX, y: e.clientY, power: 0.3, kind: "ui", quiet: true }); });
    size();
    if (W.ResizeObserver && !o.fixed) new ResizeObserver(size).observe(host);
    W.addEventListener("resize", size);
    if (o.fixed) W.addEventListener("scroll", function () { dirty = true; if (motion.reduced) draw(0, now()); }, { passive: true });
    if (motion.reduced) draw(0, now()); else scene(draw);
    return { el: cv, redraw: function () { dirty = true; if (motion.reduced) draw(0, now()); } };
  }

  /* ───────────── the generation core: one body that travels to wherever the model is writing ───────────── */

  var core = (function () {
    var el = null, S = motion.springs;
    var x = new Spring(0, S.core, 0.2), y = new Spring(0, S.core, 0.2), a = new Spring(0, S.ui, 0.004);
    var target = null, off = { x: 0, y: 0 }, shown = false, lastX = 0, lastY = 0, waiters = [];
    function ensure() {
      if (el) return;
      el = h("div", "at-core"); el.setAttribute("aria-hidden", "true"); el.appendChild(h("i"));
      D.body.appendChild(el);
    }
    function tick(dt, t) {
      if (target) {
        if (!target.isConnected) target = null;
        else { var r = target.getBoundingClientRect(); x.t = r.left + r.width / 2 + off.x; y.t = r.top + r.height / 2 + off.y; }
      }
      var m1 = x.step(dt), m2 = y.step(dt), m3 = a.step(dt);
      var sp = Math.sqrt(x.v * x.v + y.v * y.v), st = clamp(sp / 1500, 0, 0.9) * en();
      el.style.opacity = clamp(a.x, 0, 1).toFixed(3);
      el.style.transform = "translate3d(" + x.x.toFixed(1) + "px," + y.x.toFixed(1) + "px,0) rotate(" + Math.atan2(y.v, x.v).toFixed(3) + "rad) scale(" + (1 + st).toFixed(3) + "," + (1 - st * 0.45).toFixed(3) + ")";
      var dx = x.x - lastX, dy = y.x - lastY;
      if (shown && dx * dx + dy * dy > 90 * 90) { lastX = x.x; lastY = y.x; bus.emit({ x: x.x, y: y.x, power: 0.16, kind: "stream", quiet: true }); }
      var near = Math.abs(x.x - x.t) < 30 && Math.abs(y.x - y.t) < 30; // arrived: it may still be settling
      for (var i = waiters.length - 1; i >= 0; i--) if (near || t > waiters[i].until) waiters.splice(i, 1)[0].done();
      return m1 || m2 || m3 || !!target || waiters.length > 0;
    }
    function arrive(ms) {
      return new Promise(function (done) {
        if (motion.reduced) { done(); return; }
        waiters.push({ done: done, until: now() + (ms || 1400) }); run(tick);
      });
    }
    return {
      show: function (at) { ensure(); if (at) { x.jump(at.x); y.jump(at.y); lastX = at.x; lastY = at.y; } shown = true; a.t = 1; run(tick); },
      hide: function () { if (!el) return; shown = false; target = null; a.t = 0; run(tick); },
      to: function (px, py) { ensure(); target = null; x.t = px; y.t = py; run(tick); return arrive(); },
      follow: function (node, ox, oy) { ensure(); target = node; off = { x: ox || 0, y: oy || 0 }; run(tick); return arrive(); },
      beat: function (power) {
        if (!el || !shown || motion.reduced) return;
        bus.emit({ x: x.x, y: y.x, power: power || 0.2, kind: "stream", quiet: true });
        el.classList.remove("is-beat"); void el.offsetWidth; el.classList.add("is-beat");
      },
      get x() { return x.x; },
      get y() { return y.x; }
    };
  })();

  /* ───────────── Surface: heavy paper ───────────── */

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
      var dx = r.left + r.width / 2 - ev.x, dy = r.top + r.height / 2 - ev.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      var s = pw / (1 + d / 320) * 260 * e;
      if (s < 4) continue;
      c.kick(dx / d * s, dy / d * s, ev.t + d / motion.waveSpeed * 1000);
    }
  });

  function cardPhysics(el) {
    var S = motion.springs;
    var kx = new Spring(0, S.paper, 0.02), ky = new Spring(0, S.paper, 0.02);
    var rx = new Spring(0, S.sway, 0.004), ry = new Spring(0, S.sway, 0.004);
    var lx = new Spring(0, S.lag, 0.02), ly = new Spring(0, S.lag, 0.02);
    var over = false, queue = [], pulse = null, orbit = false, born = null, lagOn = false, layer = false;

    function tick(dt, t) {
      var busy = false, e = en(), i;
      for (i = queue.length - 1; i >= 0; i--) if (t >= queue[i].at) { kx.v += queue[i].vx; ky.v += queue[i].vy; queue.splice(i, 1); }
      if (queue.length) busy = true;
      if (over && e > 0) { ry.t = clamp(ptr.vx * 0.0022, -2.6, 2.6) * e; rx.t = clamp(-ptr.vy * 0.0022, -2.6, 2.6) * e; busy = true; }
      else { rx.t = 0; ry.t = 0; }
      lx.t = kx.x; ly.t = ky.x;
      var sp = [kx, ky, rx, ry, lx, ly];
      for (i = 0; i < sp.length; i++) if (sp[i].step(dt)) busy = true;

      var sc = 1;
      if (born) {
        var m = born.s.step(dt);
        born.o = Math.min(1, born.o + dt * 5);
        sc = born.s.x;
        el.style.opacity = born.o.toFixed(3);
        if (!m && born.o >= 1) { born = null; sc = 1; el.style.opacity = ""; el.style.transformOrigin = ""; } else busy = true;
      }
      var still = Math.abs(kx.x) < 0.03 && Math.abs(ky.x) < 0.03 && Math.abs(rx.x) < 0.006 && Math.abs(ry.x) < 0.006 && sc === 1;
      if (still === layer) { layer = !still; el.style.willChange = layer ? "transform" : ""; }
      el.style.transform = still ? "" : "perspective(900px) translate3d(" + kx.x.toFixed(2) + "px," + ky.x.toFixed(2) + "px,0) rotateX(" + rx.x.toFixed(3) + "deg) rotateY(" + ry.x.toFixed(3) + "deg) scale(" + sc.toFixed(4) + ")";

      var ax = lx.x - kx.x, ay = ly.x - ky.x;
      if (Math.abs(ax) > 0.06 || Math.abs(ay) > 0.06) {
        if (!lagOn) { lagOn = true; el.setAttribute("data-at-lag", ""); }
        el.style.setProperty("--at-lagx", ax.toFixed(2)); el.style.setProperty("--at-lagy", ay.toFixed(2));
      } else if (lagOn) { lagOn = false; el.removeAttribute("data-at-lag"); el.style.removeProperty("--at-lagx"); el.style.removeProperty("--at-lagy"); }

      if (pulse) {
        var p = (t - pulse.t0) / pulse.ms;
        if (p >= 1 && orbit) { pulse.t0 = t; p = 0; }
        if (p >= 1) { pulse = null; el.style.removeProperty("--at-pulse-bg"); el.style.removeProperty("--at-pulse-a"); }
        else {
          var ease = orbit ? p : 1 - Math.pow(1 - p, 2.2), al = orbit ? 1 : Math.pow(1 - p, 0.7);
          el.style.setProperty("--at-pulse-bg", "conic-gradient(from " + (pulse.a0 + ease * 360).toFixed(1) + "deg, transparent 0deg, transparent 292deg, color-mix(in srgb, var(--accent) " + Math.round(al * 100) + "%, transparent) 354deg, transparent 360deg)");
          el.style.setProperty("--at-pulse-a", (orbit ? 0.5 : Math.sin(Math.PI * p)).toFixed(3));
          busy = true;
        }
      }
      return busy;
    }

    var c = {
      el: el,
      kick: function (vx, vy, at) { queue.push({ vx: vx, vy: vy, at: at || 0 }); run(tick); },
      pulse: function (ev) {
        if (motion.reduced || orbit) return;
        var r = el.getBoundingClientRect(), a0 = 0;
        if (ev && ev.x != null) a0 = Math.atan2(ev.y - (r.top + r.height / 2), ev.x - (r.left + r.width / 2)) * 180 / Math.PI + 90 - 354;
        pulse = { t0: now(), ms: 900, a0: a0 }; run(tick);
      },
      streaming: function (on) {
        if (motion.reduced) return;
        orbit = !!on;
        if (on) { pulse = { t0: now(), ms: 1300, a0: -90 }; run(tick); }
        else if (pulse) { pulse.ms = 500; pulse.t0 = now() - 150; }
        el.classList.toggle("is-streaming", orbit);
      },
      hide: function () { born = null; el.style.opacity = "0"; el.classList.remove("is-born"); },
      birth: function (origin) {
        el.classList.remove("is-born");
        if (motion.reduced) { el.style.opacity = ""; return; }
        var r = el.getBoundingClientRect();
        el.style.transformOrigin = (origin ? clamp((origin.x - r.left) / r.width * 100, 0, 100) : 50).toFixed(1) + "% " + (origin ? clamp((origin.y - r.top) / r.height * 100, 0, 100) : 50).toFixed(1) + "%";
        born = { s: new Spring(0.6, { k: 210, c: 15 }, 0.002), o: 0 }; born.s.t = 1;
        void el.offsetWidth; el.classList.add("is-born");
        W.setTimeout(function () { el.classList.remove("is-born"); }, 1300);
        run(tick);
      },
      patch: function () { emitFrom(el, { power: 0.5, kind: "data", pulse: true }); }
    };
    el.addEventListener("pointerenter", function (e) { if (e.pointerType !== "touch") { over = true; run(tick); } });
    el.addEventListener("pointerleave", function () { over = false; run(tick); });
    cards.push(c);
    return c;
  }

  function Surface(el, o) {
    o = assign({ level: "card", glint: true, physics: true, field: true }, o);
    if (o.level === "backdrop") {
      el.classList.add("at-backdrop");
      return { el: el, field: o.field ? Field(el, { fixed: o.field === "viewport" }) : null };
    }
    if (o.level === "inset") { el.classList.add("at-inset"); return { el: el }; }
    el.classList.add("at-card");
    if (o.glint) {
      var fade = 0;
      var place = function (e) {
        var r = el.getBoundingClientRect();
        el.style.setProperty("--at-mx", (e.clientX - r.left).toFixed(1) + "px");
        el.style.setProperty("--at-my", (e.clientY - r.top).toFixed(1) + "px");
        W.clearTimeout(fade);
        el.classList.add("is-hover");
      };
      var release = function (e) {
        if (e.pointerType !== "touch") return;
        W.clearTimeout(fade);
        fade = W.setTimeout(function () { el.classList.remove("is-hover"); }, 600);
      };
      el.addEventListener("pointermove", function (e) { if (e.pointerType !== "touch") place(e); });
      el.addEventListener("pointerdown", function (e) { if (e.pointerType === "touch") place(e); });
      el.addEventListener("pointerup", release);
      el.addEventListener("pointercancel", release);
      el.addEventListener("pointerleave", function (e) { if (e.pointerType !== "touch") el.classList.remove("is-hover"); });
    }
    return o.physics ? cardPhysics(el) : { el: el };
  }

  /* ───────────── Text ───────────── */

  function Text(el, o) {
    o = assign({ style: "", tone: "ink", reveal: false, live: false }, o);
    el.classList.add("at-text");
    if (o.style) el.classList.add("text-" + o.style);
    if (o.tone && o.tone !== "ink") el.classList.add("at-text--" + o.tone);
    if (o.text != null) el.textContent = o.text;
    var original = null, timer = 0, st = 0, liveEl = null;

    function restore() {
      W.clearTimeout(timer); W.clearTimeout(st);
      el.removeAttribute("aria-busy");
      if (original !== null) { el.textContent = original; original = null; if (liveEl) el.insertBefore(liveEl, el.firstChild); }
    }
    function reveal() {
      restore();
      if (motion.reduced || el.children.length > (liveEl ? 1 : 0)) return;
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
      lines.forEach(function (ws, i) { var l = h("span", "at-line", ws.join(" ")); l.style.setProperty("--i", i); el.appendChild(l); });
      timer = W.setTimeout(restore, 760 + lines.length * 70);
    }
    /* the text arrives token by token, the way a model writes it; the core rides the last token */
    function stream(text, opt) {
      opt = assign({ rate: 15, core: true }, opt);
      restore();
      return new Promise(function (done) {
        if (motion.reduced) { el.textContent = text; if (liveEl) el.insertBefore(liveEl, el.firstChild); done(); return; }
        var parts = text.split(/(\s+)/).filter(Boolean), i = 0, n = 0, tail = h("span", "at-tail");
        original = text;
        el.textContent = ""; el.appendChild(tail); el.setAttribute("aria-busy", "true");
        if (opt.core) core.follow(tail, 6, 0);
        (function next() {
          if (i >= parts.length) { st = W.setTimeout(function () { restore(); }, 460); done(); return; }
          var p = parts[i++], space = /^\s+$/.test(p);
          if (space) el.insertBefore(D.createTextNode(" "), tail);
          else { el.insertBefore(h("span", "at-token", p), tail); if (opt.core && n++ % 5 === 0) core.beat(0.1); }
          st = W.setTimeout(next, space ? 0 : 1000 / opt.rate * (0.55 + Math.random() * 0.9));
        })();
      });
    }
    function setLive(on) {
      if (on && !liveEl) {
        liveEl = h("span", "at-live"); liveEl.setAttribute("aria-hidden", "true");
        for (var i = 0; i < 4; i++) liveEl.appendChild(h("i"));
        el.insertBefore(liveEl, el.firstChild);
      } else if (!on && liveEl) { liveEl.remove(); liveEl = null; }
    }
    if (o.live) setLive(true);
    if (o.reveal) reveal();
    return { el: el, reveal: reveal, stream: stream, setLive: setLive, set: function (t) { restore(); el.textContent = t; if (liveEl) el.insertBefore(liveEl, el.firstChild); } };
  }

  /* ───────────── Number: mechanics ───────────── */

  var ARROW = '<svg viewBox="0 0 8 8" aria-hidden="true"><path d="M4 .8 7.6 7H.4z"/></svg>';

  function NumberView(el, o) {
    o = assign({ value: 0, decimals: 0, prefix: "", suffix: "", unit: "", group: ",", point: ".", style: "", intro: false, delta: null, deltaDecimals: 1, deltaSuffix: "%", emit: true, flash: true }, o);
    el.classList.add("at-num");
    if (o.style) el.classList.add("number-" + o.style);
    el.textContent = "";
    el.setAttribute("role", "img");

    var signEl = h("span", "at-num__affix"), preEl = h("span", "at-num__affix", o.prefix), intEl = h("span", "at-num__int");
    var fracEl = h("span", "at-num__frac"), sufEl = h("span", "at-num__affix", o.suffix), unitEl = h("span", "at-num__unit", o.unit);
    var valEl = h("span", "at-num__value");
    valEl.appendChild(signEl); valEl.appendChild(preEl); valEl.appendChild(intEl);
    if (o.decimals > 0) valEl.appendChild(fracEl);
    valEl.appendChild(sufEl); valEl.appendChild(unitEl);
    el.appendChild(valEl);

    var intCols = [], fracCols = [], value = 0, chip = null, delta = null, lastEmit = 0;
    var thump = new Spring(0, { k: 420, c: 16 }, 0.0004);

    function makeCol(place) {
      var col = h("span", "at-num__col"), strip = h("span", "at-num__strip"), S = motion.springs.num;
      for (var d = 0; d <= 10; d++) strip.appendChild(h("span", "at-num__d", String(d % 10)));
      col.appendChild(strip);
      /* a higher place is a heavier wheel: it starts later and turns slower */
      return { el: col, strip: strip, s: new Spring(0, { k: S.k / (1 + 0.1 * place), c: S.c }, 0.002), want: null, due: 0, hot: false };
    }
    function paint(c) {
      c.strip.style.transform = "translateY(" + (-mod(c.s.x, 10) * 1.1).toFixed(4) + "em)";
      var sp = Math.abs(c.s.v), b = Math.min(1.2, sp * 0.03), stch = Math.min(0.12, sp * 0.006) * en();
      c.strip.style.filter = b > 0.5 ? "blur(" + b.toFixed(1) + "px)" : "";
      c.el.style.transform = stch > 0.012 ? "scaleY(" + (1 + stch).toFixed(3) + ")" : "";
    }
    function heat(c) { if (!o.flash) return; c.el.style.transition = "none"; c.el.style.color = "var(--accent)"; c.hot = true; }
    function cool(c) { if (!c.hot) return; c.hot = false; c.el.style.transition = "color 700ms cubic-bezier(.2,.8,.2,1)"; c.el.style.color = ""; }
    function layoutInt(n, animate) {
      while (intCols.length < n) {
        var c = makeCol(intCols.length);
        if (animate && !motion.reduced) {
          c.el.classList.add("is-in");
          c.el.addEventListener("animationend", function () { this.classList.remove("is-in"); });
        }
        intCols.push(c);
      }
      while (intCols.length > n) intCols.pop().el.remove();
      intEl.textContent = "";
      for (var i = n - 1; i >= 0; i--) {
        intEl.appendChild(intCols[i].el);
        if (i > 0 && i % 3 === 0 && o.group) intEl.appendChild(h("span", "at-num__affix", o.group));
      }
    }
    function nearest(x, d) {
      var base = Math.round(x), diff = d - mod(base, 10);
      if (diff > 5) diff -= 10; else if (diff < -5) diff += 10;
      return base + diff;
    }
    function label(v) {
      var fx = Math.abs(v).toFixed(o.decimals).split("."), s = fx[0].replace(/\B(?=(\d{3})+(?!\d))/g, o.group);
      var out = (v < 0 ? "\u2212" : "") + o.prefix + s + (fx[1] ? o.point + fx[1] : "") + o.suffix + (o.unit ? " " + o.unit : "");
      if (delta !== null) out += ", " + (delta > 0 ? "+" : delta < 0 ? "\u2212" : "") + Math.abs(delta).toFixed(o.deltaDecimals).replace(".", o.point) + o.deltaSuffix;
      return out;
    }
    function tick(dt, t) {
      var busy = false, all = fracCols.concat(intCols);
      for (var i = 0; i < all.length; i++) {
        var c = all[i];
        if (c.want !== null) {
          if (t >= c.due) { c.s.t = nearest(c.s.x, c.want); c.want = null; } else busy = true;
        }
        if (c.s.step(dt)) busy = true;
        else if (c.want === null) { c.s.jump(mod(c.s.t, 10)); cool(c); }
        paint(c);
      }
      if (thump.step(dt)) busy = true;
      valEl.style.transform = Math.abs(thump.x) > 0.0005 ? "scale(" + (1 + thump.x).toFixed(4) + ")" : "";
      return busy;
    }
    function set(v, opt) {
      opt = opt || {};
      v = +v || 0;
      var prev = value;
      value = v;
      var fx = Math.abs(v).toFixed(o.decimals).split("."), ints = fx[0], fr = fx[1] || "";
      var immediate = !!opt.immediate || motion.reduced;
      signEl.textContent = v < 0 ? "\u2212" : "";
      if (ints.length !== intCols.length) layoutInt(ints.length, !immediate);
      if (o.decimals > 0 && fracCols.length !== o.decimals) {
        fracEl.textContent = "";
        fracEl.appendChild(h("span", "at-num__affix", o.point));
        fracCols = [];
        for (var f = 0; f < o.decimals; f++) { var fc = makeCol(0); fracCols.push(fc); fracEl.appendChild(fc.el); }
      }
      var t = now(), order = 0, c, i;
      for (i = fracCols.length - 1; i >= 0; i--) { c = fracCols[i]; put(c, +fr.charAt(i)); }
      for (i = 0; i < intCols.length; i++) { c = intCols[i]; put(c, +ints.charAt(ints.length - 1 - i)); }
      function put(col, d) {
        if (immediate) { col.want = null; col.s.jump(d); cool(col); paint(col); }
        else {
          if (mod(Math.round(col.want !== null ? col.want : col.s.t), 10) !== d) heat(col);
          col.want = d; col.due = t + Math.min(order * motion.staggerMs, 220);
        }
        order++;
      }
      if (opt.delta !== undefined) setDelta(opt.delta);
      el.setAttribute("aria-label", label(v));
      if (!immediate) {
        var rel = Math.abs(v - prev) / Math.max(Math.abs(prev), 1e-9);
        if (!opt.quiet && rel > 0) {
          thump.v += clamp(rel * 14, 0.12, 1) * 0.9 * en();
          if (o.emit && opt.emit !== false && t - lastEmit > 260 && rel > 0.0005) {
            lastEmit = t;
            emitFrom(valEl, { power: clamp(0.12 + rel * 5, 0.12, 0.6), kind: "data", pulse: rel > 0.01 });
          }
        }
        run(tick);
      }
    }
    function setDelta(d) {
      if (d === null) { if (chip) { chip.remove(); chip = null; } delta = null; return; }
      d = +d || 0;
      if (!chip) { chip = h("span", "at-delta"); chip.innerHTML = ARROW + "<span></span>"; el.appendChild(chip); }
      var dir = d > 0 ? "up" : d < 0 ? "down" : "flat", changed = delta !== null && d !== delta;
      delta = d;
      chip.setAttribute("data-dir", dir);
      chip.lastChild.textContent = (d > 0 ? "+" : d < 0 ? "\u2212" : "") + Math.abs(d).toFixed(o.deltaDecimals).replace(".", o.point) + o.deltaSuffix;
      if (changed && !motion.reduced) {
        /* the arrow pecks, the chip flashes and then cools */
        chip.classList.remove("is-peck"); chip.classList.add("is-hot");
        void chip.offsetWidth;
        chip.classList.add("is-peck");
        W.requestAnimationFrame(function () { if (chip) chip.classList.remove("is-hot"); });
      }
      el.setAttribute("aria-label", label(value));
    }
    function format(f) {
      if (f.prefix != null) { o.prefix = f.prefix; preEl.textContent = f.prefix; }
      if (f.suffix != null) { o.suffix = f.suffix; sufEl.textContent = f.suffix; }
      if (f.unit != null) { o.unit = f.unit; unitEl.textContent = f.unit; }
      el.setAttribute("aria-label", label(value));
    }
    /* roll up from zero, keeping the final digit count so nothing shifts on the way */
    function intro(v) {
      var target = v == null ? value : v;
      if (motion.reduced) { set(target, { immediate: true }); return; }
      set(0, { immediate: true });
      layoutInt(Math.abs(target).toFixed(o.decimals).split(".")[0].length, false);
      set(target, { quiet: true });
    }

    set(o.value, { immediate: true });
    if (o.intro) intro(o.value);
    if (o.delta !== null) setDelta(o.delta);

    return { el: el, set: set, setDelta: setDelta, format: format, intro: intro, get value() { return value; } };
  }

  /* ───────────── Button: a soft key ───────────── */

  var liveBtns = [], proxOn = false;
  function proximity(dt, t) {
    if (ptr.touch) return;
    var fresh = ptr.inside && t - ptr.t < 160;
    for (var i = 0; i < liveBtns.length; i++) {
      var b = liveBtns[i];
      if (b.el.disabled || b.over || b.down) continue;
      if (!fresh) { if (b.near && (!ptr.inside || t - ptr.t > 1800)) { b.near = 0; b.aim(); } continue; }
      if (!b.rect || t - b.rectT > 400) { b.rect = b.el.getBoundingClientRect(); b.rectT = t; }
      var r = b.rect, dx = ptr.x < r.left ? ptr.x - r.left : ptr.x > r.right ? ptr.x - r.right : 0, dy = ptr.y < r.top ? ptr.y - r.top : ptr.y > r.bottom ? ptr.y - r.bottom : 0;
      var d = Math.sqrt(dx * dx + dy * dy), near = d > 0 && d < 80 ? Math.pow(1 - d / 80, 1.5) : 0;
      if (near || b.near) {
        var cx = ptr.x - (r.left + r.width / 2), cy = ptr.y - (r.top + r.height / 2), l = Math.sqrt(cx * cx + cy * cy) || 1;
        b.near = near; b.nx = cx / l; b.ny = cy / l; b.aim();
      }
    }
  }

  function Button(el, o) {
    o = assign({ variant: "secondary", size: "md", sheen: false, magnetic: true }, o);
    el.classList.add("at-btn", "at-btn--" + o.variant);
    if (o.size === "sm") el.classList.add("at-btn--sm");
    if (o.sheen) el.setAttribute("data-sheen", "");
    if (o.label != null) el.textContent = o.label;
    if (el.tagName === "BUTTON" && !el.getAttribute("type")) el.setAttribute("type", "button");
    if (o.icon) el.insertBefore(icon(o.icon), el.firstChild);
    if (!o.magnetic) return { el: el };

    el.setAttribute("data-at-live", "");
    var S = motion.springs;
    var tx = new Spring(0, S.key, 0.02), ty = new Spring(0, S.key, 0.02);
    var sx = new Spring(1, S.keycap, 0.0006), sy = new Spring(1, S.keycap, 0.0006);
    var b = { el: el, rect: null, rectT: 0, over: false, down: false, near: 0, nx: 0, ny: 0, mx: 0, my: 0, aim: aim };
    var breathe = o.variant === "primary" && o.sheen, ringT = 0, hidden = false;

    function aim() {
      var e = en();
      if (b.down) { tx.t = 0; ty.t = 1.5; sx.t = 1 + 0.04 * e; sy.t = 1 - 0.09 * e; }
      else if (b.over) { tx.t = b.mx * 4.5 * e; ty.t = b.my * 3 * e - 1; sx.t = 1 + (0.012 + 0.035 * Math.abs(b.mx)) * e; sy.t = 1 + (0.012 - 0.02 * Math.abs(b.mx)) * e; }
      else if (b.near > 0) { tx.t = b.nx * 5 * b.near * e; ty.t = b.ny * 4 * b.near * e; sx.t = 1 + 0.03 * b.near * Math.abs(b.nx) * e; sy.t = 1 - 0.012 * b.near * Math.abs(b.nx) * e; }
      else { tx.t = 0; ty.t = 0; sx.t = 1; sy.t = 1; }
      run(tick);
    }
    function tick(dt, t) {
      var e = en(), m = false;
      if (tx.step(dt)) m = true;
      if (ty.step(dt)) m = true;
      if (sx.step(dt)) m = true;
      if (sy.step(dt)) m = true;
      var st = clamp(Math.abs(tx.v) / 1400, 0, 0.1) * e;                         // it stretches along its own travel
      var br = breathe && !b.down && e > 0 ? Math.sin(t / 540) * 0.011 * e : 0;  // the primary key breathes
      if (ringT) {
        var p = (t - ringT) / 560;
        if (p >= 1) { ringT = 0; el.style.removeProperty("--at-ring-p"); } else { el.style.setProperty("--at-ring-p", (1 - Math.pow(1 - p, 1.6)).toFixed(3)); m = true; }
      }
      var rest = !m && !b.over && !b.down && !b.near && !br;
      el.style.transform = rest ? "" : "translate3d(" + tx.x.toFixed(2) + "px," + ty.x.toFixed(2) + "px,0) scale(" + (sx.x + st + br).toFixed(4) + "," + (sy.x - st * 0.7 + br * 0.6).toFixed(4) + ")";
      return !rest;
    }
    function track(e) {
      if (!b.rect) { b.rect = el.getBoundingClientRect(); b.rectT = now(); }
      var px = e.clientX - b.rect.left, py = e.clientY - b.rect.top;
      b.mx = clamp((px / b.rect.width - 0.5) * 2, -1, 1);
      b.my = clamp((py / b.rect.height - 0.5) * 2, -1, 1);
      el.style.setProperty("--at-bx", px.toFixed(1) + "px");
      el.style.setProperty("--at-by", py.toFixed(1) + "px");
    }
    function up(fire) {
      if (!b.down) return;
      b.down = false; el.classList.remove("is-pressed");
      if (fire && !motion.reduced) {
        sy.v += 2.4 * en(); sx.v -= 1.1 * en();               // the rebound
        ringT = now();                                        // an impulse leaves along the contour
        emitFrom(el, { power: 0.45, kind: "ui", pulse: true });
      }
      aim();
    }
    el.addEventListener("pointerenter", function (e) {
      if (el.disabled || e.pointerType === "touch") return;
      b.rect = el.getBoundingClientRect(); b.rectT = now(); b.over = true; b.near = 0; track(e); aim();
    });
    el.addEventListener("pointermove", function (e) { if (b.over) { track(e); aim(); } });
    el.addEventListener("pointerleave", function () { b.over = false; b.rect = null; up(false); aim(); });
    el.addEventListener("pointerdown", function () { if (el.disabled) return; b.down = true; el.classList.add("is-pressed"); aim(); });
    el.addEventListener("pointerup", function () { up(true); });
    el.addEventListener("pointercancel", function () { b.over = false; up(false); aim(); });
    el.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && !e.repeat && !el.disabled) { b.down = true; aim(); } });
    el.addEventListener("keyup", function (e) { if (e.key === "Enter" || e.key === " ") up(true); });

    liveBtns.push(b);
    if (!proxOn) { proxOn = true; scene(proximity); }
    if (breathe) run(tick);
    return {
      el: el,
      /* appear with a pop, for a button that has just been generated */
      pop: function (delay) {
        if (motion.reduced) { el.style.opacity = ""; return; }
        hidden = true; el.style.opacity = "0";
        W.setTimeout(function () { hidden = false; el.style.opacity = ""; sx.x = 0.55; sy.x = 0.55; sx.v = 0; sy.v = 0; aim(); }, delay || 0);
      },
      hide: function () { el.style.opacity = "0"; }
    };
  }

  /* Tabs: a group of ghost buttons; the active plate flows between them like a drop of mercury.
     The drop is opaque and carries its own copy of the labels, so the text turns light exactly where the drop is. */
  function Tabs(el, o) {
    o = assign({ size: "sm", onChange: null }, o);
    el.classList.add("at-tabs");
    if (!el.getAttribute("role")) el.setAttribute("role", "group");
    var btns = [].slice.call(el.querySelectorAll("button")), labels = [], active = 0, ready = false, Hh = 0;
    var S = motion.springs, L = new Spring(0, S.liquidLead, 0.05), Rt = new Spring(0, S.liquidLead, 0.05), Y = new Spring(0, S.ui, 0.05);
    var blob = h("span", "at-tabs__blob"), ghost = h("span", "at-tabs__ghost");
    blob.setAttribute("aria-hidden", "true"); blob.appendChild(ghost);
    btns.forEach(function (b, i) {
      Button(b, { variant: "ghost", size: o.size, magnetic: false });
      b.classList.add("at-tabs__tab");
      if (b.getAttribute("aria-pressed") === "true") active = i;
      b.addEventListener("click", function () { select(i); });
      var c = h("span", "at-tabs__label", b.textContent); ghost.appendChild(c); labels.push(c);
    });
    el.appendChild(blob);
    function box(i) { var b = btns[i]; return { l: b.offsetLeft, r: b.offsetLeft + b.offsetWidth, y: b.offsetTop, h: b.offsetHeight }; }
    function paint() {
      var wd = Math.max(12, Rt.x - L.x), tw = Math.max(1, Rt.t - L.t), stretch = Math.max(0, wd / tw - 1);
      var hgt = Hh * (1 - Math.min(0.4, stretch * 0.34)), x = Math.min(L.x, Rt.x - 12), y = Y.x + (Hh - hgt) / 2;
      blob.style.width = wd.toFixed(1) + "px"; blob.style.height = hgt.toFixed(1) + "px";
      blob.style.transform = "translate3d(" + x.toFixed(1) + "px," + y.toFixed(1) + "px,0)";
      ghost.style.transform = "translate3d(" + (-x).toFixed(1) + "px," + (-y).toFixed(1) + "px,0)";
    }
    function tick(dt) { var a = L.step(dt), b = Rt.step(dt), c = Y.step(dt); paint(); return a || b || c; }
    function place() {
      if (!btns.length || !btns[active].offsetWidth) return;
      btns.forEach(function (b, i) {
        var c = labels[i].style, f = W.getComputedStyle(b);
        c.left = b.offsetLeft + "px"; c.top = b.offsetTop + "px"; c.width = b.offsetWidth + "px"; c.height = b.offsetHeight + "px";
        c.fontSize = f.fontSize; c.fontWeight = f.fontWeight; c.letterSpacing = f.letterSpacing;
        labels[i].textContent = b.textContent;
      });
      var g = box(active); L.jump(g.l); Rt.jump(g.r); Y.jump(g.y); Hh = g.h; ready = true; paint();
      blob.style.opacity = "1";
    }
    function select(i, silent) {
      if (i === active && ready) return;
      active = i;
      btns.forEach(function (b, j) { b.setAttribute("aria-pressed", String(j === i)); });
      if (!ready) { place(); return; }
      var g = box(i), right = g.l >= L.t, lead = S.liquidLead, tail = S.liquidTail;
      /* the leading edge runs ahead, the trailing one arrives late and overshoots */
      L.k = (right ? tail : lead).k; L.c = (right ? tail : lead).c;
      Rt.k = (right ? lead : tail).k; Rt.c = (right ? lead : tail).c;
      L.t = g.l; Rt.t = g.r; Y.t = g.y; Hh = g.h;
      run(tick);
      if (!silent) { emitFrom(btns[i], { power: 0.3, kind: "ui" }); if (o.onChange) o.onChange(i, btns[i]); }
    }
    if (W.ResizeObserver) new ResizeObserver(place).observe(el);
    if (D.fonts && D.fonts.ready) D.fonts.ready.then(place);
    place();
    return { el: el, select: select, get index() { return active; } };
  }

  /* ───────────── Slider: a string ───────────── */

  function Slider(el, o) {
    o = assign({ min: 0, max: 100, step: 1, value: 50, ticks: null, decimals: null, prefix: "", suffix: "", point: ".", group: ",", label: "", bubble: true, flick: true, onInput: null, onChange: null }, o);
    if (o.decimals === null) o.decimals = (String(o.step).split(".")[1] || "").length;
    el.classList.add("at-slider");
    el.textContent = "";

    var rail = h("div", "at-slider__rail"), svg = sv("svg", { "class": "at-slider__string", "aria-hidden": "true" });
    var shade = sv("path", { "class": "at-slider__shade" }), groove = sv("path", { "class": "at-slider__groove" }), fill = sv("path", { "class": "at-slider__fill" });
    var thumb = h("div", "at-slider__thumb"), ticksEl = h("div", "at-slider__ticks"), bubble = h("div", "at-slider__bubble"), numEl = h("span");
    svg.appendChild(shade); svg.appendChild(groove); svg.appendChild(fill);
    rail.appendChild(svg); rail.appendChild(thumb);
    if (o.bubble) { bubble.appendChild(numEl); el.appendChild(bubble); }
    el.appendChild(rail); el.appendChild(ticksEl);
    thumb.setAttribute("role", "slider");
    thumb.setAttribute("tabindex", "0");
    thumb.setAttribute("aria-valuemin", o.min);
    thumb.setAttribute("aria-valuemax", o.max);
    if (o.label) thumb.setAttribute("aria-label", o.label);

    var num = o.bubble ? NumberView(numEl, { value: o.value, decimals: o.decimals, prefix: o.prefix, suffix: o.suffix, point: o.point, group: o.group, style: "sm", emit: false, flash: false }) : null;
    var S = motion.springs, Wd = 0, R = 11, CY = 14, X0 = 3, X1 = 3, value = snapV(o.value), ticks = [];
    var steps = Math.round((o.max - o.min) / o.step), detents = steps <= 24;
    var xs = new Spring(0, S.snap, 0.03), bs = new Spring(0, S.trail, 0.03), ba = new Spring(0, S.pendulum, 0.02);
    var pl = new Spring(0, S.string, 0.03), show = new Spring(0, S.ui, 0.004), grab = new Spring(1, S.ui, 0.001);
    var pk = 0, pkT = 0, dragging = false, hovered = false, focused = false, samples = [], lastEmit = 0;

    function snapV(v) { var n = Math.round((v - o.min) / o.step); return clamp(+(o.min + n * o.step).toFixed(10), o.min, o.max); }
    function toX(v) { return R + (v - o.min) / (o.max - o.min) * Math.max(0, Wd - 2 * R); }
    function fromX(x) { return snapV(o.min + clamp((x - R) / Math.max(1, Wd - 2 * R), 0, 1) * (o.max - o.min)); }
    function aria() { thumb.setAttribute("aria-valuenow", value); thumb.setAttribute("aria-valuetext", o.prefix + value.toFixed(o.decimals).replace(".", o.point) + o.suffix); }

    /* the track is a string fixed at both ends and pulled at pk by pl.x pixels */
    function bend(x) {
      var d = pl.x;
      if (Math.abs(d) < 0.03) return 0;
      var s = x <= pk ? (pk > X0 ? (x - X0) / (pk - X0) : 0) : (pk < X1 ? (X1 - x) / (X1 - pk) : 0);
      s = clamp(s, 0, 1);
      return d * s * s * (3 - 2 * s);
    }
    function pathTo(xe) {
      if (Math.abs(pl.x) < 0.03) return "M" + X0 + "," + CY + "L" + xe.toFixed(2) + "," + CY;
      var pts = [], n = 22, added = false;
      for (var i = 0; i <= n; i++) {
        var x = X0 + (xe - X0) * i / n;
        if (!added && pk > X0 && pk < xe && x > pk) { pts.push([pk, CY + pl.x]); added = true; }
        if (!pts.length || x - pts[pts.length - 1][0] > 0.5) pts.push([x, CY + bend(x)]);
      }
      return curve(pts);
    }

    function buildTicks() {
      var n = o.ticks || (detents ? steps + 1 : 25);
      ticksEl.textContent = ""; ticks = [];
      for (var i = 0; i < n; i++) {
        var t = h("i"), x = R + i / (n - 1) * Math.max(0, Wd - 2 * R);
        if (i % 4 === 0 || i === n - 1) t.className = "is-major";
        t.style.left = x.toFixed(2) + "px";
        ticksEl.appendChild(t); ticks.push({ el: t, x: x, s: new Spring(0, S.reed, 0.004) });
      }
    }
    function paint() {
      if (!Wd) return;
      var e = en(), ty = bend(xs.x);
      var sq = clamp(Math.abs(xs.v) / 3200, 0, 0.2) * e;                    // squash and stretch from speed
      var whole = pathTo(X1);
      groove.setAttribute("d", whole); shade.setAttribute("d", whole);
      fill.setAttribute("d", pathTo(clamp(xs.x, X0 + 0.5, X1)));
      thumb.style.transform = "translate3d(" + xs.x.toFixed(2) + "px," + ty.toFixed(2) + "px,0) scale(" + (grab.x * (1 + sq)).toFixed(4) + "," + (grab.x * (1 - sq * 0.55)).toFixed(4) + ")";
      if (o.bubble) {
        var a = clamp(show.x, 0, 1);
        bubble.style.opacity = a.toFixed(3);
        bubble.style.transform = "translate3d(" + bs.x.toFixed(2) + "px," + Math.min(0, ty).toFixed(2) + "px,0) translateX(-50%) rotate(" + ba.x.toFixed(2) + "deg) scale(" + (0.86 + 0.14 * clamp(show.x, 0, 1.2)).toFixed(4) + ")";
      }
      var best = -1, bd = 1e9;
      for (var i = 0; i < ticks.length; i++) {
        ticks[i].el.style.transform = "scaleY(" + Math.max(0.4, 1 + 2.2 * ticks[i].s.x).toFixed(3) + ")";
        var d = Math.abs(ticks[i].x - xs.x);
        if (d < bd) { bd = d; best = i; }
      }
      for (i = 0; i < ticks.length; i++) ticks[i].el.classList.toggle("is-near", show.x > 0.5 && i === best && bd < 3);
    }
    function tick(dt) {
      var e = en(), m = false, a = clamp(show.t, 0, 1), i;
      pk += (pkT - pk) * Math.min(1, dt * 20);
      if (dragging) pkT = xs.x;
      ba.t = clamp(-xs.v * 0.03, -24, 24) * e;                              // the bubble swings like a pendulum
      var sp = [xs, bs, ba, pl, show, grab];
      for (i = 0; i < sp.length; i++) if (sp[i].step(dt)) m = true;
      for (i = 0; i < ticks.length; i++) {
        var d = ticks[i].x - xs.x;
        ticks[i].s.t = Math.exp(-(d * d) / (2 * 28 * 28)) * a;
        if (ticks[i].s.step(dt)) m = true;
      }
      if (Math.abs(pkT - pk) > 0.3) m = true;
      paint();
      return m;
    }
    function aim() {
      show.t = dragging || hovered || focused ? 1 : 0;
      grab.t = dragging ? 1.08 : 1;
      run(tick);
    }
    function setValue(v, silent) {
      v = snapV(v);
      if (v === value) return;
      var dir = v > value ? 1 : -1;
      value = v;
      xs.t = toX(v); bs.t = xs.t;
      if (detents && !motion.reduced) pl.v += 55 * en() * dir;              // each detent plucks the string a little
      aria();
      if (num) num.set(v);
      if (!silent) {
        var t = now();
        if (t - lastEmit > 140) { lastEmit = t; emitFrom(thumb, { power: 0.14, kind: "data" }); }
        if (o.onInput) o.onInput(v);
      }
      run(tick);
    }
    function local(e) { var r = rail.getBoundingClientRect(); return { x: (e.clientX - r.left) * (Wd / (r.width || 1)), y: e.clientY - r.top - r.height / 2 }; }

    rail.addEventListener("pointerdown", function (e) {
      if (e.button) return;
      dragging = true; el.classList.add("is-dragging", "is-pointer");
      try { rail.setPointerCapture(e.pointerId); } catch (err) {}
      var p = local(e);
      samples = [{ x: p.x, t: now() }];
      setValue(fromX(p.x)); pkT = xs.t; pl.t = clamp(p.y * 0.5, -13, 13) * en();
      aim(); e.preventDefault();
      try { thumb.focus({ preventScroll: true }); } catch (err2) {}
    });
    rail.addEventListener("pointermove", function (e) {
      var p = local(e);
      if (dragging) {
        samples.push({ x: p.x, t: now() }); if (samples.length > 6) samples.shift();
        setValue(fromX(p.x)); pl.t = clamp(p.y * 0.5, -13, 13) * en(); run(tick);
      } else if (hovered) {
        pkT = clamp(p.x, X0 + 10, X1 - 10); pl.t = clamp(p.y * 0.34, -6, 6) * en(); run(tick);   // the string leans toward the cursor
      }
    });
    function release() {
      if (!dragging) return;
      dragging = false; el.classList.remove("is-dragging");
      var e = en(), a = samples[0], b = samples[samples.length - 1], dtm = b.t - a.t;
      if (o.flick && samples.length > 1 && dtm > 0 && now() - b.t < 90) {
        var v = (b.x - a.x) / dtm * 1000;
        if (Math.abs(v) > 500) setValue(fromX(xs.t + v * 0.14));              // a throw carries the thumb on
      }
      pl.t = 0;
      if (Math.abs(pl.x) < 3) pl.v += 170 * e;                                // let go: the string rings
      if (!motion.reduced) emitFrom(thumb, { power: 0.4, kind: "ui", pulse: true });
      aim();
      if (o.onChange) o.onChange(value);
    }
    rail.addEventListener("pointerup", release);
    rail.addEventListener("pointercancel", release);
    rail.addEventListener("pointerenter", function (e) { if (e.pointerType !== "touch") { hovered = true; pk = pkT = clamp(local(e).x, X0 + 10, X1 - 10); aim(); } });
    rail.addEventListener("pointerleave", function () { hovered = false; if (!dragging) pl.t = 0; aim(); });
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
      e.preventDefault(); pkT = xs.t; setValue(v); if (o.onChange) o.onChange(value);
    });

    function measure() {
      var w = rail.clientWidth;
      if (!w || w === Wd) return;
      Wd = w; X1 = Wd - 3; buildTicks();
      xs.jump(toX(value)); bs.jump(xs.x); pk = pkT = xs.x; paint();
    }
    if (W.ResizeObserver) new ResizeObserver(measure).observe(rail);
    measure(); aria();

    return {
      el: el,
      get value() { return value; },
      /* set from code; pass true to let onInput fire, as when a patch moves the thumb */
      set: function (v, fire) { pkT = xs.t; setValue(v, !fire); },
      /* slide in from the left end, for a slider that has just been generated */
      intro: function () { if (motion.reduced || !Wd) return; xs.x = toX(o.min); bs.x = xs.x; xs.v = 0; pl.v += 120 * en(); run(tick); }
    };
  }

  /* ───────────── LineChart: a ribbon ───────────── */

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
  /* monotone cubic: the curve never overshoots the points it is given */
  function curve(p) {
    var n = p.length;
    if (!n) return "";
    var d = "M" + p[0][0].toFixed(2) + "," + p[0][1].toFixed(2);
    if (n === 1) return d;
    if (n === 2) return d + "L" + p[1][0].toFixed(2) + "," + p[1][1].toFixed(2);
    var dx = [], m = [], t = [], i;
    for (i = 0; i < n - 1; i++) { dx[i] = p[i + 1][0] - p[i][0]; m[i] = (p[i + 1][1] - p[i][1]) / (dx[i] || 1); }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (i = 1; i < n - 1; i++) {
      if (m[i - 1] * m[i] <= 0) t[i] = 0;
      else { var w1 = 2 * dx[i] + dx[i - 1], w2 = dx[i] + 2 * dx[i - 1]; t[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]); }
    }
    for (i = 0; i < n - 1; i++) {
      var k = dx[i] / 3;
      d += "C" + (p[i][0] + k).toFixed(2) + "," + (p[i][1] + t[i] * k).toFixed(2) + " " +
        (p[i + 1][0] - k).toFixed(2) + "," + (p[i + 1][1] - t[i + 1] * k).toFixed(2) + " " +
        p[i + 1][0].toFixed(2) + "," + p[i + 1][1].toFixed(2);
    }
    return d;
  }

  function LineChart(el, o) {
    o = assign({ data: [], labels: null, domain: null, height: 240, ticks: 4, xTicks: 5, area: true, pulse: true, comet: true, draw: true, decimals: 0, prefix: "", suffix: "", unit: "", group: ",", point: ".", label: "" }, o);
    el.classList.add("at-chart");
    el.textContent = "";
    var id = "at-c" + (++uid), pad = { l: 46, r: 14, t: 14, b: 28 }, S = motion.springs;
    var Wd = 0, Ht = o.height, data = o.data.slice();

    var svg = sv("svg", { role: "img", height: Ht });
    var defs = sv("defs"), grad = sv("linearGradient", { id: id + "g", x1: 0, y1: 0, x2: 0, y2: 1 });
    grad.appendChild(sv("stop", { offset: 0, "class": "at-chart__stop-a" }));
    grad.appendChild(sv("stop", { offset: 1, "class": "at-chart__stop-b" }));
    var clip = sv("clipPath", { id: id + "c" }), clipRect = sv("rect", { x: 0, y: pad.t - 12, width: 0, height: Ht - pad.t - pad.b + 24 });
    clip.appendChild(clipRect); defs.appendChild(grad); defs.appendChild(clip);
    var gGrid = sv("g", { "class": "at-chart__grid" }), gY = sv("g", { "class": "at-chart__axis" }), gX = sv("g", { "class": "at-chart__axis" });
    var area = sv("path", { fill: "url(#" + id + "g)", "clip-path": "url(#" + id + "c)" });
    var dim = sv("path", { "class": "at-chart__line at-chart__line--dim" });
    var line = sv("path", { "class": "at-chart__line", "clip-path": "url(#" + id + "c)" });
    var comet = sv("path", { "class": "at-chart__comet", pathLength: 1 });
    var markLine = sv("line", { "class": "at-chart__mark" }), markDot = sv("circle", { "class": "at-chart__mark-dot", r: 4 });
    var cross = sv("line", { "class": "at-chart__cross" });
    var end = sv("g"), ring = sv("circle", { "class": "at-chart__pulse", r: 4 }), dot = sv("circle", { "class": "at-chart__dot", r: 4 });
    var probe = sv("circle", { "class": "at-chart__probe", r: 4.5 });
    if (o.pulse) end.appendChild(ring);
    end.appendChild(dot);
    [defs, gGrid, gY, gX].forEach(function (n) { svg.appendChild(n); });
    if (o.area) svg.appendChild(area);
    [dim, line, comet, markLine, markDot, cross, end, probe].forEach(function (n) { svg.appendChild(n); });
    var tip = h("div", "at-chart__tip"), tipLabel = h("span", "at-chart__tip-label text-label"), tipNumEl = h("span");
    tip.appendChild(tipLabel); tip.appendChild(tipNumEl);
    el.appendChild(svg); el.appendChild(tip);
    var tipNum = NumberView(tipNumEl, { value: 0, decimals: o.decimals, prefix: o.prefix, suffix: o.suffix, unit: o.unit, group: o.group, point: o.point, style: "md", emit: false, flash: false });

    var ys = [], sc = null, lo, hi, tickEls = [];
    var cx = new Spring(0, S.ui, 0.05), cy = new Spring(0, S.ui, 0.05), lean = new Spring(0, { k: 160, c: 10 }, 0.05);
    var reveal = new Spring(0, S.ui, 0.05), ha = new Spring(0, S.ui, 0.004), endS = new Spring(0, S.num, 0.004);
    var mk = new Spring(0, S.snap, 0.05), mkA = new Spring(0, S.ui, 0.004), mkI = -1;
    var hover = false, hi_i = -1, drawT = o.draw && !motion.reduced ? 0 : 1, started = false, tipW = 0, tipH = 0;
    var cometT = -1, cometMs = motion.cometMs, cometCb = null, ringT = -1, timer = 0, fresh = false;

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
    function xLabels() {
      gX.textContent = "";
      var n = ys.length, lab = o.labels;
      if (!lab || n < 2 || !Wd) return;
      var k = Math.min(o.xTicks, n);
      for (var j = 0; j < k; j++) {
        var i = Math.round(j / (k - 1) * (n - 1));
        var t = sv("text", { "class": "number-sm", x: xAt(i).toFixed(1), y: Ht - 8, "text-anchor": j === 0 ? "start" : j === k - 1 ? "end" : "middle" });
        t.textContent = lab[i] == null ? "" : lab[i];
        gX.appendChild(t);
      }
    }
    function describe() {
      var n = data.length;
      svg.setAttribute("aria-label", (o.label ? o.label + ". " : "") + (n ? "Line chart, " + n + " points, from " + compact(data[0], o) + " to " + compact(data[n - 1], o) + "." : "Line chart, no data."));
    }
    function paint() {
      if (!Wd) return;
      var n = ys.length, pts = [], i, base = Ht - pad.b;
      for (i = 0; i < n; i++) pts.push([xAt(i), yAt(ys[i].x)]);
      var d = curve(pts);
      line.setAttribute("d", d); dim.setAttribute("d", d); comet.setAttribute("d", d);
      if (o.area) area.setAttribute("d", n > 1 ? d + "L" + pts[n - 1][0].toFixed(2) + "," + base + "L" + pts[0][0].toFixed(2) + "," + base + "Z" : "");
      for (i = 0; i < tickEls.length; i++) {
        var y = Math.round(yAt(tickEls[i].v)) + 0.5, te = tickEls[i];
        te.l.setAttribute("x1", pad.l); te.l.setAttribute("x2", Wd - pad.r); te.l.setAttribute("y1", y); te.l.setAttribute("y2", y);
        te.t.setAttribute("x", pad.l - 10); te.t.setAttribute("y", y);
      }
      var full = Wd + 10, a = clamp(ha.x, 0, 1);
      var e = 1 - Math.pow(1 - drawT, 3);
      clipRect.setAttribute("width", Math.max(0, drawT < 1 ? pad.l + (full - pad.l) * e : reveal.x).toFixed(2));
      dim.style.opacity = (0.3 * a).toFixed(3);
      if (n) {
        var s = clamp(endS.x, 0, 1.4);
        end.setAttribute("transform", "translate(" + pts[n - 1][0].toFixed(2) + "," + pts[n - 1][1].toFixed(2) + ") scale(" + s.toFixed(3) + ")");
        end.style.opacity = clamp(endS.x, 0, 1) * (1 - 0.7 * a);
      } else end.style.opacity = 0;

      /* the impulse: a short bright run of the line; it lands on the last point and a ring leaves from there */
      if (cometT >= 0) {
        var q = Math.min(1.16, cometT * 1.16);
        comet.style.strokeDashoffset = (0.16 - q).toFixed(4);
        comet.style.display = ""; comet.style.opacity = "1";
      } else comet.style.display = "none";
      if (ringT >= 0) {
        var rp = 1 - Math.pow(1 - ringT, 2);
        ring.setAttribute("r", (4 + 15 * rp).toFixed(2)); ring.style.opacity = (0.5 * (1 - ringT)).toFixed(3);
      } else ring.style.opacity = "0";

      /* a standing mark, for a value picked outside the chart */
      var ma = clamp(mkA.x, 0, 1);
      if (ma > 0.001 && n > 1) {
        var fi = clamp((mk.x - pad.l) / Math.max(1, Wd - pad.l - pad.r) * (n - 1), 0, n - 1), i0 = Math.floor(fi), i1 = Math.min(n - 1, i0 + 1);
        var my = pts[i0][1] + (pts[i1][1] - pts[i0][1]) * (fi - i0);
        markLine.setAttribute("x1", mk.x.toFixed(2)); markLine.setAttribute("x2", mk.x.toFixed(2));
        markLine.setAttribute("y1", my.toFixed(2)); markLine.setAttribute("y2", base);
        markDot.setAttribute("cx", mk.x.toFixed(2)); markDot.setAttribute("cy", my.toFixed(2));
      }
      markLine.style.opacity = (ma * 0.9).toFixed(3); markDot.style.opacity = ma.toFixed(3);

      /* the crosshair leans away from the cursor's travel, and so does the tooltip */
      cross.setAttribute("x1", (Math.round(cx.x) + 0.5).toFixed(1)); cross.setAttribute("x2", (cx.x + lean.x).toFixed(2));
      cross.setAttribute("y1", base); cross.setAttribute("y2", pad.t - 4);
      cross.style.opacity = a.toFixed(3);
      probe.setAttribute("cx", cx.x.toFixed(2)); probe.setAttribute("cy", cy.x.toFixed(2));
      probe.style.opacity = a.toFixed(3);
      tip.style.opacity = a.toFixed(3);
      if (a > 0.001) {
        var tx = clamp(cx.x + lean.x * 0.5, tipW / 2 + 2, Wd - tipW / 2 - 2), above = cy.x - 14 - tipH >= 0;
        tip.style.transformOrigin = above ? "50% 100%" : "50% 0%";
        tip.style.transform = "translate3d(" + (tx - tipW / 2).toFixed(1) + "px," + (above ? cy.x - 14 - tipH : cy.x + 14).toFixed(1) + "px,0) rotate(" + (lean.x * (above ? 0.5 : -0.5)).toFixed(2) + "deg) scale(" + (0.96 + 0.04 * a).toFixed(4) + ")";
      }
    }
    function tick(dt, t) {
      var busy = false, i;
      if (drawT < 1 && Wd) {
        drawT = motion.reduced ? 1 : Math.min(1, drawT + dt * 1000 / motion.drawMs); busy = true;
        if (drawT >= 1) { reveal.jump(Wd + 10); endS.t = 1; }
      }
      for (i = 0; i < ys.length; i++) {
        var s = ys[i];
        if (s.want != null) { if (t >= s.due) { s.t = s.want; s.want = null; } else busy = true; }
        if (s.step(dt)) busy = true;
      }
      if (lo.step(dt)) busy = true;
      if (hi.step(dt)) busy = true;
      if (hover && hi_i > -1 && ys[hi_i]) { cx.t = xAt(hi_i); cy.t = yAt(ys[hi_i].x); lean.t = clamp(-ptr.vx * 0.02, -18, 18) * en(); busy = true; }
      else lean.t = 0;
      if (mkI > -1) mk.t = xAt(mkI);
      if (cometT >= 0) {
        var was = cometT;
        cometT += dt * 1000 / cometMs; busy = true;
        if (was < 0.862 && cometT >= 0.862) {                    // the head has reached the last point
          ringT = 0; endS.v += 9 * en();
          if (cometCb) { var f = cometCb; cometCb = null; f(); }
        }
        if (cometT >= 1) cometT = -1;
      }
      if (ringT >= 0) { ringT += dt / 0.9; busy = true; if (ringT >= 1) ringT = -1; }
      var sp = [cx, cy, lean, reveal, ha, endS, mk, mkA];
      for (i = 0; i < sp.length; i++) if (sp[i].step(dt)) busy = true;
      paint();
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
        tipLabel.textContent = o.labels && o.labels[i] != null ? o.labels[i] : "";
        tipLabel.style.display = tipLabel.textContent ? "" : "none";
        tipNum.set(data[i], { immediate: entering });
        tipW = tip.offsetWidth; tipH = tip.offsetHeight;
      }
      cx.t = xAt(i); cy.t = yAt(ys[i].x);
      if (entering) { cx.jump(cx.t); cy.jump(cy.t); }
      if (drawT >= 1) reveal.t = cx.t;
      run(tick);
    }
    function leave() { hover = false; ha.t = 0; reveal.t = Wd + 10; run(tick); }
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
      if (!started) { started = true; if (drawT >= 1) { reveal.jump(Wd + 10); endS.jump(1); } }
      paint(); run(tick);
    }
    /* same length: every point rides its own spring, each a beat later than its neighbour, and the line whips over */
    function set(d, labels, f) {
      d = (d || []).slice();
      if (labels) o.labels = labels;
      if (f) {
        if (f.domain !== undefined) o.domain = f.domain;
        if (f.prefix != null) o.prefix = f.prefix;
        if (f.suffix != null) o.suffix = f.suffix;
        if (f.label != null) o.label = f.label;
        tipNum.format({ prefix: o.prefix, suffix: o.suffix });
        fresh = true;
      }
      var t = now(), same = d.length === ys.length && ys.length > 0;
      data = d;
      if (same) {
        var st = Math.min(16, 460 / d.length) * Math.min(1, en() + 0.25);
        d.forEach(function (v, i) { ys[i].want = v; ys[i].due = t + i * st; });
        retarget(false);
        if (labels) xLabels();
      } else {
        ys = d.map(function (v) { var s = new Spring(v, S.ribbon, 1e-4); s.want = null; s.due = 0; return s; });
        retarget(true);
        hi_i = -1;
        xLabels(); paint();
      }
      describe();
      if (hover && hi_i > -1 && d[hi_i] != null) tipNum.set(d[hi_i]);
      run(tick);
    }
    function replay() { if (motion.reduced) return; drawT = 0; endS.jump(0); cometT = -1; ringT = -1; run(tick); }
    /* send one impulse down the line; done is called the moment it lands on the last point */
    function fire(ms, done) {
      if (motion.reduced || !Wd || drawT < 1 || en() <= 0) { if (done) done(); return; }
      if (cometCb) { var f = cometCb; cometCb = null; f(); }
      cometT = 0; cometMs = ms || motion.cometMs; cometCb = done || null; run(tick);
    }
    function mark(i) {
      if (i == null || i < 0) { mkI = -1; mkA.t = 0; run(tick); return; }
      var firstTime = mkI < 0;
      mkI = clamp(i, 0, Math.max(0, ys.length - 1)); mkA.t = 1;
      if (firstTime && Wd) mk.jump(xAt(mkI));
      run(tick);
    }

    var ro = null;
    set(data);
    if (W.ResizeObserver) { ro = new ResizeObserver(layout); ro.observe(el); }
    layout();
    if (o.comet && o.pulse) timer = W.setInterval(function () { if (!D.hidden && cometT < 0) fire(); }, motion.cometEvery);

    return { el: el, set: set, replay: replay, fire: fire, mark: mark, destroy: function () { if (ro) ro.disconnect(); W.clearInterval(timer); } };
  }

  /* ───────────── icons: small living glyphs; the motion is in bundle.css ───────────── */

  var ICONS = {
    surface: '<rect class="at-i-back" x="8" y="4" width="12" height="11" rx="3"/><rect class="at-i-front" x="4" y="9" width="12" height="11" rx="3"/>',
    text: '<path d="M5 7h14"/><path d="M5 12h10"/><path class="at-i-type" d="M5 17h7"/><circle class="at-i-live at-i-caret" cx="15.5" cy="17" r="1.5"/>',
    number: '<path class="at-i-bar1" d="M5 9.5h14"/><path class="at-i-bar2" d="M5 14.5h14"/><path d="M10 5 8.5 19"/><path d="M15.5 5 14 19"/>',
    button: '<rect class="at-i-cap" x="4" y="6" width="16" height="9" rx="3"/><path d="M6 19h12"/>',
    slider: '<path d="M4 12h16"/><circle class="at-i-live at-i-thumb" cx="9" cy="12" r="3"/>',
    chart: '<path class="at-i-line" d="M4 17l4.5-5 3.5 3L19 7"/><circle class="at-i-live at-i-dot" cx="19" cy="7" r="1.9"/>',
    spark: '<path class="at-i-spark" d="M12 3.5l1.9 6.1 6.1 1.9-6.1 1.9-1.9 6.1-1.9-6.1-6.1-1.9 6.1-1.9z"/>'
  };
  function icon(name) {
    var s = sv("svg", { "class": "at-icon at-icon--" + name, viewBox: "0 0 24 24", "aria-hidden": "true" });
    s.innerHTML = ICONS[name] || "";
    return s;
  }

  /* ───────────── declarative mount: data-at="number" data-value="48250.8" ───────────── */

  var kinds = { surface: Surface, text: Text, number: NumberView, button: Button, tabs: Tabs, slider: Slider, chart: LineChart };
  function mount(root) {
    var out = [], els = (root || D).querySelectorAll("[data-at]");
    for (var i = 0; i < els.length; i++) {
      var el = els[i], make = kinds[el.getAttribute("data-at")];
      if (!make || el.__atelier) continue;
      var o = {}, ds = el.dataset;
      for (var k in ds) {
        if (k === "at" || k === "atLive" || k === "atLag") continue;
        try { o[k] = JSON.parse(ds[k]); } catch (err) { o[k] = ds[k]; }
      }
      el.__atelier = make(el, o);
      out.push(el.__atelier);
    }
    return out;
  }

  W.Atelier = {
    version: "2.0.0",
    Surface: Surface, Text: Text, Number: NumberView, Button: Button, Tabs: Tabs, Slider: Slider, LineChart: LineChart,
    mount: mount, icon: icon, bus: bus, core: core, light: light, motion: motion, setEnergy: setEnergy, Spring: Spring
  };
})();
