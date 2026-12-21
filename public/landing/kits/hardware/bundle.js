/* @ds-bundle: {"format":4,"namespace":"Hardware","components":[{"name":"Surface"},{"name":"Text"},{"name":"Number"},{"name":"Button"},{"name":"Slider"},{"name":"LineChart"}]} */
(function () {
  "use strict";

  var W = window, D = document;
  var SVG_NS = "http://www.w3.org/2000/svg";
  var uid = 0;

  /* ───────────── motion: one set of numbers for the whole system ─────────────
     The law of this skin: rigid mechanics, light and sound. Nothing stretches and nothing squashes.
     A part is a body: it has travel between two stops, mass, dry friction and detents.
     A light is a lamp: it comes on fast and goes out slowly.
     motion.energy scales how alive everything is: 0 is calm (no bounce, no afterglow, no breathing, no sound),
     1 is the design, up to 1.6. */

  var mq = W.matchMedia ? W.matchMedia("(prefers-reduced-motion: reduce)") : null;
  var motion = {
    reduced: !!(mq && mq.matches),
    energy: 1,
    springs: {
      ui:    { k: 380, c: 30 },   // readouts: settle without a visible overshoot
      motor: { k: 260, c: 27 },   // Slider: a motorised cap driven from code; it lands with a hair of overshoot
      seek:  { k: 760, c: 50 },   // Slider: the cap travels to a click on the track, then into its detent
      key:   { k: 1500, c: 30 },  // Button: the return spring of a key; the stops do the rest
      latch: { k: 1300, c: 34 }   // Tabs: an interlocked key going down to its latch or up to rest
    },
    bodies: {
      key:   { travel: 2.6, rest: 0.45 },                           // px of travel; restitution at both stops
      tab:   { travel: 2.6, latch: 2.0, rest: 0.4 },                // a latched key rests 2 px down
      lever: { k: 640, c: 7, push: 1.75, rest: 0.4 },               // Toggle: over-centre spring on [-1, 1]
      fader: { mu: 2000, c: 4, rest: 0.25, detent: 1500, warp: 2.4 },  // px/s² of dry friction, 1/s of drag
      knob:  { mu: 1500, c: 3.2, rest: 0.25, detent: 1100, warp: 2.2, throw: 200 } // the same body bent into an arc 200 px long
    },
    lamps: {
      led:      { up: 0.012, down: 0.16 },  // seconds: a driven LED
      segment:  { up: 0.018, down: 0.2 },   // a display segment goes out slower than it lights
      hot:      { up: 0.01,  down: 0.35 },  // the over-bright of a digit that has just changed
      phosphor: { up: 0.01,  down: 0.42 },  // the old trace on the scope
      wake:     { up: 0.05,  down: 0.3 }    // a readout or a ladder waking under the hand
    },
    peakHold: 650,      // ms a peak segment stays where it was
    peakFall: 24,       // rows/s² it then falls with
    lightPeriod: 4200,  // ms, one breath of a status LED
    sweepMs: 900,       // the beam draws a new trace, left to right
    cometMs: 1100,      // a phosphor pulse runs the length of the trace
    cometEvery: 2600,   // ms between pulses when the chart runs them by itself
    warmMs: 600,        // a module warms up after its relay closes
    sagMs: 150,         // a supply sag: dip, hold, recover
    staggerMs: 22,      // per digit, from the lowest
    waveSpeed: 1100     // px per second: how fast a sag reaches the other modules
  };

  function assign(a, b) { if (b) for (var k in b) if (b[k] !== undefined) a[k] = b[k]; return a; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mod(n, m) { return ((n % m) + m) % m; }
  function h(tag, cls, text) { var e = D.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function sv(tag, attrs) { var e = D.createElementNS(SVG_NS, tag); if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function now() { return W.performance ? performance.now() : Date.now(); }
  function en() { return motion.reduced ? 0 : motion.energy; }
  function en1() { return motion.reduced ? 0 : Math.min(1, motion.energy); }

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
  /* how many parts are still moving or glowing, not counting the scene loop that watches the pointer */
  motion.busy = function () { return tasks.length - (tasks.indexOf(sceneTick) > -1 ? 1 : 0); };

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

  /* a rigid body on one axis: a spring to t (k, c), dry friction (mu), an extra acceleration (force),
     two hard stops (min, max) with restitution (rest). onStop(side, speed) fires when it lands on a stop. */
  function Body(x, cfg) {
    this.x = x; this.v = 0; this.t = x;
    this.k = 0; this.c = 0; this.mu = 0; this.rest = 0;
    this.min = -Infinity; this.max = Infinity;
    this.force = null; this.onStop = null; this.eps = 0.01;
    assign(this, cfg);
  }
  Body.prototype.step = function (dt) {
    if (motion.reduced) { this.x = clamp(this.k ? this.t : this.x, this.min, this.max); this.v = 0; return false; }
    var e = Math.min(1, motion.energy), c = this.c, hit = 0, hitV = 0, a = 0;
    if (this.k) { var cc = 2 * Math.sqrt(this.k); if (c < cc) c = cc + (c - cc) * e; }   // calm: nothing rings
    var n = Math.max(1, Math.ceil(dt / 0.002)), hh = dt / n, vEps = this.eps * 4;
    while (n--) {
      a = (this.k ? -this.k * (this.x - this.t) : 0) - c * this.v + (this.force ? this.force(this.x, this.v) : 0);
      var v1;
      if (this.mu) {
        if (this.v !== 0) {
          var s = this.v > 0 ? 1 : -1;
          v1 = this.v + (a - this.mu * s) * hh;
          if (v1 * s < 0) v1 = Math.abs(a) <= this.mu ? 0 : (a - this.mu * (a > 0 ? 1 : -1)) * hh;   // friction stops it, never turns it round
        } else v1 = Math.abs(a) <= this.mu ? 0 : (a - this.mu * (a > 0 ? 1 : -1)) * hh;           // it sticks until pushed hard enough
      } else v1 = this.v + a * hh;
      this.v = v1; this.x += v1 * hh;
      /* a stop: a real impact bounces and is reported; a part merely pressed against its stop rests there */
      var lim = Math.max(vEps * 6, Math.abs(a) * hh * 3);
      if (this.x <= this.min) {
        this.x = this.min;
        if (this.v < -lim) { hit = -1; hitV = Math.max(hitV, -this.v); this.v = -this.v * this.rest * e; } else if (this.v < 0) this.v = 0;
      } else if (this.x >= this.max) {
        this.x = this.max;
        if (this.v > lim) { hit = 1; hitV = Math.max(hitV, this.v); this.v = -this.v * this.rest * e; } else if (this.v > 0) this.v = 0;
      }
    }
    if (hit && this.onStop) this.onStop(hit, hitV);
    if (Math.abs(this.v) < vEps) {
      var held = (this.x <= this.min && a <= 0) || (this.x >= this.max && a >= 0);
      if (held || Math.abs(a) <= this.mu + (this.k || 1) * this.eps) {
        this.v = 0;
        if (this.k && !this.mu && !this.force && !held) this.x = this.t;
        return false;
      }
    }
    return true;
  };
  Body.prototype.jump = function (x) { this.x = this.t = x; this.v = 0; };

  /* a light: fast up, slow down. flash() pushes it over its target for an afterglow. */
  function Lamp(x, cfg) { this.x = x; this.t = x; this.up = cfg.up; this.down = cfg.down; }
  Lamp.prototype.step = function (dt) {
    if (this.x === this.t) return false;
    if (motion.reduced) { this.x = this.t; return false; }
    var tau = this.t > this.x ? this.up : this.down * (0.25 + 0.75 * Math.min(1.6, motion.energy));
    this.x += (this.t - this.x) * (1 - Math.exp(-dt / tau));
    if (Math.abs(this.t - this.x) < 0.02) { this.x = this.t; return false; }
    return true;
  };
  Lamp.prototype.flash = function (v) { if (!motion.reduced && v > this.x) this.x = v; };
  Lamp.prototype.jump = function (x) { this.x = this.t = x; };

  /* ───────────── the pointer: position and speed, shared by every object ───────────── */

  var ptr = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0, inside: false, touch: false, down: false, up: 0 };
  var sceneFns = [];
  function sceneTick(dt, t) {
    if (t - ptr.t > 40) { var k = Math.exp(-dt * 7); ptr.vx *= k; ptr.vy *= k; }
    for (var i = 0; i < sceneFns.length; i++) sceneFns[i](dt, t);
    return sceneFns.length > 0 && !motion.reduced;
  }
  function scene(fn) { sceneFns.push(fn); run(sceneTick); }
  function track(e) {
    var t = now(), dt = t - ptr.t;
    if (ptr.t && dt > 0 && dt < 120) {
      ptr.vx += ((e.clientX - ptr.x) / Math.max(8, dt) * 1000 - ptr.vx) * 0.4;
      ptr.vy += ((e.clientY - ptr.y) / Math.max(8, dt) * 1000 - ptr.vy) * 0.4;
    }
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = t; ptr.inside = true; ptr.touch = e.pointerType === "touch";
    if (sceneFns.length) run(sceneTick);
  }
  D.addEventListener("pointermove", track, { passive: true });
  D.addEventListener("pointerdown", function (e) { ptr.down = true; track(e); }, { passive: true });
  function lift() { ptr.down = false; ptr.up = now(); }
  D.addEventListener("pointerup", lift, { passive: true });
  D.addEventListener("pointercancel", lift, { passive: true });
  D.documentElement.addEventListener("pointerleave", function () { ptr.inside = false; });

  /* ───────────── the energy bus: every event is an impulse with a place and a power ─────────────
     kind: "ui" (a press, a release), "data" (a value changed), "stream" (the model is writing).
     pulse: true flashes the contour of the module the impulse was born in.
     In this skin an impulse is a load on the supply: the traces carry a surge, the other modules sag. */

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

  /* ───────────── sound: synthesised, no files. Off until someone turns it on. ─────────────
     Every mechanical event asks for a cue. The cue is always reported to listeners (sound.on),
     and is heard only after sound.enable(true), which also creates the AudioContext. */

  var sound = (function () {
    var ctx = null, master = null, buf = null, on = false, heard = [], lastAt = {};
    function ensure() {
      if (ctx) return true;
      var AC = W.AudioContext || W.webkitAudioContext;
      if (!AC) return false;
      try {
        ctx = new AC();
        master = ctx.createGain(); master.gain.value = api.volume; master.connect(ctx.destination);
        var n = Math.floor(ctx.sampleRate * 0.4), d;
        buf = ctx.createBuffer(1, n, ctx.sampleRate); d = buf.getChannelData(0);
        for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      } catch (err) { ctx = null; return false; }
      return true;
    }
    function env(g, t, peak, dur) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + 0.0015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    function noise(t, o) {
      var src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = buf; f.type = o.type || "bandpass"; f.frequency.value = o.f; f.Q.value = o.q || 1;
      env(g, t, o.gain, o.dur);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t, Math.random() * 0.3); src.stop(t + o.dur + 0.03);
    }
    function tone(t, o) {
      var osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = o.type || "sine"; osc.frequency.setValueAtTime(o.f0, t);
      if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
      env(g, t, o.gain, o.dur);
      osc.connect(g); g.connect(master);
      osc.start(t); osc.stop(t + o.dur + 0.03);
    }
    var voices = {
      keyDown: function (t, g) { noise(t, { f: 2400, q: 1.2, dur: 0.018, gain: 0.5 * g }); tone(t, { f0: 170, f1: 90, dur: 0.035, gain: 0.35 * g }); },
      keyUp:   function (t, g) { noise(t, { f: 3600, q: 1.4, dur: 0.012, gain: 0.3 * g }); tone(t, { f0: 240, f1: 150, dur: 0.02, gain: 0.14 * g }); },
      toggle:  function (t, g) { noise(t, { f: 1700, q: 0.9, dur: 0.014, gain: 0.5 * g }); noise(t + 0.022, { f: 900, q: 1.1, dur: 0.03, gain: 0.55 * g }); tone(t + 0.022, { f0: 210, f1: 110, dur: 0.05, gain: 0.4 * g }); },
      tick:    function (t, g) { noise(t, { f: 5200, q: 2.5, dur: 0.006, gain: 0.22 * g }); },
      relay:   function (t, g) { noise(t, { f: 1300, q: 0.8, dur: 0.02, gain: 0.6 * g }); tone(t, { f0: 120, f1: 70, dur: 0.06, gain: 0.5 * g }); tone(t + 0.004, { f0: 2100, f1: 1900, dur: 0.07, gain: 0.06 * g, type: "triangle" }); },
      stop:    function (t, g) { tone(t, { f0: 130, f1: 70, dur: 0.05, gain: 0.45 * g }); noise(t, { f: 700, q: 0.7, dur: 0.02, gain: 0.25 * g, type: "lowpass" }); }
    };
    var api = {
      volume: 0.25,
      get enabled() { return on; },
      get context() { return ctx; },
      cues: ["keyDown", "keyUp", "toggle", "tick", "relay", "stop"],
      /* create and wake the AudioContext without making a sound. Browsers want this inside the user's gesture;
         call it from the click that is about to turn the sound on when enable() itself runs a moment later. */
      prime: function () {
        if (!ensure()) return false;
        if (ctx.state === "suspended" && ctx.resume) { try { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (err) {} }
        return true;
      },
      enable: function (v) {
        on = !!v && api.prime();
        return on;
      },
      on: function (fn) { heard.push(fn); return function () { var i = heard.indexOf(fn); if (i > -1) heard.splice(i, 1); }; },
      /* gain 0…1 is how hard the part landed */
      play: function (name, gain) {
        var t = now(), g = (gain == null ? 1 : clamp(gain, 0, 1.5)) * Math.min(1.2, motion.energy), played = false;
        if (lastAt[name] && t - lastAt[name] < 14) return false;   // two cues of one kind never stack
        lastAt[name] = t;
        if (on && ctx && voices[name] && g > 0.004) {
          try { master.gain.value = api.volume; voices[name](ctx.currentTime + 0.001, g); played = true; } catch (err) {}
        }
        for (var i = 0; i < heard.length; i++) heard[i]({ name: name, gain: g, played: played });
        return played;
      }
    };
    return api;
  })();

  /* ───────────── light: one lamp above the body. It is where the cursor is. ─────────────
     Every matte edge and every pane of glass that registers here gets the lamp's place in its own
     coordinates (--hw-mx, --hw-my) and its strength (--hw-la). The same clock sets the breath of the status LEDs. */

  var lampSpots = [], lampA = new Lamp(0, { up: 0.16, down: 0.5 }), lampSeen = -1, lampWas = 0, lampDirty = true, lampPool = null;
  function lampAdd(host, el, reach) { lampSpots.push({ host: host, el: el, reach: reach, rect: null, rt: 0, lit: false }); lampDirty = true; }
  function lampTick(dt, t) {
    var want = light.on && ptr.inside && (ptr.touch ? (ptr.down || t - ptr.up < 500) : true);
    lampA.t = want ? 1 : 0;
    var moving = lampA.step(dt);
    if (!moving && !lampDirty && ptr.t === lampSeen && lampA.x === lampWas) return;
    lampSeen = ptr.t; lampWas = lampA.x; lampDirty = false;
    var a = lampA.x;
    if (lampPool) {
      lampPool.style.opacity = a.toFixed(3);
      lampPool.style.transform = "translate3d(" + ptr.x.toFixed(0) + "px," + ptr.y.toFixed(0) + "px,0)";
    }
    for (var i = lampSpots.length - 1; i >= 0; i--) {
      var s = lampSpots[i];
      if (!s.host.isConnected) { lampSpots.splice(i, 1); continue; }
      if (a < 0.004) { if (s.lit) { s.lit = false; s.el.style.setProperty("--hw-la", "0"); } continue; }
      if (!s.rect || t - s.rt > 300) { s.rect = s.host.getBoundingClientRect(); s.rt = t; }
      var r = s.rect, dx = ptr.x < r.left ? r.left - ptr.x : ptr.x > r.right ? ptr.x - r.right : 0, dy = ptr.y < r.top ? r.top - ptr.y : ptr.y > r.bottom ? ptr.y - r.bottom : 0;
      var d = Math.sqrt(dx * dx + dy * dy), f = d < s.reach ? 1 - d / s.reach : 0;
      f = f * f * a;
      if (f < 0.004) { if (s.lit) { s.lit = false; s.el.style.setProperty("--hw-la", "0"); } continue; }
      s.lit = true;
      s.el.style.setProperty("--hw-mx", (ptr.x - r.left).toFixed(0) + "px");
      s.el.style.setProperty("--hw-my", (ptr.y - r.top).toFixed(0) + "px");
      s.el.style.setProperty("--hw-la", f.toFixed(3));
    }
  }
  function lampStale() { for (var i = 0; i < lampSpots.length; i++) lampSpots[i].rect = null; lampDirty = true; }
  W.addEventListener("scroll", lampStale, { passive: true });
  W.addEventListener("resize", lampStale);

  var light = {
    period: motion.lightPeriod,
    on: true,
    apply: function () { D.documentElement.style.setProperty("--hw-breath", this.period + "ms"); },
    start: function () { this.on = true; this.apply(); lampDirty = true; if (sceneFns.length) run(sceneTick); },
    stop: function () { this.on = false; lampDirty = true; if (sceneFns.length) run(sceneTick); }
  };
  light.apply();
  scene(lampTick);

  if (mq) {
    var onMq = function (e) { motion.reduced = !!e.matches; lampDirty = true; if (sceneFns.length) run(sceneTick); };
    if (mq.addEventListener) mq.addEventListener("change", onMq); else if (mq.addListener) mq.addListener(onMq);
  }

  function setEnergy(v) {
    motion.energy = clamp(+v || 0, 0, 1.6);
    D.documentElement.classList.toggle("hw-calm", motion.energy < 0.05);
    D.documentElement.style.setProperty("--hw-e", motion.energy.toFixed(2));
    if (sceneFns.length) run(sceneTick);
  }

  function rgbOf(el, name) {
    var p = h("i"); p.style.cssText = "position:absolute;width:0;height:0;color:var(" + name + ")";
    el.appendChild(p);
    var m = W.getComputedStyle(p).color.match(/[\d.]+/g);
    p.remove();
    return m ? m[0] + "," + m[1] + "," + m[2] : "236,235,230";
  }

  /* an LED: a lens with a light behind it. status: "positive" | "warning" | "negative" | "accent" | "busy" | "off";
     a driven LED has no status and takes its level from --lv. */
  function led(status, cls) {
    var e = h("i", "hw-led" + (cls ? " " + cls : ""));
    e.setAttribute("aria-hidden", "true");
    if (status) e.setAttribute("data-status", status);
    return e;
  }
  function level(el, v, cache) {
    var s = v < 0.004 ? "0" : v.toFixed(2);
    if (cache.lv !== s) { cache.lv = s; el.style.setProperty("--lv", s); }
  }
  /* a pane of glass catches the lamp */
  function glass(el, reach) {
    var g = h("i", "hw-glare"); g.setAttribute("aria-hidden", "true");
    el.appendChild(g);
    lampAdd(el, g, reach || 240);
    return g;
  }

  /* ───────────── the backplane: a trace is milled around every module, half a gutter away.
     Neighbouring traces meet in the gutters and make one network. It carries three things:
     the lamp's glint, the surge of every impulse of the bus, and the signal of the generation core. ───────────── */

  var cards = [], RING = 8;

  function rings() {   // page coordinates
    var out = [];
    for (var i = 0; i < cards.length; i++) {
      var el = cards[i].el;
      if (!el.isConnected) continue;
      var r = el.getBoundingClientRect();
      if (!r.width) continue;
      out.push({ l: r.left + W.scrollX - RING, t: r.top + W.scrollY - RING, r: r.right + W.scrollX + RING, b: r.bottom + W.scrollY + RING });
    }
    return out;
  }

  /* a route along the traces from a to b, as a list of points. Off the network it runs as a wire with one right angle. */
  function elbow(pts, x, y) {
    var p = pts[pts.length - 1], dx = x - p[0], dy = y - p[1];
    if (Math.abs(dx) > 2 && Math.abs(dy) > 2) pts.push(Math.abs(dx) >= Math.abs(dy) ? [x, p[1]] : [p[0], y]);
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) pts.push([x, y]);
  }
  function route(ax, ay, bx, by) {
    var R = rings(), n = R.length, out = [[ax, ay]], TOL = 2.5, i, j;
    if (!n) { elbow(out, bx, by); return out; }
    var nodes = [], adj = [], on = [];
    function node(x, y) {
      for (var q = 0; q < nodes.length; q++) if (Math.abs(nodes[q][0] - x) < TOL && Math.abs(nodes[q][1] - y) < TOL) return q;
      nodes.push([x, y]); adj.push([]); return nodes.length - 1;
    }
    function link(a, b, w) {
      if (a === b) return;
      if (w == null) w = Math.abs(nodes[a][0] - nodes[b][0]) + Math.abs(nodes[a][1] - nodes[b][1]);
      adj[a].push([b, w]); adj[b].push([a, w]);
    }
    function onRing(q, x, y) {
      if (x < q.l - TOL || x > q.r + TOL || y < q.t - TOL || y > q.b + TOL) return false;
      return Math.abs(x - q.l) < TOL || Math.abs(x - q.r) < TOL || Math.abs(y - q.t) < TOL || Math.abs(y - q.b) < TOL;
    }
    function put(ri, x, y) { var id = node(x, y); if (on[ri].indexOf(id) < 0) on[ri].push(id); return id; }
    function nearest(q, x, y) {   // the point of the trace q closest to (x, y)
      var cx = clamp(x, q.l, q.r), cy = clamp(y, q.t, q.b);
      if (cx > q.l && cx < q.r && cy > q.t && cy < q.b) {
        var dl = cx - q.l, dr = q.r - cx, dt = cy - q.t, db = q.b - cy, m = Math.min(dl, dr, dt, db);
        if (m === dl) cx = q.l; else if (m === dr) cx = q.r; else if (m === dt) cy = q.t; else cy = q.b;
      }
      return [cx, cy, Math.abs(cx - x) + Math.abs(cy - y)];
    }
    var comp = [];
    function find(a) { while (comp[a] !== a) a = comp[a] = comp[comp[a]]; return a; }
    for (i = 0; i < n; i++) { on.push([]); comp.push(i); put(i, R[i].l, R[i].t); put(i, R[i].r, R[i].t); put(i, R[i].r, R[i].b); put(i, R[i].l, R[i].b); }
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
      var A = R[i], B = R[j], met = false;
      [[B.l, B.t], [B.r, B.t], [B.r, B.b], [B.l, B.b]].forEach(function (c) { if (onRing(A, c[0], c[1])) { put(i, c[0], c[1]); met = true; } });
      [[A.l, A.t], [A.r, A.t], [A.r, A.b], [A.l, A.b]].forEach(function (c) { if (onRing(B, c[0], c[1])) { put(j, c[0], c[1]); met = true; } });
      [[A, B, i, j], [B, A, j, i]].forEach(function (p) {   // a vertical side of one crossing a horizontal side of the other
        [p[0].l, p[0].r].forEach(function (vx) {
          [p[1].t, p[1].b].forEach(function (hy) {
            if (vx > p[1].l - TOL && vx < p[1].r + TOL && hy > p[0].t - TOL && hy < p[0].b + TOL) { put(p[2], vx, hy); put(p[3], vx, hy); met = true; }
          });
        });
      });
      if (met) comp[find(i)] = find(j);
    }
    /* traces that do not touch are bridged by the shortest straight jumper */
    var jumpers = [];
    for (var guard = 0; guard < n; guard++) {
      var best = null;
      for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) {
        if (find(i) === find(j)) continue;
        var a = R[i], b = R[j], gx = Math.max(a.l, b.l), hx = Math.min(a.r, b.r), gy = Math.max(a.t, b.t), hy2 = Math.min(a.b, b.b), jp = null;
        if (hx - gx > 4) { var mx = (gx + hx) / 2; jp = a.b < b.t ? [mx, a.b, mx, b.t] : [mx, a.t, mx, b.b]; }
        else if (hy2 - gy > 4) { var my = (gy + hy2) / 2; jp = a.r < b.l ? [a.r, my, b.l, my] : [a.l, my, b.r, my]; }
        else jp = [a.r < b.l ? a.r : a.l, a.b < b.t ? a.b : a.t, a.r < b.l ? b.l : b.r, a.b < b.t ? b.t : b.b];
        var len = Math.abs(jp[0] - jp[2]) + Math.abs(jp[1] - jp[3]);
        if (!best || len < best.len) best = { i: i, j: j, p: jp, len: len };
      }
      if (!best) break;
      jumpers.push([put(best.i, best.p[0], best.p[1]), put(best.j, best.p[2], best.p[3]), best.len]);
      comp[find(best.i)] = find(best.j);
    }
    var pa = null, pb = null, ia = 0, ib = 0;
    for (i = 0; i < n; i++) {
      var qa = nearest(R[i], ax, ay), qb = nearest(R[i], bx, by);
      if (!pa || qa[2] < pa[2]) { pa = qa; ia = i; }
      if (!pb || qb[2] < pb[2]) { pb = qb; ib = i; }
    }
    var src = put(ia, pa[0], pa[1]), dst = put(ib, pb[0], pb[1]);
    for (i = 0; i < n; i++) {
      var q = R[i], wq = q.r - q.l, hq = q.b - q.t;
      var along = on[i].map(function (id) {
        var x = nodes[id][0], y = nodes[id][1];
        var s = Math.abs(y - q.t) < TOL && x < q.r - TOL ? x - q.l : Math.abs(x - q.r) < TOL && y < q.b - TOL ? wq + (y - q.t) : Math.abs(y - q.b) < TOL && x > q.l + TOL ? wq + hq + (q.r - x) : 2 * wq + hq + (q.b - y);
        return [s, id];
      }).sort(function (u, v) { return u[0] - v[0]; });
      for (j = 0; j < along.length; j++) link(along[j][1], along[(j + 1) % along.length][1]);
    }
    for (i = 0; i < jumpers.length; i++) link(jumpers[i][0], jumpers[i][1], jumpers[i][2] * 1.5);
    /* Dijkstra over a few dozen nodes */
    var dist = [], prev = [], done = [], m = nodes.length;
    for (i = 0; i < m; i++) { dist.push(Infinity); prev.push(-1); done.push(false); }
    dist[src] = 0;
    for (var it = 0; it < m; it++) {
      var u = -1;
      for (i = 0; i < m; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0 || dist[u] === Infinity || u === dst) break;
      done[u] = true;
      for (j = 0; j < adj[u].length; j++) { var e2 = adj[u][j]; if (dist[u] + e2[1] < dist[e2[0]]) { dist[e2[0]] = dist[u] + e2[1]; prev[e2[0]] = u; } }
    }
    if (dist[dst] === Infinity) { elbow(out, bx, by); return out; }
    var chain = [];
    for (i = dst; i > -1; i = prev[i]) chain.push(nodes[i]);
    chain.reverse();
    elbow(out, chain[0][0], chain[0][1]);
    for (i = 1; i < chain.length; i++) out.push([chain[i][0], chain[i][1]]);
    elbow(out, bx, by);
    return out;
  }

  var fields = [];
  function Field(host, o) {
    o = assign({ fixed: false }, o);
    var cv = h("canvas", "hw-field" + (o.fixed ? " hw-field--fixed" : ""));
    cv.setAttribute("aria-hidden", "true");
    host.insertBefore(cv, host.firstChild);
    var ctx = cv.getContext && cv.getContext("2d");
    if (!ctx) return null;
    var acc = rgbOf(host, "--accent"), lit = rgbOf(host, "--sheen");
    var w = 0, hh = 0, dpr = 1, surges = [], dirty = true, sig = "", sigT = 0, seen = -1, la = -1;

    function size() {
      dpr = Math.min(2, W.devicePixelRatio || 1);
      w = o.fixed ? W.innerWidth : host.clientWidth;
      hh = o.fixed ? W.innerHeight : host.clientHeight;
      cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(hh * dpr));
      if (!o.fixed) { cv.style.width = w + "px"; cv.style.height = hh + "px"; }
      dirty = true;
    }
    bus.on(function (ev) {
      surges.push({ x: ev.px, y: ev.py, t0: ev.t, p: ev.power, a: ev.kind !== "ui" });
      if (surges.length > 14) surges.shift();
    });

    function trace(R, ox, oy, dy) {
      ctx.beginPath();
      for (var i = 0; i < R.length; i++) {
        var x = R[i].l - ox, y = R[i].t - oy + dy, ww = R[i].r - R[i].l, hq = R[i].b - R[i].t, r = 4;
        ctx.moveTo(x + r, y); ctx.lineTo(x + ww - r, y); ctx.lineTo(x + ww, y + r); ctx.lineTo(x + ww, y + hq - r);
        ctx.lineTo(x + ww - r, y + hq); ctx.lineTo(x + r, y + hq); ctx.lineTo(x, y + hq - r); ctx.lineTo(x, y + r); ctx.closePath();
      }
    }

    function draw(dt, t) {
      if (!w || !hh) return;
      var e = en(), i, trail = core.trail;
      if (t - sigT > 250) {   // the layout may have moved under a resting field
        sigT = t;
        var s = "";
        for (i = 0; i < cards.length; i++) { var cr = cards[i].el.getBoundingClientRect(); s += (cr.left + W.scrollX | 0) + "," + (cr.top + W.scrollY | 0) + "," + (cr.width | 0) + "," + (cr.height | 0) + ";"; }
        if (s !== sig) { sig = s; dirty = true; }
      }
      for (i = surges.length - 1; i >= 0; i--) if (t - surges[i].t0 > 1500) surges.splice(i, 1);
      var lampOn = lampA.x > 0.01 && !ptr.touch;
      if (!dirty && !surges.length && !trail.length && ptr.t === seen && lampA.x === la) return;
      seen = ptr.t; la = lampA.x; dirty = false;

      var ox = W.scrollX, oy = W.scrollY, R = rings(), g;
      if (!o.fixed) { var hr = host.getBoundingClientRect(); ox += hr.left; oy += hr.top; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, hh);
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      /* the groove and its lower lip */
      trace(R, ox, oy, 0); ctx.lineWidth = 3; ctx.strokeStyle = "rgba(0,0,0,0.55)"; ctx.stroke();
      trace(R, ox, oy, 1.5); ctx.lineWidth = 1; ctx.strokeStyle = "rgba(255,255,255,0.05)"; ctx.stroke();
      if (lampOn) {
        var mx = ptr.x - (o.fixed ? 0 : ox - W.scrollX), my = ptr.y - (o.fixed ? 0 : oy - W.scrollY);
        g = ctx.createRadialGradient(mx, my, 0, mx, my, 220);
        g.addColorStop(0, "rgba(" + lit + "," + (0.3 * lampA.x).toFixed(3) + ")"); g.addColorStop(1, "rgba(" + lit + ",0)");
        trace(R, ox, oy, 1.5); ctx.lineWidth = 1; ctx.strokeStyle = g; ctx.stroke();
      }
      /* every impulse is a surge: a front that runs out along the traces at the speed the sag travels */
      for (i = 0; i < surges.length; i++) {
        var sg = surges[i], age = (t - sg.t0) / 1000;
        if (age < 0 || e <= 0) continue;
        var rad = 20 + motion.waveSpeed * age, al = clamp(sg.p * 1.5, 0.12, 1) * Math.pow(1 - age / 1.5, 1.6) * Math.min(1.3, e), col = sg.a ? acc : lit;
        var cx = sg.x - ox, cy = sg.y - oy, r0 = Math.max(0, rad - 90), r1 = rad + 16;
        g = ctx.createRadialGradient(cx, cy, r0, cx, cy, r1);
        g.addColorStop(0, "rgba(" + col + ",0)"); g.addColorStop((rad - r0) / (r1 - r0) * 0.96, "rgba(" + col + "," + al.toFixed(3) + ")"); g.addColorStop(1, "rgba(" + col + ",0)");
        trace(R, ox, oy, 0);
        ctx.lineWidth = 5; ctx.globalAlpha = 0.22; ctx.strokeStyle = g; ctx.stroke();
        ctx.lineWidth = 1.5; ctx.globalAlpha = 1; ctx.stroke();
      }
      /* the signal of the core leaves an afterglow where it ran */
      if (trail.length > 1) {
        for (i = 1; i < trail.length; i++) {
          var a0 = Math.exp(-(t - trail[i].t) / 300);
          if (a0 < 0.02 || trail[i].cut) continue;
          ctx.beginPath(); ctx.moveTo(trail[i - 1].x - ox, trail[i - 1].y - oy); ctx.lineTo(trail[i].x - ox, trail[i].y - oy);
          ctx.strokeStyle = "rgba(" + acc + "," + (a0 * 0.22).toFixed(3) + ")"; ctx.lineWidth = 6; ctx.stroke();
          ctx.strokeStyle = "rgba(" + acc + "," + a0.toFixed(3) + ")"; ctx.lineWidth = 1.75; ctx.stroke();
        }
      }
    }

    /* a tap or a click on the bare chassis sends a surge down the traces */
    host.addEventListener("pointerdown", function (e) { if (e.target === host) bus.emit({ x: e.clientX, y: e.clientY, power: 0.3, kind: "ui", quiet: true }); });
    size();
    if (W.ResizeObserver && !o.fixed) new ResizeObserver(size).observe(host);
    W.addEventListener("resize", size);
    if (o.fixed) W.addEventListener("scroll", function () { dirty = true; if (motion.reduced) draw(0, now()); }, { passive: true });
    if (motion.reduced) draw(0, now()); else scene(draw);
    var f = { el: cv, redraw: function () { dirty = true; if (motion.reduced) draw(0, now()); } };
    fields.push(f);
    return f;
  }
  function redrawFields() { for (var i = 0; i < fields.length; i++) fields[i].redraw(); }

  /* ───────────── the generation core: a signal. It runs along the traces at a constant speed,
     turns at right angles, enters the module the model is writing and stays on the part being written. ───────────── */

  var core = (function () {
    var el = null, a = new Lamp(0, { up: 0.04, down: 0.22 });
    var px = 0, py = 0, path = null, s = 0, speed = 0, target = null, off = { x: 0, y: 0 }, shown = false, waiters = [], trail = [], cut = false;
    function ensure() {
      if (el) return;
      el = h("div", "hw-core"); el.setAttribute("aria-hidden", "true"); el.appendChild(h("i"));
      D.body.appendChild(el);
    }
    function measure(pts) {
      var len = 0, acc = [0];
      for (var i = 1; i < pts.length; i++) { len += Math.abs(pts[i][0] - pts[i - 1][0]) + Math.abs(pts[i][1] - pts[i - 1][1]); acc.push(len); }
      return { pts: pts, acc: acc, len: len };
    }
    function at(p, d) {
      var i = 1;
      while (i < p.acc.length - 1 && p.acc[i] < d) i++;
      var seg = p.acc[i] - p.acc[i - 1], f = seg > 0 ? clamp((d - p.acc[i - 1]) / seg, 0, 1) : 1;
      return [p.pts[i - 1][0] + (p.pts[i][0] - p.pts[i - 1][0]) * f, p.pts[i - 1][1] + (p.pts[i][1] - p.pts[i - 1][1]) * f, i];
    }
    function aim(x, y) {   // page coordinates
      if (motion.reduced || !shown) { px = x; py = y; path = null; return; }
      path = measure(route(px, py, x, y)); s = 0;
      if (path.len < 1) { px = x; py = y; path = null; return; }
      speed = path.len / clamp(path.len / 2100, 0.1, 0.62);
    }
    function home() {
      if (!target) return null;
      if (!target.isConnected) { target = null; return null; }
      var r = target.getBoundingClientRect();
      return [r.left + r.width / 2 + off.x + W.scrollX, r.top + r.height / 2 + off.y + W.scrollY];
    }
    function tick(dt, t) {
      var moving = false, i;
      if (path) {
        var was = at(path, s);
        s += speed * dt;
        var p = at(path, Math.min(s, path.len));
        /* corners the signal has passed go into the afterglow, so the trail turns where the trace turns */
        for (i = was[2]; i < p[2]; i++) trail.push({ x: path.pts[i][0], y: path.pts[i][1], t: t, cut: cut }), cut = false;
        px = p[0]; py = p[1];
        trail.push({ x: px, y: py, t: t, cut: cut }); cut = false;
        if (s >= path.len) path = null;
        moving = true;
      } else {
        var hm = home();
        if (hm) {
          if (Math.abs(hm[0] - px) + Math.abs(hm[1] - py) > 120) { aim(hm[0], hm[1]); moving = true; }   // the part moved away: follow it along the traces
          else { px = hm[0]; py = hm[1]; }
        }
      }
      while (trail.length && (t - trail[0].t > 1400 || trail.length > 90)) trail.shift();
      var lit = a.step(dt);
      el.style.opacity = clamp(a.x, 0, 1).toFixed(3);
      el.style.transform = "translate3d(" + (px - W.scrollX).toFixed(1) + "px," + (py - W.scrollY).toFixed(1) + "px,0)";
      for (i = waiters.length - 1; i >= 0; i--) if (!path || t > waiters[i].until) waiters.splice(i, 1)[0].done();
      return moving || lit || shown || waiters.length > 0 || trail.length > 0;
    }
    function arrive(ms) {
      return new Promise(function (done) {
        if (motion.reduced) { done(); return; }
        waiters.push({ done: done, until: now() + (ms || 1400) }); run(tick);
      });
    }
    return {
      trail: trail,
      show: function (pt) { ensure(); if (pt) { px = pt.x + W.scrollX; py = pt.y + W.scrollY; path = null; cut = true; } shown = true; a.t = 1; run(tick); },
      hide: function () { if (!el) return; shown = false; target = null; path = null; a.t = 0; run(tick); },
      to: function (x, y) { ensure(); target = null; aim(x + W.scrollX, y + W.scrollY); run(tick); return arrive(); },
      follow: function (node, ox, oy) {
        ensure(); target = node; off = { x: ox || 0, y: oy || 0 };
        var hm = home(); if (hm) aim(hm[0], hm[1]);
        run(tick); return arrive();
      },
      beat: function (power) {
        if (!el || !shown || motion.reduced) return;
        bus.emit({ x: px - W.scrollX, y: py - W.scrollY, power: power || 0.2, kind: "stream", quiet: true });
        el.classList.remove("is-beat"); void el.offsetWidth; el.classList.add("is-beat");
      },
      get x() { return px - W.scrollX; },
      get y() { return py - W.scrollY; }
    };
  })();

  /* ───────────── Surface: a cast module bolted to the chassis ─────────────
     It never sways. An impulse from elsewhere reaches it as a sag of the supply: its LEDs and displays dim
     for a moment and come back, later the farther it stands. A strong one makes it chatter by half a pixel. */

  bus.on(function (ev) {
    if (ev.quiet) return;
    var e = en1();
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i], r = c.el.getBoundingClientRect();
      if (!r.width) continue;
      if (ev.x >= r.left && ev.x <= r.right && ev.y >= r.top && ev.y <= r.bottom) { if (ev.pulse) c.pulse(ev); continue; }
      var pw = ev.power - 0.18;
      if (pw <= 0 || e <= 0) continue;
      var dx = r.left + r.width / 2 - ev.x, dy = r.top + r.height / 2 - ev.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      var ex = ev.x < r.left ? r.left - ev.x : ev.x > r.right ? ev.x - r.right : 0, ey = ev.y < r.top ? r.top - ev.y : ev.y > r.bottom ? ev.y - r.bottom : 0;
      var depth = clamp(pw / (1 + d / 320) * 1.5, 0, 0.75) * e;
      if (depth < 0.03) continue;
      c.sag(depth, ev.t + Math.sqrt(ex * ex + ey * ey) / motion.waveSpeed * 1000, ev.power >= 0.6 ? [dx / d, dy / d] : null);
    }
  });

  function warmth(w, e) {   // the supply of a module that has just been switched on, 0…1
    if (e <= 0.05) return clamp(w / 0.18, 0, 1);
    if (w < 0.03) return 0;
    if (w < 0.09) return 0.6;
    if (w < 0.14) return 0.1;
    if (w < 0.22) return 0.85;
    if (w < 0.27) return 0.4;
    var p = clamp((w - 0.27) / (motion.warmMs / 1000 - 0.27), 0, 1);
    return 0.4 + 0.6 * (1 - (1 - p) * (1 - p));
  }

  function module(el, o) {
    var lampEl = h("i", "hw-card__lamp"), pip = led(o.status === undefined ? "positive" : o.status, "hw-card__led");
    lampEl.setAttribute("aria-hidden", "true"); lampEl.appendChild(h("b")); lampEl.appendChild(h("b"));
    el.insertBefore(pip, el.firstChild); el.insertBefore(lampEl, el.firstChild);
    if (o.glint) lampAdd(el, lampEl, 480);
    var status = pip.getAttribute("data-status") || "off", busyOn = false, off = false;
    var queue = [], dips = [], warm = 0, shake = null, railS = "", timers = [];

    function tick(dt, t) {
      var busy = false, e = en1(), r = 1, i;
      for (i = queue.length - 1; i >= 0; i--) if (t >= queue[i].at) {
        var q = queue.splice(i, 1)[0];
        dips.push({ t0: t, d: q.d });
        if (q.dir && !shake) shake = { t0: t, x: q.dir[0], y: q.dir[1] };
      }
      if (queue.length) busy = true;
      for (i = dips.length - 1; i >= 0; i--) {
        var age = (t - dips[i].t0) / 1000, hold = motion.sagMs / 1000 * 0.3;
        if (age > 0.7) { dips.splice(i, 1); continue; }
        r = Math.min(r, 1 - dips[i].d * (age < hold ? 1 : Math.exp(-(age - hold) / (motion.sagMs / 1000 * 0.7))));
        busy = true;
      }
      if (warm) {
        var w = (t - warm) / 1000;
        if (w >= motion.warmMs / 1000) warm = 0; else { r = Math.min(r, warmth(w, e)); busy = true; }
      }
      if (off) r = 0;
      var s = r > 0.995 ? "" : r.toFixed(3);
      if (s !== railS) { railS = s; if (s) el.style.setProperty("--hw-rail", s); else el.style.removeProperty("--hw-rail"); }
      /* the chassis is heavy: a strong event is a chatter of half a pixel at most */
      if (shake) {
        var sa = (t - shake.t0) / 1000;
        if (sa > 0.16 || e <= 0) { shake = null; el.style.transform = ""; }
        else {
          var amp = 0.5 * e * Math.exp(-sa / 0.05) * Math.cos(sa * 2 * Math.PI * 42);
          el.style.transform = "translate3d(" + (shake.x * amp).toFixed(2) + "px," + (shake.y * amp).toFixed(2) + "px,0)";
          busy = true;
        }
      }
      return busy;
    }
    function later(fn, ms) { timers.push(W.setTimeout(fn, ms)); }
    function clear() { while (timers.length) W.clearTimeout(timers.pop()); }
    function flag(cls, ms) {
      el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
      W.setTimeout(function () { el.classList.remove(cls); }, ms);
    }

    var c = {
      el: el,
      /* the supply of this module dips by depth (0…1) at time at */
      sag: function (depth, at, dir) { if (motion.reduced) return; queue.push({ d: clamp(depth, 0, 0.9), at: at || 0, dir: dir || null }); run(tick); },
      kick: function (vx, vy, at) {
        var v = Math.sqrt(vx * vx + vy * vy) || 1;
        c.sag(clamp(v / 260, 0, 0.75), at, v > 60 ? [vx / v, vy / v] : null);
      },
      pulse: function () {
        if (motion.reduced) return;
        flag("is-pulse", 700);
        pip.classList.remove("is-flare"); void pip.offsetWidth; pip.classList.add("is-flare");
      },
      streaming: function (on) {
        busyOn = !!on && !motion.reduced;
        pip.setAttribute("data-status", busyOn ? "busy" : status);
        el.classList.toggle("is-streaming", busyOn);
      },
      /* the status LED in the corner of the module */
      status: function (name) { status = name || "off"; if (!busyOn) pip.setAttribute("data-status", status); },
      hide: function () { clear(); off = true; warm = 0; el.classList.remove("is-born"); el.classList.add("is-off"); railS = "0"; el.style.setProperty("--hw-rail", "0"); },
      /* switching on: the relay closes, the LEDs run a self-test outward from origin, the displays warm up */
      birth: function (origin) {
        clear(); off = false;
        el.classList.remove("is-off", "is-born");
        if (motion.reduced) { railS = ""; el.style.removeProperty("--hw-rail"); return; }
        warm = now(); shake = { t0: warm, x: 0, y: 1 };
        sound.play("relay");
        flag("is-born", 900);
        var leds = [].slice.call(el.querySelectorAll(".hw-led")).map(function (n) {
          var r = n.getBoundingClientRect();
          return [origin ? Math.abs(r.left - origin.x) + Math.abs(r.top - origin.y) : 0, n];
        });
        if (origin) leds.sort(function (a, b) { return a[0] - b[0]; });
        leds.slice(0, 12).forEach(function (p, i) {
          later(function () { p[1].classList.add("is-test"); }, 90 + i * 45);
          later(function () { p[1].classList.remove("is-test"); }, 200 + i * 45);
        });
        run(tick);
      },
      patch: function () { emitFrom(el, { power: 0.5, kind: "data", pulse: true }); }
    };
    cards.push(c);
    redrawFields();
    return c;
  }

  function Surface(el, o) {
    o = assign({ level: "card", glint: true, physics: true, field: true }, o);
    if (o.level === "backdrop") {
      el.classList.add("hw-backdrop");
      if (!lampPool && o.glint) { lampPool = h("i", "hw-lamp"); lampPool.setAttribute("aria-hidden", "true"); el.insertBefore(lampPool, el.firstChild); }
      return { el: el, field: o.field ? Field(el, { fixed: o.field === "viewport" }) : null };
    }
    if (o.level === "inset") { el.classList.add("hw-inset"); return { el: el }; }
    el.classList.add("hw-card");
    if (!o.physics) {
      if (o.glint) { var lm = h("i", "hw-card__lamp"); lm.setAttribute("aria-hidden", "true"); lm.appendChild(h("b")); lm.appendChild(h("b")); el.insertBefore(lm, el.firstChild); lampAdd(el, lm, 480); }
      return { el: el };
    }
    return module(el, o);
  }

  /* ───────────── Text: silkscreen on the panel, a display with a block cursor, a tag with an LED ───────────── */

  function Text(el, o) {
    o = assign({ style: "", tone: "ink", reveal: false, live: false, mode: "print", status: null }, o);
    el.classList.add("hw-text");
    if (o.style) el.classList.add("text-" + o.style);
    if (o.tone && o.tone !== "ink") el.classList.add("hw-text--" + o.tone);
    if (o.text != null) el.textContent = o.text;
    var original = null, timer = 0, st = 0, liveEl = null, tagLed = null, glare = null;
    if (o.mode === "display") { el.classList.add("hw-text--display"); glare = glass(el, 200); }
    if (o.mode === "tag") {
      el.classList.add("hw-tag");
      tagLed = led(o.status || "off"); el.insertBefore(tagLed, el.firstChild);
    }
    function lead() {   // the parts that are not text go back where they belong
      if (tagLed) el.insertBefore(tagLed, el.firstChild);
      if (liveEl) el.insertBefore(liveEl, tagLed ? tagLed.nextSibling : el.firstChild);
      if (glare) el.appendChild(glare);
    }
    function put(text) { el.textContent = text; lead(); }
    function plain() { var s = ""; for (var n = el.firstChild; n; n = n.nextSibling) if (n !== tagLed && n !== liveEl && n !== glare) s += n.textContent; return s; }

    function restore() {
      W.clearTimeout(timer); W.clearTimeout(st);
      el.removeAttribute("aria-busy");
      if (original !== null) { put(original); original = null; }
    }
    /* a finished text switches on line by line, like a backlight starting */
    function reveal() {
      restore();
      if (motion.reduced) return;
      var text = plain(), parts = text.split(/(\s+)/), words = [];
      if (!text) return;
      original = text;
      put("");
      parts.forEach(function (p) {
        if (!p) return;
        if (/^\s+$/.test(p)) { el.insertBefore(D.createTextNode(" "), glare); return; }
        var w = h("span", "", p); w.style.display = "inline-block"; el.insertBefore(w, glare); words.push(w);
      });
      var lines = [], top = null;
      words.forEach(function (w) {
        var t = w.offsetTop;
        if (top === null || Math.abs(t - top) > 2) { lines.push([]); top = t; }
        lines[lines.length - 1].push(w.textContent);
      });
      put("");
      lines.forEach(function (ws, i) { var l = h("span", "hw-line", ws.join(" ")); l.style.setProperty("--i", i); el.insertBefore(l, glare); });
      timer = W.setTimeout(restore, 420 + lines.length * 70);
    }
    /* the text arrives token by token; a block cursor stands after the last one and the core sits on it */
    function stream(text, opt) {
      opt = assign({ rate: 15, core: true }, opt);
      restore();
      return new Promise(function (done) {
        if (motion.reduced) { put(text); done(); return; }
        var parts = text.split(/(\s+)/).filter(Boolean), i = 0, n = 0, tail = h("span", "hw-tail");
        original = text;
        put(""); el.insertBefore(tail, glare); el.setAttribute("aria-busy", "true");
        if (opt.core) core.follow(tail, 0, 0);
        (function next() {
          if (i >= parts.length) { tail.classList.add("is-idle"); st = W.setTimeout(function () { restore(); }, 900); done(); return; }
          var p = parts[i++], space = /^\s+$/.test(p);
          if (space) el.insertBefore(D.createTextNode(" "), tail);
          else { el.insertBefore(h("span", "hw-token", p), tail); if (opt.core && n++ % 5 === 0) core.beat(0.1); }
          st = W.setTimeout(next, space ? 0 : 1000 / opt.rate * (0.55 + Math.random() * 0.9));
        })();
      });
    }
    function setLive(on) {
      if (on && !liveEl) { liveEl = led("accent", "hw-live"); lead(); }
      else if (!on && liveEl) { liveEl.remove(); liveEl = null; }
    }
    function setStatus(name) {
      if (!tagLed) return;
      var was = tagLed.getAttribute("data-status");
      tagLed.setAttribute("data-status", name || "off");
      if (was !== (name || "off") && !motion.reduced) { tagLed.classList.remove("is-flare"); void tagLed.offsetWidth; tagLed.classList.add("is-flare"); }
    }
    if (o.live) setLive(true);
    if (o.reveal) reveal();
    return { el: el, reveal: reveal, stream: stream, setLive: setLive, setStatus: setStatus, set: function (t) { restore(); put(t); } };
  }

  /* ───────────── Number: a seven-segment display ─────────────
     The glyphs are the system's own: seven chamfered bars on a 60 × 100 cell, leaning five degrees.
     A digit does not move. Its segments are lamps: they come on in a frame and go out over a fifth of a second,
     so every change leaves a ghost of the digit before. A digit that has just changed burns brighter, in accent. */

  var SEGS = {
    a: "8,6 14,0 46,0 52,6 46,12 14,12",
    b: "54,8 60,14 60,42 54,48 48,42 48,14",
    c: "54,52 60,58 60,86 54,92 48,86 48,58",
    d: "8,94 14,88 46,88 52,94 46,100 14,100",
    e: "6,52 12,58 12,86 6,92 0,86 0,58",
    f: "6,8 12,14 12,42 6,48 0,42 0,14",
    g: "8,50 14,44 46,44 52,50 46,56 14,56"
  };
  var SEG_KEYS = ["a", "b", "c", "d", "e", "f", "g"];
  var GLYPHS = { "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abfgcd", "-": "g", " ": "" };
  var ARROW = '<svg class="hw-delta__arrow" viewBox="0 0 8 8" aria-hidden="true"><path d="M4 .8 7.6 7H.4z"/></svg>';

  function segCell(kind) {
    var point = kind === "point" || kind === "comma";
    var svg = sv("svg", { "class": "hw-seg" + (point ? " hw-seg--point" : ""), viewBox: point ? "-6 -5 30 110" : "-6 -5 78 110", "aria-hidden": "true" });
    var lean = sv("g", { transform: "translate(9 0) skewX(-5)" }), rail = sv("g", { "class": "hw-seg__rail" }), mains = sv("g", { "class": "hw-seg__mains" });
    var halo = sv("g", { "class": "hw-seg__halo" }), litG = sv("g", { "class": "hw-seg__lit" });
    var shapes = point ? [kind === "comma" ? "1,88 13,88 13,100 7,112 1,112 5,100 1,100" : "1,88 13,88 13,100 1,100"] : SEG_KEYS.map(function (k) { return SEGS[k]; });
    var ghost = sv("path", { "class": "hw-seg__ghost", d: shapes.map(function (p) { return "M" + p.split(" ").join("L") + "Z"; }).join("") });
    var cell = { el: svg, lit: [], halo: [], lamps: [], hot: new Lamp(0, motion.lamps.hot), haloG: halo, want: null, due: 0, ch: " ", drawn: [], hotS: "" };
    shapes.forEach(function (p) {
      var hl = sv("polygon", { points: p, opacity: 0 }), lt = sv("polygon", { points: p, opacity: 0 });
      halo.appendChild(hl); litG.appendChild(lt);
      cell.halo.push(hl); cell.lit.push(lt); cell.lamps.push(new Lamp(0, motion.lamps.segment)); cell.drawn.push("0");
    });
    mains.appendChild(halo); mains.appendChild(litG); rail.appendChild(mains);
    lean.appendChild(ghost); lean.appendChild(rail); svg.appendChild(lean);
    return cell;
  }
  function segShow(cell, ch) {   // which lamps should be on
    cell.ch = ch;
    var on = cell.lamps.length === 1 ? (ch === " " ? "" : "a") : (GLYPHS[ch] || "");
    for (var i = 0; i < cell.lamps.length; i++) cell.lamps[i].t = on.indexOf(SEG_KEYS[i]) > -1 ? 1 : 0;
  }
  function segStep(cell, dt) {
    var m = false, i;
    for (i = 0; i < cell.lamps.length; i++) if (cell.lamps[i].step(dt)) m = true;
    if (cell.hot.step(dt)) m = true;
    for (i = 0; i < cell.lamps.length; i++) {
      var s = cell.lamps[i].x < 0.01 ? "0" : cell.lamps[i].x.toFixed(2);
      if (s !== cell.drawn[i]) { cell.drawn[i] = s; cell.lit[i].setAttribute("opacity", s); cell.halo[i].setAttribute("opacity", s); }
    }
    var hs = cell.hot.x < 0.01 ? "0" : cell.hot.x.toFixed(2);
    if (hs !== cell.hotS) { cell.hotS = hs; cell.el.style.setProperty("--hot", hs); }
    return m;
  }
  function segJump(cell, ch) {
    segShow(cell, ch);
    for (var i = 0; i < cell.lamps.length; i++) cell.lamps[i].jump(cell.lamps[i].t);
    cell.hot.jump(0); cell.want = null;
    segStep(cell, 0);
  }

  function NumberView(el, o) {
    o = assign({ value: 0, decimals: 0, prefix: "", suffix: "", unit: "", group: ",", point: ".", style: "", intro: false, delta: null, deltaDecimals: 1, deltaSuffix: "%", emit: true, flash: true, bezel: null, digits: 0 }, o);
    el.classList.add("hw-num");
    if (o.style) el.classList.add("number-" + o.style);
    if (o.bezel === null) o.bezel = o.style === "hero" || o.style === "lg";
    el.textContent = "";
    el.setAttribute("role", "img");

    var preEl = h("span", "hw-num__affix", o.prefix), intEl = h("span", "hw-num__int");
    var fracEl = h("span", "hw-num__frac"), sufEl = h("span", "hw-num__affix", o.suffix), unitEl = h("span", "hw-num__unit", o.unit);
    var valEl = h("span", "hw-num__value");
    valEl.appendChild(preEl); valEl.appendChild(intEl);
    if (o.decimals > 0) valEl.appendChild(fracEl);
    valEl.appendChild(sufEl); valEl.appendChild(unitEl);
    el.appendChild(valEl);
    if (o.bezel) { el.classList.add("hw-num--bezel"); glass(valEl, 200); }

    var intCols = [], fracCols = [], pointCell = null, value = 0, chip = null, chipLed = null, delta = null, lastEmit = 0, roll = null;

    function layoutInt(n) {
      while (intCols.length < n) intCols.push(segCell());
      while (intCols.length > n) intCols.pop().el.remove();
      intEl.textContent = "";
      for (var i = n - 1; i >= 0; i--) {
        intEl.appendChild(intCols[i].el);
        if (i > 0 && i % 3 === 0 && o.group) intEl.appendChild(h("span", "hw-seg--gap" + (/^\s$/.test(o.group) ? "" : " hw-seg--mark")));
      }
    }
    function label(v) {
      var fx = Math.abs(v).toFixed(o.decimals).split("."), s = fx[0].replace(/\B(?=(\d{3})+(?!\d))/g, o.group);
      var out = (v < 0 ? "\u2212" : "") + o.prefix + s + (fx[1] ? o.point + fx[1] : "") + o.suffix + (o.unit ? " " + o.unit : "");
      if (delta !== null) out += ", " + (delta > 0 ? "+" : delta < 0 ? "\u2212" : "") + Math.abs(delta).toFixed(o.deltaDecimals).replace(".", o.point) + o.deltaSuffix;
      return out;
    }
    function chars(v) {   // the characters of the integer part, lowest place first, padded to the cell count
      var fx = Math.abs(v).toFixed(o.decimals).split("."), s = fx[0];
      if (v < 0) s = "-" + s;
      return { ints: s, frac: fx[1] || "" };
    }
    function tick(dt, t) {
      var busy = false, all = fracCols.concat(intCols), i;
      if (roll) {   // the counter runs up to its value at the gate rate of the display
        var p = (t - roll.t0) / roll.ms;
        if (p >= 1) { var to = roll.to; roll = null; show(to, false, true); }
        else if (p >= 0 && t - roll.last >= 33) { roll.last = t; show(roll.to * (1 - Math.pow(1 - p, 3)), true, false); }
        busy = true;
      }
      for (i = 0; i < all.length; i++) {
        var c = all[i];
        if (c.want !== null) {
          if (t >= c.due) { segShow(c, c.want); c.want = null; } else busy = true;
        }
        if (segStep(c, dt)) busy = true;
      }
      if (pointCell && segStep(pointCell, dt)) busy = true;
      return busy;
    }
    /* put a value on the cells. keep: the cell count stays; hot: changed digits flare */
    function show(v, keep, hot, immediate) {
      var ch = chars(v), ints = ch.ints, n = keep ? Math.max(intCols.length, ints.length) : Math.max(ints.length, o.digits), t = now(), order = 0, i, c;
      if (n !== intCols.length) layoutInt(n);
      if (o.decimals > 0 && fracCols.length !== o.decimals) {
        fracEl.textContent = "";
        pointCell = segCell(o.point === "," ? "comma" : "point"); segJump(pointCell, "."); fracEl.appendChild(pointCell.el);
        fracCols = [];
        for (var f = 0; f < o.decimals; f++) { var fc = segCell(); fracCols.push(fc); fracEl.appendChild(fc.el); }
      }
      function put(col, d) {
        if (immediate) segJump(col, d);
        else {
          var was = col.want !== null ? col.want : col.ch;
          if (was !== d) {
            if (hot && o.flash && d !== " ") col.hot.flash(en1());
            col.want = d; col.due = keep ? 0 : t + Math.min(order * motion.staggerMs, 200);   // the gate of a running counter latches every cell at once
          }
        }
        order++;
      }
      for (i = fracCols.length - 1; i >= 0; i--) put(fracCols[i], ch.frac.charAt(i));
      for (i = 0; i < intCols.length; i++) { c = intCols[i]; put(c, i < ints.length ? ints.charAt(ints.length - 1 - i) : " "); }
    }
    function set(v, opt) {
      opt = opt || {};
      v = +v || 0;
      var prev = value;
      value = v;
      var immediate = !!opt.immediate || motion.reduced;
      roll = null;
      show(v, false, true, immediate);
      if (opt.delta !== undefined) setDelta(opt.delta);
      el.setAttribute("aria-label", label(v));
      if (!immediate) {
        var rel = Math.abs(v - prev) / Math.max(Math.abs(prev), 1e-9), t = now();
        if (!opt.quiet && rel > 0 && o.emit && opt.emit !== false && t - lastEmit > 260 && rel > 0.0005) {
          lastEmit = t;
          emitFrom(valEl, { power: clamp(0.12 + rel * 5, 0.12, 0.6), kind: "data", pulse: rel > 0.01 });
        }
        run(tick);
      }
    }
    function setDelta(d) {
      if (d === null) { if (chip) { chip.remove(); chip = null; } delta = null; return; }
      d = +d || 0;
      if (!chip) {
        chip = h("span", "hw-delta hw-tag"); chipLed = led("off");
        chip.appendChild(chipLed); chip.insertAdjacentHTML("beforeend", ARROW); chip.appendChild(h("span"));
        el.appendChild(chip);
      }
      var dir = d > 0 ? "up" : d < 0 ? "down" : "flat", changed = delta !== null && d !== delta;
      delta = d;
      chip.setAttribute("data-dir", dir);
      chipLed.setAttribute("data-status", d > 0 ? "positive" : d < 0 ? "negative" : "off");
      chip.lastChild.textContent = (d > 0 ? "+" : d < 0 ? "\u2212" : "") + Math.abs(d).toFixed(o.deltaDecimals).replace(".", o.point) + o.deltaSuffix;
      if (changed && !motion.reduced) { chipLed.classList.remove("is-flare"); void chipLed.offsetWidth; chipLed.classList.add("is-flare"); }
      el.setAttribute("aria-label", label(value));
    }
    function format(f) {
      if (f.prefix != null) { o.prefix = f.prefix; preEl.textContent = f.prefix; }
      if (f.suffix != null) { o.suffix = f.suffix; sufEl.textContent = f.suffix; }
      if (f.unit != null) { o.unit = f.unit; unitEl.textContent = f.unit; }
      el.setAttribute("aria-label", label(value));
    }
    /* a display that has just been switched on: lamp test on every cell, then the counter runs up and latches */
    function intro(v) {
      var target = v == null ? value : v, i;
      value = target;
      el.setAttribute("aria-label", label(target));
      if (motion.reduced || en() <= 0) { show(target, false, false, true); return; }
      show(target, false, false, true);
      var all = fracCols.concat(intCols);
      for (i = 0; i < all.length; i++) { segJump(all[i], " "); all[i].want = "8"; all[i].due = 0; }
      roll = { t0: now() + 170, ms: 560, to: target, last: 0 };
      run(tick);
    }

    set(o.value, { immediate: true });
    if (o.intro) intro(o.value);
    if (o.delta !== null) setDelta(o.delta);

    return { el: el, set: set, setDelta: setDelta, format: format, intro: intro, get value() { return value; } };
  }

  /* ───────────── Button: a key ─────────────
     A hard cap on a return spring over a switch. It travels 2.6 px between two stops and lands on both with a click.
     The side wall under the cap collapses as it goes down. The LED in the cap warms up before the cursor arrives. */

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
      if (near !== b.near) { b.near = near; b.aim(); }
    }
  }
  function watch(b) { liveBtns.push(b); if (!proxOn) { proxOn = true; scene(proximity); } }

  function Button(el, o) {
    o = assign({ variant: "secondary", size: "md", sheen: false, magnetic: true, mode: "key" }, o);
    if (o.mode === "toggle") return Toggle(el, o);
    el.classList.add("hw-btn", "hw-btn--" + o.variant);
    if (o.size === "sm") el.classList.add("hw-btn--sm");
    if (o.sheen) el.setAttribute("data-sheen", "");
    if (o.label != null) el.textContent = o.label;
    if (el.tagName === "BUTTON" && !el.getAttribute("type")) el.setAttribute("type", "button");
    if (o.icon) el.insertBefore(icon(o.icon), el.firstChild);
    var lens = led(null, "hw-btn__led");
    el.insertBefore(lens, el.firstChild);
    if (!o.magnetic) return { el: el };

    el.setAttribute("data-hw-live", "");
    var K = motion.bodies.key, T = o.variant === "ghost" ? 1.2 : K.travel, S = motion.springs.key;
    var y = new Body(0, { k: S.k, c: S.c, min: 0, max: T, rest: K.rest, eps: 0.004 }), glow = new Lamp(0, motion.lamps.led);
    var b = { el: el, rect: null, rectT: 0, over: false, down: false, near: 0, aim: aim };
    var base = o.sheen ? 0.5 : 0, cache = {}, drawn = "", armed = false, hold = false;
    y.t = -0.6;   // the return spring holds the cap against its upper stop
    y.onStop = function (side, speed) {
      if (armed && speed > 14) sound.play(side > 0 ? "keyDown" : "keyUp", clamp(speed / 130, 0.1, 1));   // a rebound lands quieter
      if (side > 0 && hold) { hold = false; if (!b.down) aim(); }
    };

    function aim() {
      var dn = b.down || hold;   // a quick tap still takes the cap all the way down
      y.t = dn ? T + 0.6 : -0.6;
      glow.t = dn ? 1 : b.over ? 0.55 : Math.max(base, 0.42 * b.near);
      run(tick);
    }
    function tick(dt) {
      var m = y.step(dt), g = glow.step(dt);
      var s = y.x < 0.005 ? "" : y.x.toFixed(2);
      if (s !== drawn) {
        drawn = s;
        el.style.transform = s ? "translate3d(0," + s + "px,0)" : "";
        el.style.setProperty("--hw-kt", (y.x / T).toFixed(3));
      }
      level(lens, glow.x, cache);
      return m || g;
    }
    function spot(e) {
      if (!b.rect) { b.rect = el.getBoundingClientRect(); b.rectT = now(); }
      el.style.setProperty("--hw-bx", (e.clientX - b.rect.left).toFixed(0) + "px");
      el.style.setProperty("--hw-by", (e.clientY - b.rect.top).toFixed(0) + "px");
    }
    function up(fire) {
      if (!b.down) return;
      b.down = false; el.classList.remove("is-pressed");
      if (fire && !motion.reduced) emitFrom(el, { power: 0.45, kind: "ui", pulse: true });
      aim();
    }
    function press() { if (el.disabled) return; armed = true; b.down = true; hold = !motion.reduced; el.classList.add("is-pressed"); aim(); }
    el.addEventListener("pointerenter", function (e) {
      if (el.disabled || e.pointerType === "touch") return;
      b.rect = el.getBoundingClientRect(); b.rectT = now(); b.over = true; b.near = 0; spot(e); aim();
    });
    el.addEventListener("pointermove", function (e) { if (b.over) spot(e); });
    el.addEventListener("pointerleave", function () { b.over = false; b.rect = null; up(false); aim(); });
    el.addEventListener("pointerdown", press);
    el.addEventListener("pointerup", function () { up(true); });
    el.addEventListener("pointercancel", function () { b.over = false; up(false); aim(); });
    el.addEventListener("keydown", function (e) { if ((e.key === "Enter" || e.key === " ") && !e.repeat) press(); });
    el.addEventListener("keyup", function (e) { if (e.key === "Enter" || e.key === " ") up(true); });

    watch(b);
    if (base) { glow.jump(base); level(lens, base, cache); }
    return {
      el: el,
      /* a key that has just been generated: it is held down with its LED on, then let go */
      pop: function (delay) {
        if (motion.reduced) { el.style.opacity = ""; return; }
        el.style.opacity = "0";
        W.setTimeout(function () {
          el.style.opacity = "";
          if (el.disabled) return;   // a locked key stays down
          armed = true; y.x = T; y.v = 0; glow.flash(1); aim();
        }, delay || 0);
      },
      hide: function () { el.style.opacity = "0"; }
    };
  }

  /* Toggle, a mode of Button: a lever with two detents. An over-centre spring holds it against either stop.
     Pushed past the dead point it throws itself across, lands on the far stop and bounces once. */
  function Toggle(el, o) {
    o = assign({ on: false, size: "md", status: "positive", label: null, onChange: null }, o);
    var text = o.label != null ? o.label : el.textContent;
    el.classList.add("hw-toggle");
    if (o.size === "sm") el.classList.add("hw-toggle--sm");
    if (el.tagName === "BUTTON" && !el.getAttribute("type")) el.setAttribute("type", "button");
    el.setAttribute("role", "switch");
    el.textContent = "";
    var svg = sv("svg", { "class": "hw-toggle__sw", viewBox: "0 0 44 26", "aria-hidden": "true" });
    svg.appendChild(sv("circle", { "class": "hw-toggle__plate", cx: 22, cy: 13, r: 12 }));
    svg.appendChild(sv("polygon", { "class": "hw-toggle__nut", points: "30.5,13 26.25,20.36 17.75,20.36 13.5,13 17.75,5.64 26.25,5.64" }));
    svg.appendChild(sv("circle", { "class": "hw-toggle__bore", cx: 22, cy: 13, r: 4.6 }));
    var cast = sv("line", { "class": "hw-toggle__cast", x1: 22, y1: 15.5, x2: 22, y2: 15.5 });
    var shaft = sv("line", { "class": "hw-toggle__shaft", x1: 22, y1: 13, x2: 22, y2: 13 }), tip = sv("circle", { "class": "hw-toggle__tip", cx: 22, cy: 13, r: 4.6 }), shine = sv("circle", { "class": "hw-toggle__shine", cx: 22, cy: 11.6, r: 1.6 });
    svg.appendChild(cast); svg.appendChild(shaft); svg.appendChild(tip); svg.appendChild(shine);
    var lens = led("off", "hw-toggle__led"), lab = h("span", "hw-toggle__label", text);
    el.appendChild(svg); el.appendChild(lens); el.appendChild(lab);

    var L = motion.bodies.lever, on = !!o.on, drag = null, act = 0, drawn = "", thud = 0;
    var x = new Body(on ? 1 : -1, { c: L.c, min: -1, max: 1, rest: L.rest, eps: 0.0006 });
    x.force = function (p) {
      var a = L.k * p;                                   // away from the centre, toward the nearer stop
      if (act) a += act * L.k * L.push;                  // the finger
      if (drag) a += 2600 * (drag.hand - p) - 60 * x.v;  // the hand holds the lever
      return a;
    };
    x.onStop = function (side, speed) { thud = Math.max(thud, speed); };

    function state(v, silent) {
      if (v === on) return;
      on = v;
      paintState();
      if (!silent) {
        if (!motion.reduced) emitFrom(el, { power: 0.34, kind: "ui", pulse: true });
        if (o.onChange) o.onChange(on, el);
      }
    }
    function paintState() {
      el.setAttribute("aria-checked", String(on));
      lens.setAttribute("data-status", on ? o.status : "off");
    }
    function paint() {
      var s = x.x.toFixed(3);
      if (s === drawn) return;
      drawn = s;
      var px = 22 + Math.sin(x.x * 0.66) * 21.5;   // the lever swings ±38° toward the viewer; what is seen is its projection
      shaft.setAttribute("x2", px.toFixed(2)); tip.setAttribute("cx", px.toFixed(2)); cast.setAttribute("x2", px.toFixed(2)); shine.setAttribute("cx", (px - x.x * 1.2).toFixed(2));
    }
    var silentNext = false;
    function tick(dt) {
      var was = x.x, m = x.step(dt);
      if (act && x.x * act > 0.12) act = 0;                    // past the dead point the spring takes over
      if ((was <= 0) !== (x.x <= 0) || (!m && (x.x > 0) !== on)) { var q = silentNext; silentNext = false; state(x.x > 0, q); }
      if (thud) { sound.play("toggle", clamp(thud / 12, 0.12, 1)); thud = 0; }   // the contact switches before the lever lands
      paint();
      return m || !!drag || !!act;
    }
    function go(v, silent) {
      if (motion.reduced) { x.jump(v ? 1 : -1); paint(); state(v, silent); return; }
      silentNext = !!silent;
      act = v ? 1 : -1;
      run(tick);
    }
    el.addEventListener("pointerdown", function (e) {
      if (e.button || el.disabled) return;
      drag = { x0: e.clientX, from: x.x, hand: x.x, moved: false };
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    });
    el.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x0;
      if (Math.abs(dx) > 3) drag.moved = true;
      if (drag.moved) { drag.hand = clamp(drag.from + dx / 9, -1.15, 1.15); act = 0; run(tick); }
    });
    function end(e) {
      if (!drag) return;
      var moved = drag.moved;
      drag = null;
      if (!moved && e.type === "pointerup") go(!on); else run(tick);
    }
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("click", function (e) { if (e.detail === 0) go(!on); });   // keyboard and assistive tech
    paintState(); paint();
    return {
      el: el,
      get on() { return on; },
      set: function (v, silent) { v = !!v; if (v !== on || act) go(v, silent); },
      toggle: function () { go(!on); }
    };
  }

  /* Tabs: interlocked keys, like the band selector of a radio. The key that is in stays latched 2 px down with its LED on.
     Pressing another one releases the bar: the old key jumps out and knocks on its upper stop. */
  function Tabs(el, o) {
    o = assign({ size: "sm", onChange: null }, o);
    el.classList.add("hw-tabs");
    if (!el.getAttribute("role")) el.setAttribute("role", "group");
    var btns = [].slice.call(el.querySelectorAll("button")), K = motion.bodies.tab, S = motion.springs.latch, keys = [], active = 0, armed = false;
    btns.forEach(function (bt, i) {
      Button(bt, { variant: "secondary", size: o.size, magnetic: false });
      bt.classList.add("hw-tabs__tab");
      if (bt.getAttribute("aria-pressed") === "true") active = i;
      var k = { el: bt, lens: bt.querySelector(".hw-led"), y: new Body(0, { k: S.k, c: S.c, min: 0, max: K.travel, rest: K.rest, eps: 0.004 }), glow: new Lamp(0, motion.lamps.led), held: false, cache: {}, drawn: "", bottom: 0 };
      k.y.onStop = function (side, speed) { if (armed && speed > 14) sound.play(side > 0 ? "keyDown" : "keyUp", clamp(speed / 130, 0.1, 0.9)); };
      keys.push(k);
      bt.addEventListener("pointerdown", function (e) { if (e.button || bt.disabled) return; armed = true; k.held = true; aim(); });
      bt.addEventListener("pointerup", function () { k.held = false; aim(); });
      bt.addEventListener("pointerleave", function () { k.held = false; aim(); });
      bt.addEventListener("pointercancel", function () { k.held = false; aim(); });
      bt.addEventListener("click", function () { armed = true; select(i); });
    });
    function aim() {
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i], t = now();
        k.y.t = k.held || t < k.bottom ? K.travel + 0.6 : i === active ? K.latch : -0.6;
        k.glow.t = i === active ? 1 : k.held ? 0.5 : 0;
      }
      run(tick);
    }
    function tick(dt, t) {
      var m = false;
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (k.bottom && t >= k.bottom) { k.bottom = 0; k.y.t = k.held ? K.travel + 0.6 : i === active ? K.latch : -0.6; }
        if (k.bottom) m = true;
        if (k.y.step(dt)) m = true;
        if (k.glow.step(dt)) m = true;
        var s = k.y.x < 0.005 ? "" : k.y.x.toFixed(2);
        if (s !== k.drawn) { k.drawn = s; k.el.style.transform = s ? "translate3d(0," + s + "px,0)" : ""; k.el.style.setProperty("--hw-kt", (k.y.x / K.travel).toFixed(3)); }
        level(k.lens, k.glow.x, k.cache);
      }
      return m;
    }
    function select(i, silent) {
      if (i === active || !keys[i]) return;
      active = i;
      btns.forEach(function (bt, j) { bt.setAttribute("aria-pressed", String(j === i)); });
      keys[i].bottom = now() + 70;   // it goes to the bottom first, then comes back up to the latch
      aim();
      if (!silent) { emitFrom(btns[i], { power: 0.3, kind: "ui" }); if (o.onChange) o.onChange(i, btns[i]); }
    }
    btns.forEach(function (bt, j) { bt.setAttribute("aria-pressed", String(j === active)); });
    if (keys[active]) { keys[active].y.jump(K.latch); keys[active].glow.jump(1); }
    aim();
    return { el: el, select: select, get index() { return active; } };
  }

  /* ───────────── Slider: a fader ─────────────
     A cap with mass in a milled slot. Under the hand it is rigid; a detent holds it until the hand has gone
     a third of a step, then it clicks over. Thrown, it slides and dry friction stops it. An end stop is hard.
     Along the track runs a ladder of LEDs with a dot that holds the peak. mode "knob" bends the same body into
     an encoder with a ring of LEDs. */

  function Slider(el, o) {
    o = assign({ min: 0, max: 100, step: 1, value: 50, ticks: null, decimals: null, prefix: "", suffix: "", point: ".", group: ",", label: "", bubble: true, flick: true, onInput: null, onChange: null, mode: "fader" }, o);
    if (o.decimals === null) o.decimals = (String(o.step).split(".")[1] || "").length;
    var knob = o.mode === "knob", B = knob ? motion.bodies.knob : motion.bodies.fader, S = motion.springs;
    el.classList.add("hw-slider");
    if (knob) el.classList.add("hw-knob");
    el.textContent = "";

    var rail = h("div", knob ? "hw-knob__body" : "hw-slider__rail"), cap = h("div", knob ? "hw-knob__cap" : "hw-slider__cap");
    var ladder = h("div", knob ? "hw-knob__ring" : "hw-slider__ladder"), bubble = h("div", "hw-slider__bubble"), numEl = h("span");
    var showBubble = o.bubble && !knob;
    if (!knob) rail.appendChild(h("div", "hw-slider__slot"));
    if (knob) rail.appendChild(ladder);
    rail.appendChild(cap);
    if (showBubble) { bubble.appendChild(numEl); el.appendChild(bubble); }
    el.appendChild(rail);
    if (!knob) el.appendChild(ladder);
    cap.setAttribute("role", "slider");
    cap.setAttribute("tabindex", "0");
    cap.setAttribute("aria-valuemin", o.min);
    cap.setAttribute("aria-valuemax", o.max);
    if (o.label) cap.setAttribute("aria-label", o.label);

    var num = showBubble ? NumberView(numEl, { value: o.value, decimals: o.decimals, prefix: o.prefix, suffix: o.suffix, point: o.point, group: o.group, style: "sm", emit: false, flash: false, bezel: false }) : null;
    var steps = Math.round((o.max - o.min) / o.step), detents = steps <= (knob ? 36 : 24);
    var Wd = knob ? B.throw : 0, R = knob ? 0 : 9, value = snapV(o.value), leds = [], pitch = 1;
    var xb = new Body(0, { rest: B.rest, eps: 0.02 }), show = new Lamp(0, motion.lamps.wake), wake = new Lamp(0.62, motion.lamps.wake), line = new Lamp(0.3, motion.lamps.led);
    var mode = "idle", grabbed = false, hand = 0, samples = [], dragging = false, hovered = false, focused = false, lastEmit = 0, pending = false;
    var pkX = 0, pkV = 0, pkHold = 0, capS = "", lineC = {}, bubS = "", start = null;

    xb.onStop = function (side, speed) { if (mode === "slide" && speed > 120) sound.play("stop", clamp(speed / 1400, 0.25, 1)); };

    function snapV(v) { var n = Math.round((v - o.min) / o.step); return clamp(+(o.min + n * o.step).toFixed(10), o.min, o.max); }
    function toX(v) { return R + (v - o.min) / (o.max - o.min) * Math.max(0, Wd - 2 * R); }
    function fromX(x) { return snapV(o.min + clamp((x - R) / Math.max(1, Wd - 2 * R), 0, 1) * (o.max - o.min)); }
    function aria() { cap.setAttribute("aria-valuenow", value); cap.setAttribute("aria-valuetext", o.prefix + value.toFixed(o.decimals).replace(".", o.point) + o.suffix); }
    /* under the hand a detent is a static curve: the cap hangs back near a step and jumps across the ridge between two */
    function warp(x) {
      if (!detents) return x;
      var u = (x - R) / pitch, n = Math.round(u), f = u - n, p = 1 + (B.warp - 1) * en1();
      return R + (n + (f < 0 ? -0.5 : 0.5) * Math.pow(Math.min(1, Math.abs(f) * 2), p)) * pitch;
    }
    function ridge(x) { return -B.detent * Math.sin(2 * Math.PI * (x - R) / pitch); }

    function build() {
      var n = o.ticks || (detents ? Math.min(steps + 1, knob ? 16 : 25) : knob ? 13 : 25);
      ladder.textContent = ""; leds = [];
      for (var i = 0; i < n; i++) {
        var t = h("i"), f = n > 1 ? i / (n - 1) : 0;
        if (i % 4 === 0 || i === n - 1) t.className = "is-major";
        if (knob) { var a = (-135 + 270 * f) * Math.PI / 180; t.style.left = (50 + 44 * Math.sin(a)).toFixed(2) + "%"; t.style.top = (50 - 44 * Math.cos(a)).toFixed(2) + "%"; }
        else t.style.left = (R + f * Math.max(0, Wd - 2 * R)).toFixed(2) + "px";
        ladder.appendChild(t);
        leds.push({ el: t, x: R + f * Math.max(0, Wd - 2 * R), lamp: new Lamp(0, motion.lamps.led), cache: {} });
      }
    }
    function paint(t) {
      if (!Wd) return;
      var s = xb.x.toFixed(2), i;
      if (s !== capS) {
        capS = s;
        if (knob) cap.style.transform = "rotate(" + (-135 + 270 * (xb.x / Wd)).toFixed(2) + "deg)";
        else cap.style.transform = "translate3d(" + s + "px,0,0)";
      }
      level(cap, line.x, lineC);
      if (showBubble) {
        var bs = s + "|" + show.x.toFixed(2);
        if (bs !== bubS) { bubS = bs; bubble.style.opacity = clamp(show.x, 0, 1).toFixed(2); bubble.style.transform = "translate3d(" + s + "px,0,0) translateX(-50%)"; }
      }
      var gap = leds.length > 1 ? leds[1].x - leds[0].x : 1, peak = pkX > xb.x + gap * 0.5 ? Math.round((pkX - R) / gap) : -1;
      for (i = 0; i < leds.length; i++) level(leds[i].el, i === peak ? 1 : leds[i].lamp.x * wake.x, leds[i].cache);
    }
    function tick(dt, t) {
      var m = false, was = xb.x, i;
      if (mode === "drag") {
        var goal = warp(hand);
        if (!grabbed) {   // the cap runs to where the track was pressed
          xb.k = S.seek.k; xb.c = S.seek.c; xb.mu = 0; xb.force = null; xb.t = clamp(goal, xb.min, xb.max);
          xb.step(dt);
          if (Math.abs(xb.x - xb.t) < 1.5 || motion.reduced) grabbed = true;
        }
        if (grabbed) { xb.x = clamp(goal, xb.min, xb.max); xb.v = dt > 0 ? (xb.x - was) / dt : 0; }
        m = true;
      } else if (mode === "slide") {   // thrown: mass against dry friction and the ridges of the detents
        xb.k = 0; xb.c = B.c; xb.mu = B.mu; xb.force = detents ? ridge : null;
        if (xb.step(dt)) m = true; else seat();
      } else if (mode === "seat" || mode === "motor") {
        if (xb.step(dt)) m = true; else { mode = "idle"; settle(); }
      }
      if ((mode === "drag" || mode === "slide") && Wd) setValue(fromX(xb.x), false, true);
      /* the peak dot holds where the cap has been, then falls */
      if (xb.x >= pkX || motion.reduced || en() <= 0) { pkX = xb.x; pkV = 0; pkHold = t + motion.peakHold; }
      else if (t > pkHold) { pkV += 2600 * dt; pkX -= pkV * dt; if (pkX <= xb.x) { pkX = xb.x; pkV = 0; } m = true; }
      else m = true;
      for (i = 0; i < leds.length; i++) {
        leds[i].lamp.t = leds[i].x <= xb.x + 0.5 ? 1 : 0;
        if (leds[i].lamp.step(dt)) m = true;
      }
      if (show.step(dt)) m = true;
      if (wake.step(dt)) m = true;
      if (line.step(dt)) m = true;
      paint(t);
      return m;
    }
    function seat() {   // friction has stopped it: the nearest detent pulls it in
      if (detents && Math.abs(xb.x - toX(value)) > 0.05) { mode = "seat"; xb.k = S.seek.k; xb.c = S.seek.c; xb.mu = 0; xb.force = null; xb.t = toX(value); xb.v = 0; }
      else { mode = "idle"; settle(); }
    }
    function settle() { if (pending) { pending = false; if (o.onChange) o.onChange(value); } }
    function aim() {
      var on = dragging || hovered || focused;
      show.t = on ? 1 : 0; wake.t = on ? 1 : 0.62; line.t = dragging ? 1 : on ? 0.7 : 0.3;
      el.classList.toggle("is-awake", on);
      run(tick);
    }
    /* byHand: the value follows the cap. Otherwise the cap is driven to the value, like a motorised fader. */
    function setValue(v, silent, byHand) {
      v = snapV(v);
      if (v === value) return;
      value = v;
      aria();
      if (num) num.set(v);
      if (!byHand) { mode = "motor"; xb.k = S.motor.k; xb.c = S.motor.c; xb.mu = 0; xb.force = null; xb.t = toX(v); }
      else if (detents) sound.play("tick", 0.8);
      if (!silent) {
        var t = now();
        if (t - lastEmit > 140) { lastEmit = t; emitFrom(cap, { power: 0.14, kind: "data" }); }
        if (o.onInput) o.onInput(v);
      }
      run(tick);
    }
    function local(e) {
      var r = rail.getBoundingClientRect();
      return knob ? (e.clientX - r.left) - (e.clientY - r.top) : (e.clientX - r.left) * (Wd / (r.width || 1));
    }

    rail.addEventListener("pointerdown", function (e) {
      if (e.button) return;
      dragging = true; pending = true; mode = "drag"; el.classList.add("is-dragging", "is-pointer");
      try { rail.setPointerCapture(e.pointerId); } catch (err) {}
      var p = local(e);
      if (knob) { start = { p: p, x: xb.x }; hand = xb.x; grabbed = true; }
      else { hand = p; grabbed = Math.abs(p - xb.x) <= R + 2; start = grabbed ? { p: p, x: xb.x } : null; if (grabbed) hand = xb.x; }
      samples = [{ x: hand, t: now() }];
      aim(); e.preventDefault();
      try { cap.focus({ preventScroll: true }); } catch (err2) {}
    });
    rail.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      var p = local(e);
      hand = start ? start.x + (p - start.p) : p;   // grabbed by the cap: it keeps the offset it was taken at
      samples.push({ x: clamp(hand, xb.min, xb.max), t: now() }); if (samples.length > 8) samples.shift();
      run(tick);
    });
    function release() {
      if (!dragging) return;
      dragging = false; start = null; el.classList.remove("is-dragging");
      /* the speed of the throw is the speed of the hand over its last 80 ms */
      var b = samples[samples.length - 1], a = b, v = 0, i;
      for (i = samples.length - 2; i >= 0 && b.t - samples[i].t <= 80; i--) a = samples[i];
      if (o.flick && grabbed && b.t > a.t && now() - b.t < 90) v = (b.x - a.x) / (b.t - a.t) * 1000;
      if ((v > 0 && xb.x >= xb.max - 0.01) || (v < 0 && xb.x <= xb.min + 0.01)) v = 0;   // it is already on the stop
      if (Math.abs(v) > 160 && !motion.reduced && en() > 0) { mode = "slide"; xb.v = clamp(v, -4200, 4200); }
      else { xb.v = 0; seat(); }
      if (!motion.reduced) emitFrom(cap, { power: 0.4, kind: "ui", pulse: true });
      aim();
    }
    rail.addEventListener("pointerup", release);
    rail.addEventListener("pointercancel", release);
    rail.addEventListener("pointerenter", function (e) { if (e.pointerType !== "touch") { hovered = true; aim(); } });
    rail.addEventListener("pointerleave", function () { hovered = false; aim(); });
    cap.addEventListener("focus", function () { focused = true; aim(); });
    cap.addEventListener("blur", function () { focused = false; el.classList.remove("is-pointer"); aim(); });
    cap.addEventListener("keydown", function (e) {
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
      e.preventDefault(); pending = true; setValue(v);
      if (detents && !motion.reduced) sound.play("tick", 0.8);
    });

    function measure() {
      var w = knob ? B.throw : rail.clientWidth;
      if (!w || (w === Wd && leds.length)) return;
      Wd = w; xb.min = R; xb.max = Wd - R; pitch = Math.max(1, (Wd - 2 * R) / Math.max(1, steps));
      build();
      xb.jump(toX(value)); pkX = xb.x; mode = "idle";
      for (var i = 0; i < leds.length; i++) leds[i].lamp.jump(leds[i].x <= xb.x + 0.5 ? 1 : 0);
      capS = ""; bubS = ""; paint(now());
    }
    if (W.ResizeObserver && !knob) new ResizeObserver(measure).observe(rail);
    measure(); aria();

    return {
      el: el,
      get value() { return value; },
      /* set from code; pass true to let onInput fire, as when a patch moves the cap */
      set: function (v, fire) { pending = false; setValue(v, !fire); },
      /* a fader that has just been generated calibrates: the cap runs up from the low end and the ladder follows */
      intro: function () {
        if (motion.reduced || !Wd) return;
        xb.x = toX(o.min); xb.v = 0; pkX = xb.x;
        for (var i = 0; i < leds.length; i++) leds[i].lamp.jump(0);
        mode = "motor"; xb.k = S.motor.k; xb.c = S.motor.c; xb.mu = 0; xb.force = null; xb.t = toX(value);
        run(tick);
      }
    };
  }

  /* ───────────── LineChart: a screen ─────────────
     mode "scope": a phosphor trace. New data is drawn by the beam from left to right while the old trace fades;
     under a moving hand every earlier trace is still glowing. A faint pulse runs the trace and lands on its end.
     mode "bars": a column of LED segments per point with meter ballistics: up at once, down slowly,
     and a peak segment that holds, shivers and falls. Nothing on the screen moves on a spring: it is all light. */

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
  function exact(v, o) {
    var fx = Math.abs(v).toFixed(o.decimals).split(".");
    return (v < 0 ? "\u2212" : "") + o.prefix + fx[0].replace(/\B(?=(\d{3})+(?!\d))/g, o.group) + (fx[1] ? o.point + fx[1] : "") + o.suffix + (o.unit ? " " + o.unit : "");
  }
  /* monotone cubic: the curve never overshoots the points it is given. Returns the tangents. */
  function tangents(p) {
    var n = p.length, dx = [], m = [], t = [], i;
    if (n < 2) return [0];
    for (i = 0; i < n - 1; i++) { dx[i] = p[i + 1][0] - p[i][0]; m[i] = (p[i + 1][1] - p[i][1]) / (dx[i] || 1); }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (i = 1; i < n - 1; i++) {
      if (m[i - 1] * m[i] <= 0) t[i] = 0;
      else { var w1 = 2 * dx[i] + dx[i - 1], w2 = dx[i] + 2 * dx[i - 1]; t[i] = (w1 + w2) / (w1 / m[i - 1] + w2 / m[i]); }
    }
    return t;
  }
  function trace2d(ctx, p, t) {
    ctx.beginPath();
    if (!p.length) return;
    ctx.moveTo(p[0][0], p[0][1]);
    for (var i = 0; i < p.length - 1; i++) {
      var k = (p[i + 1][0] - p[i][0]) / 3;
      ctx.bezierCurveTo(p[i][0] + k, p[i][1] + t[i] * k, p[i + 1][0] - k, p[i + 1][1] - t[i + 1] * k, p[i + 1][0], p[i + 1][1]);
    }
  }
  function yOn(p, t, x) {   // the height of the curve at x
    var n = p.length;
    if (!n) return 0;
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    var i = 0;
    while (i < n - 2 && p[i + 1][0] < x) i++;
    var hx = p[i + 1][0] - p[i][0], s = (x - p[i][0]) / (hx || 1), s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * p[i][1] + (s3 - 2 * s2 + s) * hx * t[i] + (-2 * s3 + 3 * s2) * p[i + 1][1] + (s3 - s2) * hx * t[i + 1];
  }

  function LineChart(el, o) {
    o = assign({ data: [], labels: null, domain: null, height: 240, ticks: 4, xTicks: 5, area: true, pulse: true, comet: true, draw: true, decimals: 0, prefix: "", suffix: "", unit: "", group: ",", point: ".", label: "", mode: "scope", rows: 16 }, o);
    el.classList.add("hw-chart");
    el.textContent = "";
    var cv = h("canvas"), ctx = cv.getContext("2d"), dot = led("accent", "hw-chart__dot");
    cv.setAttribute("role", "img");
    el.appendChild(cv); el.appendChild(dot); glass(el, 260);
    var pad = { l: 46, r: 16, t: 26, b: 26 }, Wd = 0, Ht = o.height, dpr = 1, data = o.data.slice(), sc = null;
    var ACC = rgbOf(el, "--accent"), INK = rgbOf(el, "--ink"), MUT = rgbOf(el, "--ink-muted"), DARK = rgbOf(el, "--on-ink");
    var FONT = '500 10px "Martian Mono", ui-monospace, monospace';

    /* scope */
    var old = [], sweep = null, lastSet = -1e9, warm = 0;
    /* bars */
    var lv = [], pk = [], pkV = [], pkHold = [], want = [], due = [], flash = [];
    /* shared */
    var cometT = -1, cometMs = motion.cometMs, cometCb = null, endGlow = new Lamp(0, { up: 0.01, down: 0.5 }), mkGlow = new Lamp(0, { up: 0.01, down: 0.5 });
    var hover = false, hi_i = -1, mkI = -1, timer = 0, started = false, dirty = true, drawing = o.draw && !motion.reduced, drawEnd = 0;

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
    function bars() { return o.mode === "bars"; }
    function plotW() { return Math.max(1, Wd - pad.l - pad.r); }
    function plotH() { return Math.max(1, Ht - pad.t - pad.b); }
    function xAt(i, n) {
      n = n || data.length;
      if (bars()) return pad.l + (i + 0.5) / Math.max(1, n) * plotW();
      return pad.l + (n > 1 ? i / (n - 1) : 0.5) * plotW();
    }
    function yAt(v, s) { s = s || sc; var span = (s.hi - s.lo) || 1; return pad.t + (1 - (v - s.lo) / span) * plotH(); }
    function points(d, s) { var p = []; for (var i = 0; i < d.length; i++) p.push([xAt(i, d.length), yAt(d[i], s)]); return p; }
    function rowsOf(v) { return clamp((v - sc.lo) / ((sc.hi - sc.lo) || 1), 0, 1) * o.rows; }
    function describe() {
      var n = data.length;
      cv.setAttribute("aria-label", (o.label ? o.label + ". " : "") + (n ? "Line chart, " + n + " points, from " + compact(data[0], o) + " to " + compact(data[n - 1], o) + "." : "Line chart, no data."));
    }

    function glow(p, t, a, w) {   // a trace is three strokes: haze, glow and the line itself
      if (a < 0.01 || p.length < 2) return;
      trace2d(ctx, p, t);
      if (a > 0.45) { ctx.strokeStyle = "rgba(" + ACC + "," + (0.1 * a).toFixed(3) + ")"; ctx.lineWidth = 8 * w; ctx.stroke(); }   // a faint trace has no haze
      ctx.strokeStyle = "rgba(" + ACC + "," + (0.26 * a).toFixed(3) + ")"; ctx.lineWidth = 3.6 * w; ctx.stroke();
      ctx.strokeStyle = "rgba(" + ACC + "," + a.toFixed(3) + ")"; ctx.lineWidth = 1.6 * w; ctx.stroke();
    }
    function spot(x, y, r, a) {
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(" + ACC + "," + (0.9 * a).toFixed(3) + ")"); g.addColorStop(0.35, "rgba(" + ACC + "," + (0.3 * a).toFixed(3) + ")"); g.addColorStop(1, "rgba(" + ACC + ",0)");
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.fillStyle = "rgba(255,255,255," + (0.9 * a).toFixed(3) + ")"; ctx.beginPath(); ctx.arc(x, y, 1.5, 0, 6.2832); ctx.fill();
    }
    function flagAt(x, top, text, strong) {   // a cursor carries its readout
      ctx.font = FONT;
      var w = Math.ceil(ctx.measureText(text).width) + 10, fx = clamp(x - w / 2, 2, Wd - w - 2);
      ctx.fillStyle = strong ? "rgba(" + INK + ",0.96)" : "rgba(" + INK + ",0.16)";
      ctx.fillRect(Math.round(fx), top, w, 15);
      ctx.fillStyle = strong ? "rgb(" + DARK + ")" : "rgba(" + INK + ",0.92)";
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText(text, Math.round(fx) + 5, top + 8);
    }

    function draw(t) {
      if (!Wd || !sc) return;
      var x0 = pad.l, x1 = Wd - pad.r, y0 = pad.t, y1 = Ht - pad.b, n = data.length, i, y, e = en();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, Wd, Ht);
      var lum = warm ? warmth((t - warm) / 1000, Math.min(1, e)) : 1;
      ctx.globalAlpha = lum;
      /* the graticule and its readouts */
      ctx.font = FONT; ctx.lineWidth = 1;
      for (i = 0; i < sc.ticks.length; i++) {
        y = Math.round(yAt(sc.ticks[i])) + 0.5;
        ctx.strokeStyle = "rgba(" + INK + ",0.075)"; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
        ctx.fillStyle = "rgba(" + MUT + ",0.95)"; ctx.textAlign = "right"; ctx.textBaseline = "middle";
        ctx.fillText(compact(sc.ticks[i], o), x0 - 9, y);
      }
      var lab = o.labels, k = Math.min(o.xTicks, n);
      if (n > 1) for (var j = 0; j < k; j++) {
        var xi = Math.round(j / Math.max(1, k - 1) * (n - 1)), x = Math.round(xAt(xi)) + 0.5;
        if (!bars()) { ctx.strokeStyle = "rgba(" + INK + ",0.045)"; ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y1); ctx.stroke(); }
        if (lab && lab[xi] != null) {
          ctx.fillStyle = "rgba(" + MUT + ",0.95)"; ctx.textBaseline = "alphabetic";
          ctx.textAlign = bars() ? "center" : j === 0 ? "left" : j === k - 1 ? "right" : "center";
          ctx.fillText(lab[xi], bars() ? x : j === 0 ? x0 : j === k - 1 ? x1 : x, Ht - 8);
        }
      }
      if (!bars()) for (i = 0; i < n; i++) {   // a tick per sample on the time axis
        ctx.strokeStyle = "rgba(" + INK + ",0.2)"; ctx.beginPath(); ctx.moveTo(Math.round(xAt(i)) + 0.5, y1 - 3); ctx.lineTo(Math.round(xAt(i)) + 0.5, y1 + 0.5); ctx.stroke();
      }

      var endX = 0, endY = 0, endA = 0;
      if (bars()) drawBars(t, x0, y1);
      else {
        /* the overshoot of a trace is cut 12 px outside the plot */
        ctx.save(); ctx.beginPath(); ctx.rect(x0 - 12, y0 - 12, x1 - x0 + 24, y1 - y0 + 24); ctx.clip();
        ctx.lineJoin = "round"; ctx.lineCap = "round";
        for (i = 0; i < old.length; i++) {
          var tr = old[i], oa = Math.exp(-(t - tr.t0) / 1000 / (motion.lamps.phosphor.down * (0.25 + 0.75 * Math.min(1.6, e)))) * 0.85;
          var op = points(tr.data, tr), ot = tangents(op);
          if (tr.upto < 1) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, x0 - 12 + (x1 - x0 + 24) * tr.upto, Ht); ctx.clip(); glow(op, ot, oa, 1); ctx.restore(); }
          else glow(op, ot, oa, 1);
        }
        var p = points(data, sc), tg = tangents(p), sp = sweep ? clamp((t - sweep.t0) / sweep.ms, 0, 1) : 1, head = x0 - 12 + (x1 - x0 + 24) * sp;
        if (n > 1) {
          ctx.save();
          if (sp < 1) { ctx.beginPath(); ctx.rect(0, 0, head, Ht); ctx.clip(); }
          if (o.area) {
            var g = ctx.createLinearGradient(0, y0, 0, y1);
            g.addColorStop(0, "rgba(" + ACC + ",0.13)"); g.addColorStop(1, "rgba(" + ACC + ",0)");
            trace2d(ctx, p, tg); ctx.lineTo(p[n - 1][0], y1); ctx.lineTo(p[0][0], y1); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
          }
          glow(p, tg, 1, 1);
          ctx.restore();
          if (sp < 1 && head > x0 && head < x1) spot(head, yOn(p, tg, head), 13, 1);          // the beam
          if (cometT >= 0) {                                                                 // the pulse
            var q = x0 + (x1 - x0) * Math.min(1, cometT / 0.862), tail = (x1 - x0) * 0.16;
            ctx.save(); ctx.beginPath(); ctx.rect(q - tail, 0, tail, Ht); ctx.clip();
            trace2d(ctx, p, tg);
            var cg = ctx.createLinearGradient(q - tail, 0, q, 0);
            cg.addColorStop(0, "rgba(255,255,255,0)"); cg.addColorStop(1, "rgba(255,255,255,0.75)");
            ctx.strokeStyle = cg; ctx.lineWidth = 2.4; ctx.stroke();
            ctx.restore();
            if (cometT < 0.862) spot(q, yOn(p, tg, q), 9, 0.8);
          }
          endX = p[n - 1][0]; endY = p[n - 1][1]; endA = sp >= 1 ? 1 : 0;
          if (endGlow.x > 0.01) spot(endX, endY, 10 + 16 * endGlow.x, endGlow.x);
        }
        ctx.restore();
      }

      /* cursors: the standing mark, and the one under the pointer */
      if (mkI > -1 && n > mkI) {
        var mx = Math.round(xAt(mkI)) + 0.5;
        ctx.strokeStyle = "rgba(" + INK + "," + (0.42 + 0.5 * mkGlow.x).toFixed(3) + ")"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(mx, y0 - 6); ctx.lineTo(mx, y1); ctx.stroke();
        ctx.fillStyle = "rgba(" + INK + ",0.9)"; ctx.beginPath(); ctx.moveTo(mx - 4, y1 + 1); ctx.lineTo(mx + 4, y1 + 1); ctx.lineTo(mx, y1 - 5); ctx.closePath(); ctx.fill();
        if (!(hover && hi_i > -1) && o.labels && o.labels[mkI] != null) flagAt(mx, 4, String(o.labels[mkI]), false);
      }
      if (hover && hi_i > -1 && n > hi_i) {
        var hx = Math.round(xAt(hi_i)) + 0.5, hy = bars() ? yAt(data[hi_i]) : yAt(data[hi_i]);
        ctx.strokeStyle = "rgba(" + INK + ",0.8)"; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(hx, y0 - 6); ctx.lineTo(hx, y1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(hx - 6, Math.round(hy) + 0.5); ctx.lineTo(hx + 6, Math.round(hy) + 0.5); ctx.stroke();
        flagAt(hx, 4, (o.labels && o.labels[hi_i] != null ? o.labels[hi_i] + "  " : "") + exact(data[hi_i], o), true);
      }
      ctx.globalAlpha = 1;
      /* the last sample is a live LED on the glass */
      var showDot = o.pulse && !bars() && endA > 0 && lum > 0.5;
      dot.style.visibility = showDot ? "" : "hidden";
      if (showDot) dot.style.transform = "translate3d(" + endX.toFixed(1) + "px," + endY.toFixed(1) + "px,0)";
    }

    function drawBars(t, x0, y1) {
      var n = data.length, R = o.rows, colW = plotW() / Math.max(1, n), cw = Math.max(3, Math.min(colW - 4, 22)), gap = 2, ch = (plotH() - (R - 1) * gap) / R, i, r;
      for (i = 0; i < n; i++) {
        var cx = Math.round(pad.l + colW * (i + 0.5) - cw / 2), L = lv[i] || 0, P = pk[i] || 0, top = Math.ceil(L - 0.02) - 1, pr = Math.ceil(P - 0.02) - 1;
        var loose = P - L > 0.3, fl = flash[i] || 0, hot = hover && hi_i === i ? 0.25 : 0;
        for (r = 0; r < R; r++) {
          var y = y1 - (r + 1) * ch - r * gap, b = clamp(L - r, 0, 1), isPeak = r === pr && (loose || r === top);
          if (isPeak) {
            /* the peak segment shivers while it hangs loose above its column */
            var shiver = loose ? 0.8 + 0.2 * Math.sin(t * 0.045 + i * 1.7) * Math.sin(t * 0.013 + i) : 1;
            ctx.fillStyle = "rgba(" + ACC + "," + (0.18 * shiver).toFixed(3) + ")"; ctx.fillRect(cx - 2, y - 2, cw + 4, ch + 4);
            ctx.fillStyle = "rgba(255," + (200 + 30 * shiver | 0) + ",170," + shiver.toFixed(3) + ")"; ctx.fillRect(cx, y, cw, ch);
          } else if (b > 0.03) {
            var a = clamp(0.3 + 0.62 * b + fl * 0.3 + hot, 0, 1);
            if (b > 0.5) { ctx.fillStyle = "rgba(" + ACC + ",0.1)"; ctx.fillRect(cx - 2, y - 2, cw + 4, ch + 4); }
            ctx.fillStyle = "rgba(" + ACC + "," + a.toFixed(3) + ")"; ctx.fillRect(cx, y, cw, ch);
          } else { ctx.fillStyle = "rgba(" + INK + "," + (0.05 + fl * 0.1).toFixed(3) + ")"; ctx.fillRect(cx, y, cw, ch); }
        }
      }
    }

    function tick(dt, t) {
      var busy = dirty, e = en(), i, n = data.length;
      dirty = false;
      if (warm) { if (t - warm >= motion.warmMs) warm = 0; busy = true; }
      if (sweep) { if (t - sweep.t0 >= sweep.ms) sweep = null; busy = true; }
      if (drawEnd) { if (t >= drawEnd) drawEnd = 0; busy = true; }
      for (i = old.length - 1; i >= 0; i--) { if (t - old[i].t0 > 1800 * (0.25 + 0.75 * Math.min(1.6, e)) || e <= 0) old.splice(i, 1); else busy = true; }
      if (bars()) {
        for (i = 0; i < n; i++) {
          if (want[i] != null && t >= due[i]) want[i] = null;
          var T = want[i] != null ? lv[i] : rowsOf(data[i]);
          if (want[i] != null) busy = true;
          if (e <= 0 || motion.reduced) { lv[i] = T; pk[i] = T; pkV[i] = 0; }
          else {
            if (lv[i] < T) { lv[i] = Math.min(T, lv[i] + 90 * dt); busy = true; }           // up at once
            else if (lv[i] > T) { lv[i] = Math.max(T, lv[i] - 16 * dt); busy = true; }      // down slowly
            if (lv[i] >= pk[i]) { pk[i] = lv[i]; pkV[i] = 0; pkHold[i] = t + motion.peakHold; }
            else if (t > pkHold[i]) { pkV[i] += motion.peakFall * dt; pk[i] = Math.max(lv[i], pk[i] - pkV[i] * dt); busy = true; }
            else busy = true;
          }
          if (flash[i] > 0) { flash[i] = Math.max(0, flash[i] - dt * 5); busy = true; }
        }
      }
      if (cometT >= 0) {
        var was = cometT;
        cometT += dt * 1000 / cometMs; busy = true;
        if (bars() && n) { var col = Math.floor(Math.min(1, cometT / 0.862) * n); if (col < n) flash[col] = 1; }
        if (was < 0.862 && cometT >= 0.862) {                    // the head has reached the last point
          endGlow.flash(Math.min(1, e));
          dot.classList.remove("is-flare"); void dot.offsetWidth; dot.classList.add("is-flare");
          if (cometCb) { var f = cometCb; cometCb = null; f(); }
        }
        if (cometT >= 1) cometT = -1;
      }
      if (endGlow.step(dt)) busy = true;
      if (mkGlow.step(dt)) busy = true;
      draw(t);
      return busy;
    }
    function ask() { dirty = true; run(tick); }
    function point(e) {
      var n = data.length;
      if (n < 1 || !Wd) return;
      var r = cv.getBoundingClientRect(), x = (e.clientX - r.left) * (Wd / (r.width || 1));
      var i = bars() ? clamp(Math.floor((x - pad.l) / plotW() * n), 0, n - 1) : clamp(Math.round((x - pad.l) / plotW() * (n - 1)), 0, n - 1);
      if (!hover || i !== hi_i) { hover = true; hi_i = i; ask(); }
    }
    function leave() { if (hover) { hover = false; ask(); } }
    cv.addEventListener("pointermove", point);
    cv.addEventListener("pointerdown", point);
    cv.addEventListener("pointerleave", leave);
    cv.addEventListener("pointercancel", leave);

    function layout() {
      var w = el.clientWidth;
      if (!w) return;
      Wd = w; dpr = Math.min(2, W.devicePixelRatio || 1);
      cv.width = Math.round(Wd * dpr); cv.height = Math.round(Ht * dpr);
      cv.style.height = Ht + "px";
      if (!started) { started = true; if (drawing) { drawing = false; begin(motion.sweepMs); } }
      ask();
    }
    function begin(ms) {   // the beam starts a new pass
      var t = now(), st = Math.min(40, 520 / Math.max(1, data.length));
      if (bars()) { for (var i = 0; i < data.length; i++) { lv[i] = 0; pk[i] = 0; pkV[i] = 0; pkHold[i] = 0; want[i] = 1; due[i] = t + i * st; } drawEnd = t + data.length * st + 200; }
      else { sweep = { t0: t, ms: ms }; drawEnd = t + ms; }
    }
    function resetBars() {
      lv = []; pk = []; pkV = []; pkHold = []; want = []; due = []; flash = [];
      for (var i = 0; i < data.length; i++) { lv.push(rowsOf(data[i])); pk.push(lv[i]); pkV.push(0); pkHold.push(0); want.push(null); due.push(0); flash.push(0); }
    }
    function set(d, labels, f) {
      d = (d || []).slice();
      if (labels) o.labels = labels;
      var modeWas = o.mode;
      if (f) {
        if (f.domain !== undefined) o.domain = f.domain;
        if (f.prefix != null) o.prefix = f.prefix;
        if (f.suffix != null) o.suffix = f.suffix;
        if (f.label != null) o.label = f.label;
        if (f.mode) o.mode = f.mode;
      }
      var t = now(), same = d.length === data.length && data.length > 0 && sc, was = { data: data, lo: sc ? sc.lo : 0, hi: sc ? sc.hi : 1 };
      data = d; sc = scale(d);
      if (o.mode !== modeWas) { el.setAttribute("data-mode", o.mode); old = []; sweep = null; resetBars(); if (!motion.reduced && started) { warm = t; begin(motion.sweepMs * 0.6); } }
      else if (bars()) {
        if (!same) resetBars();
        else {
          var st = Math.min(12, 300 / d.length) * Math.min(1, en() + 0.25);
          for (var i = 0; i < d.length; i++) { want[i] = 1; due[i] = t + i * st; }   // the columns are scanned left to right
        }
      } else if (!motion.reduced && en() > 0 && started && same) {
        var sp = sweep ? clamp((t - sweep.t0) / sweep.ms, 0, 1) : 1;
        old.push({ data: was.data, lo: was.lo, hi: was.hi, t0: t, upto: sp });
        if (old.length > 7) old.shift();
        /* an isolated change is redrawn by the beam; a stream of them under the hand is simply the live trace */
        if (t - lastSet < 140) sweep = null; else sweep = { t0: t, ms: motion.sweepMs * 0.55 };
      } else { old = []; if (!drawEnd) sweep = null; hi_i = Math.min(hi_i, d.length - 1); }
      lastSet = t;
      describe();
      ask();
    }
    function replay() {
      if (motion.reduced) return;
      old = []; cometT = -1; warm = now();
      if (bars()) resetBars();
      begin(motion.sweepMs);
      ask();
    }
    /* send one pulse down the trace; done is called the moment it lands on the last point */
    function fire(ms, done) {
      if (motion.reduced || !Wd || drawEnd || en() <= 0) { if (done) done(); return; }
      if (cometCb) { var f = cometCb; cometCb = null; f(); }
      cometT = 0; cometMs = ms || motion.cometMs; cometCb = done || null; run(tick);
    }
    function mark(i) {
      var was = mkI;
      mkI = i == null || i < 0 ? -1 : clamp(i, 0, Math.max(0, data.length - 1));
      if (mkI !== was) mkGlow.flash(Math.min(1, en()));
      ask();
    }

    var ro = null;
    el.setAttribute("data-mode", o.mode);
    sc = scale(data); resetBars(); describe();
    if (W.ResizeObserver) { ro = new ResizeObserver(layout); ro.observe(el); }
    layout();
    if (D.fonts && D.fonts.ready) D.fonts.ready.then(ask);
    if (o.comet && o.pulse) timer = W.setInterval(function () { if (!D.hidden && cometT < 0) fire(); }, motion.cometEvery);

    return {
      el: el, set: set, replay: replay, fire: fire, mark: mark,
      /* "scope" | "bars": the screen warms up again in the other mode */
      setMode: function (m) { if (m !== o.mode) set(data, null, { mode: m }); },
      get mode() { return o.mode; },
      destroy: function () { if (ro) ro.disconnect(); W.clearInterval(timer); }
    };
  }

  /* ───────────── icons: panel pictograms. Each has one LED part that lives by light, not by motion; see bundle.css ───────────── */

  var ICONS = {
    surface: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 9.5h16"/><circle class="hw-i-live hw-i-pip" cx="7.2" cy="7.3" r="1.1"/>',
    text: '<path d="M5 7h14"/><path d="M5 12h9"/><path d="M5 17h5"/><rect class="hw-i-live hw-i-block" x="12" y="14.6" width="3.2" height="4.8"/>',
    number: '<path d="M8.5 5h7l-.9 7h-7z"/><path d="M7.6 12h7l-.9 7h-7z"/><path class="hw-i-live hw-i-seg" d="M8.2 12h5.9"/>',
    button: '<path d="M5 18.5h14"/><rect x="6" y="8" width="12" height="7.5" rx="1.5"/><circle class="hw-i-live hw-i-pip" cx="9" cy="11.7" r="1.1"/>',
    slider: '<path d="M4 12h16"/><rect x="8.5" y="7" width="4" height="10" rx="1"/><path class="hw-i-live hw-i-rung hw-i-r1" d="M5 20v-1.6"/><path class="hw-i-live hw-i-rung hw-i-r2" d="M8 20v-1.6"/><path class="hw-i-live hw-i-rung hw-i-r3" d="M11 20v-1.6"/>',
    chart: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M6.5 14.5c2-6 3.6 3.4 5.5 0s3-4.2 5.5-5"/><circle class="hw-i-live hw-i-pip" cx="17.5" cy="9.5" r="1.2"/>',
    spark: '<path class="hw-i-bolt" d="M13.2 3 6 13.5h5L10.2 21 18 10.5h-5z"/>'
  };
  function icon(name) {
    var s = sv("svg", { "class": "hw-icon hw-icon--" + name, viewBox: "0 0 24 24", "aria-hidden": "true" });
    s.innerHTML = ICONS[name] || "";
    return s;
  }

  /* ───────────── declarative mount: data-hw="number" data-value="48250.8" ───────────── */

  var kinds = {
    surface: Surface, text: Text, number: NumberView, button: Button, tabs: Tabs, slider: Slider, chart: LineChart,
    toggle: function (el, o) { return Button(el, assign(o, { mode: "toggle" })); },
    knob: function (el, o) { return Slider(el, assign(o, { mode: "knob" })); },
    tag: function (el, o) { return Text(el, assign(o, { mode: "tag" })); }
  };
  function mount(root) {
    var out = [], els = (root || D).querySelectorAll("[data-hw]");
    for (var i = 0; i < els.length; i++) {
      var el = els[i], make = kinds[el.getAttribute("data-hw")];
      if (!make || el.__hardware) continue;
      var o = {}, ds = el.dataset;
      for (var k in ds) {
        if (k === "hw" || k === "hwLive") continue;
        try { o[k] = JSON.parse(ds[k]); } catch (err) { o[k] = ds[k]; }
      }
      el.__hardware = make(el, o);
      out.push(el.__hardware);
    }
    return out;
  }

  W.Hardware = {
    version: "1.0.0",
    Surface: Surface, Text: Text, Number: NumberView, Button: Button, Tabs: Tabs, Slider: Slider, LineChart: LineChart,
    mount: mount, icon: icon, bus: bus, core: core, light: light, sound: sound, motion: motion, setEnergy: setEnergy,
    Spring: Spring, Body: Body, Lamp: Lamp
  };
})();
