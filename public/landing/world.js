/* openui-rive hero · one world.
   Mounts the kit's own objects (Surface, Text, Number, Button, Slider, LineChart) onto world markup, adds the two
   things the kits lack (file objects that can be dragged, and the Gauge that gauge.riv brings), and then does
   what index.html tells it over postMessage. A world never decides anything: the page owns the state, so three
   worlds stay identical and any of them can be revealed at any moment, mid-stream included. */
(function () {
  'use strict';
  var W = window, D = document, M = W.HeroModel;
  var KIT = D.documentElement.getAttribute('data-kit');
  var K = W[{ atelier: 'Atelier', blueprint: 'Blueprint', hardware: 'Hardware' }[KIT]];
  var P = { atelier: 'at', blueprint: 'bp', hardware: 'hw' }[KIT];
  if (!K || !M) return;
  /* #mini: only the response, for the three-up in the footer. Its page is the world that hosts it. */
  var MINI = W.location.hash === '#mini';
  if (MINI) { D.documentElement.classList.add('is-mini'); [].slice.call(D.querySelectorAll('.sec, .dockf')).forEach(function (n) { n.remove(); }); }

  function $(id) { return D.getElementById(id); }
  function all(sel, root) { return [].slice.call((root || D).querySelectorAll(sel)); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function el(tag, cls, text) { var e = D.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function sv(tag, attrs) { var e = D.createElementNS('http://www.w3.org/2000/svg', tag); if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function rect(n) { var r = n.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }
  function post(m) { m.src = 'world'; m.kit = KIT; try { W.parent.postMessage(m, '*'); } catch (err) {} }
  function reduced() { return K.motion.reduced; }

  var S = { g: 4.5, h: 12, clients: 1284, metric: 0, gauge: false, churn: 20 };
  var active = false, applying = false;

  /* a small frame loop of our own, for the file in the air and the gauge needle */
  var tasks = [], raf = 0, last = 0;
  function frame(t) {
    raf = 0;
    var dt = Math.min(0.05, (t - last) / 1000); if (!(dt > 0)) dt = 0.016; last = t;
    for (var i = tasks.length - 1; i >= 0; i--) if (tasks[i](dt, t) === false) tasks.splice(i, 1);
    if (tasks.length) raf = W.requestAnimationFrame(frame);
  }
  function run(fn) { if (tasks.indexOf(fn) < 0) tasks.push(fn); if (!raf) { last = performance.now(); raf = W.requestAnimationFrame(frame); } }

  /* ───────── the kit's objects ───────── */

  K.Surface($('page'), { level: 'backdrop', field: 'viewport' });
  var cards = {};
  all('[data-card]').forEach(function (n) { if (!n.hidden) cards[n.getAttribute('data-card')] = K.Surface(n, { level: 'card' }); });
  all('[data-inset]').forEach(function (n) { K.Surface(n, { level: 'inset' }); });
  all('[data-icon]').forEach(function (n) { n.insertBefore(K.icon(n.getAttribute('data-icon')), n.firstChild); });
  all('[data-t]').forEach(function (n) { var p = n.getAttribute('data-t').split(' '); K.Text(n, { style: p[0], tone: p[1] || 'ink', live: n.id === 'live' }); });
  var h1 = K.Text($('h1'), { style: 'display' });
  K.Button($('cta'), { variant: 'primary', sheen: true });
  K.Button($('npm'), { variant: 'secondary' });

  var rev0 = M.series(S, 0);
  var hero = K.Number($('n-hero'), { value: rev0[S.h], prefix: '$', group: ',', point: '.', style: 'hero', digits: 6, delta: (rev0[S.h] / rev0[0] - 1) * 100 });
  var nNow = K.Number($('n-now'), { value: rev0[0], prefix: '$', group: ',', style: 'md' });
  var nClients = K.Number($('n-clients'), { value: M.series(S, 1)[S.h], group: ',', style: 'md' });

  var sGrowth = K.Slider($('s-growth'), { min: 0, max: 12, step: 0.1, value: S.g, suffix: '%', point: '.', label: 'Growth per month, percent',
    onInput: function (v) { if (applying) return; S.g = v; update(); post({ type: 'input', key: 'g', value: v }); },
    onChange: function () { if (applying) return; post({ type: 'change', key: 'g' }); } });

  /* the chart takes the height the two cards beside it leave */
  function chartHeight() {
    if (MINI) return 150;
    if (W.innerWidth <= 860) return 240;
    var a = $('c-number').offsetHeight, b = $('c-slider').offsetHeight, c = $('c-chart'), head = c.querySelector('.cell-head').offsetHeight;
    return clamp(a + b + 14 - head - 12 - 36 - 4, 200, 420);
  }
  function chartOpts(i) { return { domain: M.domains[i], prefix: M.prefixes[i], label: ['Revenue', 'Clients', 'Profit'][i] + ' forecast for 12 months' }; }
  var chart = K.LineChart($('chart'), { data: rev0, labels: M.labels, domain: M.domains[0], ticks: 4, xTicks: W.innerWidth <= 560 ? 3 : 5, height: chartHeight(),
    prefix: '$', group: ',', point: '.', label: chartOpts(0).label, comet: false });
  chart.mark(S.h);
  var tabs = K.Tabs($('tabs'), { onChange: function (i) {
    if (applying) return;
    S.metric = i; chart.set(M.series(S, i), null, chartOpts(i)); post({ type: 'input', key: 'metric', value: i });
  } });

  var sumEl = $('t-summary');
  var summary = K.Text(sumEl, KIT === 'hardware' ? { mode: 'display' } : { style: 'body' });
  var tagEl = $('tag-write'), tag = KIT === 'hardware' ? K.Text(tagEl, { mode: 'tag', status: 'positive' }) : null;
  function setTag(busy) {
    if (tag) { tag.set(busy ? 'Claude is writing' : 'Done'); tag.setStatus(busy ? 'busy' : 'positive'); }
    else { tagEl.textContent = busy ? 'Claude is writing' : 'Done'; tagEl.classList.toggle('is-busy', busy); }
  }

  function pace() {
    if (!cards.number || !cards.number.status) return;
    var e = M.eff(S); cards.number.status(e >= 3 ? 'positive' : e >= 1 ? 'warning' : 'negative');
  }
  function update() {
    var rev = M.series(S, 0);
    hero.set(rev[S.h], { delta: (rev[S.h] / rev[0] - 1) * 100 });
    nNow.set(rev[0]);
    nClients.set(M.series(S, 1)[S.h]);
    chart.set(S.metric === 0 ? rev : M.series(S, S.metric));
    chart.mark(S.h);
    if (gauge) gauge.sync();
    pace();
  }
  pace();

  /* ───────── the stream: tokens arrive from the page, the same ones in every world ───────── */

  var st = { on: false, tail: null, n: 0, endT: 0 };
  function coreOn() {
    if (!active || reduced() || !st.tail) return;
    var r = st.tail.getBoundingClientRect();
    K.core.show({ x: r.left, y: r.top + 10 }); K.core.follow(st.tail, KIT === 'hardware' ? 0 : 6, 0);
  }
  function streamBegin() {
    W.clearTimeout(st.endT);
    summary.set('');
    st.tail = el('span', P + '-tail'); st.n = 0; st.on = true;
    sumEl.insertBefore(st.tail, sumEl.querySelector('.hw-glare'));
    sumEl.setAttribute('aria-busy', 'true');
    setTag(true);
    if (cards.text && active) cards.text.streaming(true);
    coreOn();
  }
  function streamPush(t) {
    if (!st.on) streamBegin();
    if (/^\s+$/.test(t)) sumEl.insertBefore(D.createTextNode(' '), st.tail);
    else { sumEl.insertBefore(el('span', P + '-token', t), st.tail); if (active && st.n++ % 5 === 0) K.core.beat(0.1); }
  }
  function streamEnd(full) {
    st.on = false;
    if (st.tail) st.tail.classList.add('is-idle');
    sumEl.removeAttribute('aria-busy');
    setTag(false);
    if (cards.text) cards.text.streaming(false);
    K.core.hide();
    W.clearTimeout(st.endT);
    st.endT = W.setTimeout(function () { if (!st.on) { summary.set(full); st.tail = null; } }, reduced() ? 0 : 700);
  }

  /* ───────── the build: cards are switched on one by one as their lines arrive ───────── */

  var arrive = {
    number: function () { hero.intro(); nNow.intro(); nClients.intro(); },
    slider: function () { sGrowth.intro(); },
    chart: function () { chart.replay(); },
    text: function () {},
    gauge: function () { if (gauge) gauge.intro(); }
  };
  function unhide(c) { c.el.style.opacity = ''; c.el.classList.remove('is-unborn'); }
  function born(k) {
    var c = cards[k]; if (!c) return;
    var r = c.el.getBoundingClientRect();
    var done = c.birth({ x: r.left + 30, y: r.top + 30 });
    if (reduced()) { unhide(c); return; }
    if (active) c.streaming(true);
    var go = function () { arrive[k](); W.setTimeout(function () { if (k !== 'text' || !st.on) c.streaming(false); }, 900); };
    if (done && done.then) done.then(go); else W.setTimeout(go, 200);
  }

  /* ───────── Gauge: what gauge.riv adds. Gauge(value: $binding<number>, label, {warn, danger}) → zone ───────── */

  var gauge = null;
  function Gauge(host, o) {
    var A0 = -120, A1 = 120, CX = 100, CY = 96, R = 76, N = 25;
    function pt(a, r) { var t = (a - 90) * Math.PI / 180; return (CX + r * Math.cos(t)).toFixed(2) + ' ' + (CY + r * Math.sin(t)).toFixed(2); }
    function arc(a0, a1, r) { return 'M' + pt(a0, r) + 'A' + r + ' ' + r + ' 0 ' + (a1 - a0 > 180 ? 1 : 0) + ' 1 ' + pt(a1, r); }
    function ang(v) { return A0 + (A1 - A0) * clamp(v, 0, 100) / 100; }
    var svg = sv('svg', { viewBox: '0 0 200 150', role: 'slider', tabindex: '0', 'aria-label': o.label + ', 0 to 100', 'aria-valuemin': '0', 'aria-valuemax': '100' });
    svg.appendChild(sv('path', { 'class': 'g-track', d: arc(A0, A1, R) }));
    [['safe', 0, o.warn], ['warn', o.warn, o.danger], ['danger', o.danger, 100]].forEach(function (z) { svg.appendChild(sv('path', { 'class': 'g-z ' + z[0], d: arc(ang(z[1]) + 1, ang(z[2]) - 1, R + 12) })); });
    var glow = sv('path', { 'class': 'g-glow', d: arc(A0, A0 + 0.01, R) }); svg.appendChild(glow);
    var val = sv('path', { 'class': 'g-val', d: arc(A0, A0 + 0.01, R) }); svg.appendChild(val);
    var ticks = [];
    for (var i = 0; i < N; i++) {
      var a = A0 + (A1 - A0) * i / (N - 1), major = i % 6 === 0, p0 = pt(a, R - 5.5).split(' '), p1 = pt(a, R + 5.5).split(' ');
      var tk = sv('line', { 'class': 'g-tick' + (major ? ' is-major' : ''), x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1] });
      svg.appendChild(tk); ticks.push(tk);
    }
    [0, 50, 100].forEach(function (v) { var p = pt(ang(v), R - 19).split(' '), t = sv('text', { 'class': 'g-lab', x: p[0], y: +p[1] + 3 }); t.textContent = v; svg.appendChild(t); });
    svg.appendChild(sv('circle', { 'class': 'g-knob-sh', cx: CX, cy: CY + 4, r: 34 }));
    var rot = sv('g');
    rot.appendChild(sv('circle', { 'class': 'g-knob', cx: CX, cy: CY, r: 34 }));
    rot.appendChild(sv('line', { 'class': 'g-mark', x1: CX, y1: CY - 15, x2: CX, y2: CY - 28 }));
    rot.appendChild(sv('line', { 'class': 'g-needle', x1: CX, y1: CY + 9, x2: CX, y2: CY - R + 15 }));
    svg.appendChild(rot);
    svg.appendChild(sv('circle', { 'class': 'g-hub', cx: CX, cy: CY, r: 6.5 }));
    host.appendChild(svg);

    var side = el('div', 'gauge-r'), numEl = el('span', 'g-num'), zoneEl = el('span', 'tag'), effEl = el('span', 'g-eff');
    side.appendChild(numEl); side.appendChild(zoneEl); side.appendChild(effEl); host.appendChild(side);
    var num = K.Number(numEl, { value: o.value, style: 'lg', emit: false, digits: 3 });
    var ztag = KIT === 'hardware' ? K.Text(zoneEl, { mode: 'tag', status: 'positive' }) : null;

    var value = o.value, zoneWas = '', lit = -1;
    var cfg = { atelier: { k: 170, c: 11 }, blueprint: { k: 560, c: 44 }, hardware: { k: 300, c: 26 } }[KIT];
    var sp = new K.Spring(ang(value), cfg, 0.02);
    function paint() {
      var a = clamp(sp.x, A0 - 6, A1 + 6);
      rot.setAttribute('transform', 'rotate(' + a.toFixed(2) + ' ' + CX + ' ' + CY + ')');
      var d = arc(A0, Math.max(A0 + 0.01, Math.min(A1, a)), R);
      val.setAttribute('d', d); glow.setAttribute('d', d);
      var on = Math.round((clamp(a, A0, A1) - A0) / (A1 - A0) * (N - 1));
      if (on !== lit) {
        for (var i = 0; i < N; i++) ticks[i].classList.toggle('is-on', i <= on && on > 0);
        if (lit >= 0 && active && K.sound) K.sound.play('tick', 0.5);
        lit = on;
      }
    }
    function tick(dt) { var moving = sp.step(dt); paint(); return moving; }
    function sync() {
      var z = M.zone(S), label = z === 'danger' ? 'Danger' : z === 'warn' ? 'Warning' : 'Safe';
      host.setAttribute('data-zone', z);
      svg.setAttribute('aria-valuenow', Math.round(value)); svg.setAttribute('aria-valuetext', Math.round(value) + ', ' + label);
      if (z !== zoneWas) {
        zoneWas = z;
        if (ztag) { ztag.set(label); ztag.setStatus(z === 'danger' ? 'negative' : z === 'warn' ? 'warning' : 'positive'); }
        else { zoneEl.textContent = label; zoneEl.setAttribute('data-zone', z); }
      }
      effEl.textContent = '\u2212' + M.drag(S).toFixed(1) + ' pts / mo';
    }
    function set(v) { value = clamp(v, 0, 100); sp.t = ang(value); num.set(Math.round(value)); sync(); run(tick); }
    function fromPointer(e) {
      var r = svg.getBoundingClientRect(), k = r.width / 200, dx = e.clientX - (r.left + CX * k), dy = e.clientY - (r.top + CY * k);
      var a = Math.atan2(dx, -dy) * 180 / Math.PI;
      if (a < A0) a = dy > 0 && dx < 0 ? A0 : a; if (a > A1) a = A1; if (a < A0) a = A0;
      return Math.round((a - A0) / (A1 - A0) * 100);
    }
    var held = false;
    function user(v) { if (v === Math.round(value)) return; S.churn = v; set(v); update(); post({ type: 'input', key: 'churn', value: v }); }
    svg.addEventListener('pointerdown', function (e) { if (e.button) return; held = true; try { svg.setPointerCapture(e.pointerId); } catch (err) {} user(fromPointer(e)); e.preventDefault(); });
    svg.addEventListener('pointermove', function (e) { if (held) user(fromPointer(e)); });
    var up = function () { if (!held) return; held = false; post({ type: 'change', key: 'churn' }); };
    svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    svg.addEventListener('keydown', function (e) {
      var d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 2 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -2 : e.key === 'Home' ? -100 : e.key === 'End' ? 100 : 0;
      if (!d) return;
      e.preventDefault(); user(clamp(Math.round(value) + d, 0, 100)); post({ type: 'change', key: 'churn' });
    });
    paint(); sync();
    return {
      set: set, sync: sync,
      intro: function () { if (reduced()) return; sp.x = A0; sp.v = 0; lit = -1; run(tick); },
      geom: function () { var r = svg.getBoundingClientRect(), k = r.width / 200; return { cx: r.left + CX * k, cy: r.top + CY * k, r: (R - 4) * k, a0: A0, a1: A1 }; }
    };
  }
  function showGauge(on) {
    var c = $('c-gauge');
    if (S.gauge === on) return;
    S.gauge = on;
    $('scene').classList.toggle('has-gauge', on);
    c.hidden = !on;
    if (on && !gauge) {
      gauge = Gauge($('gauge'), { value: S.churn, label: 'Churn risk', warn: 40, danger: 70 });
      cards.gauge = K.Surface(c, { level: 'card' });
    }
    files();
    update();
    W.World.hooks.gauge.forEach(function (fn) { fn(on); });
    if (on) born('gauge');
  }

  /* ───────── files: things you can pick up ───────── */

  var SIZES = { atelier: '246 KB', blueprint: '188 KB', hardware: '412 KB', gauge: '18 KB' };
  function files() {
    all('.file[data-file]').forEach(function (f) {
      var id = f.getAttribute('data-file'), kit = f.getAttribute('data-kind') === 'kit', on = kit ? id === KIT : S.gauge;
      f.classList.toggle('is-loaded', on);
      f.querySelector('.file-m').textContent = (on ? (kit ? 'This world' : 'In the screen') : kit ? 'World' : 'Component') + ' \u00b7 ' + SIZES[id];
      f.setAttribute('aria-label', id + '.riv, ' + (on ? 'loaded' : kit ? 'a world: drop it into the response' : 'a component: drop it into the response'));
      if (on) f.setAttribute('aria-disabled', 'true'); else f.removeAttribute('aria-disabled');
    });
  }
  files();
  if (W.matchMedia('(pointer: coarse)').matches) $('tray-hint').textContent = 'Tap a file to drop it into the response';

  var resp = $('resp'), air = null;
  function overResp(x, y) { var r = resp.getBoundingClientRect(); return x >= r.left - 12 && x <= r.right + 12 && y >= r.top - 12 && y <= r.bottom + 12; }
  function airTick(dt) {
    var a = air; if (!a) return false;
    var m1 = a.sx.step(dt), m2 = a.sy.step(dt);
    a.tilt += (clamp(a.sx.v * 0.012, -9, 9) - a.tilt) * Math.min(1, dt * 10);
    a.proxy.style.transform = 'translate3d(' + a.sx.x.toFixed(1) + 'px,' + a.sy.x.toFixed(1) + 'px,0) rotate(' + a.tilt.toFixed(2) + 'deg) scale(' + a.scale + ')';
    if (a.home && !m1 && !m2) { a.proxy.remove(); a.el.classList.remove('is-away'); air = null; return false; }
    return true;
  }
  function airStart(fileEl, x, y) {
    if (air) airCancel(true);
    var r = fileEl.getBoundingClientRect(), proxy = fileEl.cloneNode(true);
    proxy.classList.add('is-proxy'); proxy.removeAttribute('id'); proxy.setAttribute('aria-hidden', 'true');
    proxy.style.width = r.width + 'px'; proxy.style.height = r.height + 'px';
    D.body.appendChild(proxy);
    var cfg = { k: 520, c: 34 };
    air = { el: fileEl, id: fileEl.getAttribute('data-file'), proxy: proxy, ox: x - r.left, oy: y - r.top, x0: r.left, y0: r.top,
      sx: new K.Spring(r.left, cfg, 0.05), sy: new K.Spring(r.top, cfg, 0.05), tilt: 0, scale: 1.04, home: false, over: false, any: fileEl.hasAttribute('data-any') };
    fileEl.classList.add('is-away');
    if (!air.any) resp.classList.add('is-target');
    $('slot-t').textContent = fileEl.getAttribute('data-kind') === 'kit' ? 'Drop to swap the world' : 'Drop to add a component';
    airMove(x, y); run(airTick);
  }
  function airMove(x, y) {
    if (!air || air.home) return;
    air.sx.t = x - air.ox; air.sy.t = y - air.oy;
    if (reduced()) { air.sx.jump(air.sx.t); air.sy.jump(air.sy.t); }
    var o = !air.any && overResp(x, y);
    if (o !== air.over) { air.over = o; resp.classList.toggle('is-over', o); }
    run(airTick);
  }
  function airCancel(now) {
    if (!air) return;
    resp.classList.remove('is-target', 'is-over');
    if (now || reduced()) { air.proxy.remove(); air.el.classList.remove('is-away'); air = null; return; }
    air.home = true; air.scale = 1; air.sx.t = air.x0; air.sy.t = air.y0; run(airTick);
  }
  function airDrop(x, y) {
    if (!air) return;
    var a = air;
    if (!a.any && !overResp(x, y)) { airCancel(); return; }
    resp.classList.remove('is-target', 'is-over');
    air = null;
    a.proxy.classList.add('is-gone');
    a.proxy.style.transform = 'translate3d(' + (x - a.proxy.offsetWidth / 2).toFixed(1) + 'px,' + (y - a.proxy.offsetHeight / 2).toFixed(1) + 'px,0) scale(.2)';
    W.setTimeout(function () { a.proxy.remove(); a.el.classList.remove('is-away'); }, 230);
    post({ type: 'drop', file: a.id, x: x, y: y });
  }
  /* a click or Enter drops the file for you: it flies to the middle of the response */
  function airFly(fileEl) {
    var r = fileEl.getBoundingClientRect(), q = resp.getBoundingClientRect(), x0 = r.left + r.width / 2, y0 = r.top + r.height / 2, x1 = q.left + q.width * 0.5, y1 = q.top + q.height * 0.46;
    /* the response is off screen (a phone, scrolled to the top): the world changes from the file itself */
    if (q.top > W.innerHeight - 60 || q.bottom < 60) { post({ type: 'drop', file: fileEl.getAttribute('data-file'), x: x0, y: y0 }); return; }
    airStart(fileEl, x0, y0);
    if (reduced()) { airDrop(x1, y1); return; }
    var t0 = performance.now(), me = air;
    run(function fly(dt, t) {
      if (air !== me) return false;
      var p = clamp((t - t0) / 460, 0, 1), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      airMove(x0 + (x1 - x0) * e, y0 + (y1 - y0) * e - Math.sin(Math.PI * p) * 40);
      if (p >= 1) { W.setTimeout(function () { if (air === me) airDrop(x1, y1); }, 120); return false; }
    });
  }
  function bindFile(f) {
    var down = null;
    f.addEventListener('pointerdown', function (e) {
      if (e.button || f.classList.contains('is-loaded')) return;
      down = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
      try { f.setPointerCapture(e.pointerId); } catch (err) {}
    });
    f.addEventListener('pointermove', function (e) {
      if (!down || e.pointerId !== down.id) return;
      if (!down.moved && Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 5) { down.moved = true; airStart(f, down.x, down.y); }
      if (down.moved) airMove(e.clientX, e.clientY);
    });
    f.addEventListener('pointerup', function (e) {
      if (!down || e.pointerId !== down.id) return;
      var d = down; down = null;
      if (d.moved) { airDrop(e.clientX, e.clientY); f.__dragged = performance.now(); }
    });
    f.addEventListener('pointercancel', function () { if (down && down.moved) airCancel(); down = null; });
    f.addEventListener('click', function (e) {
      e.preventDefault();
      if (f.classList.contains('is-loaded') || air || (f.__dragged && performance.now() - f.__dragged < 350)) return;
      if (f.hasAttribute('data-any')) { var r = f.getBoundingClientRect(); post({ type: 'drop', file: f.getAttribute('data-file'), x: r.left + r.width / 2, y: r.top + r.height / 2 }); return; }
      airFly(f);
    });
  }
  all('.file[data-file]').forEach(bindFile);

  /* a real file from the desktop: read its header, tell the page */
  function hasFiles(e) { var t = e.dataTransfer && e.dataTransfer.types; return !!t && [].indexOf.call(t, 'Files') > -1; }
  function varuint(b, i) { var v = 0, s = 0; while (i.p < b.length) { var c = b[i.p++]; v |= (c & 127) << s; if (!(c & 128)) break; s += 7; } return v; }
  function readRiv(file, x, y) {
    var done = function (ok, ver) { post({ type: 'own', name: file.name, size: file.size, ok: ok, ver: ver, x: x, y: y }); };
    try {
      file.slice(0, 24).arrayBuffer().then(function (buf) {
        var b = new Uint8Array(buf), ok = b[0] === 82 && b[1] === 73 && b[2] === 86 && b[3] === 69, i = { p: 4 };
        done(ok, ok ? varuint(b, i) + '.' + varuint(b, i) : '');
      }, function () { done(false, ''); });
    } catch (err) { done(false, ''); }
  }
  var osT = 0;
  D.addEventListener('dragover', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    D.documentElement.classList.add('is-osdrag'); W.clearTimeout(osT); osT = W.setTimeout(function () { D.documentElement.classList.remove('is-osdrag'); }, 180);
  });
  D.addEventListener('drop', function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault(); D.documentElement.classList.remove('is-osdrag');
    var f = e.dataTransfer.files && e.dataTransfer.files[0]; if (f) readRiv(f, e.clientX, e.clientY);
  });

  /* ───────── copy the install line ───────── */

  $('npm').addEventListener('click', function () {
    var t = $('npm').querySelector('.npm-t'), cmd = 'npm i openui-rive';
    var ok = function () { t.textContent = 'Copied'; W.setTimeout(function () { t.textContent = cmd; }, 1400); };
    var fallback = function () {
      var a = el('textarea'); a.value = cmd; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0';
      D.body.appendChild(a); a.select();
      try { if (D.execCommand('copy')) ok(); } catch (err) {}
      a.remove();
    };
    try { navigator.clipboard.writeText(cmd).then(ok, fallback); } catch (err) { fallback(); }
  });
  $('cta').addEventListener('click', function () { post({ type: 'cta' }); });

  /* ───────── what the page needs to know ───────── */

  function sliderGeom() {
    var n = $('s-growth'), rail = n.querySelector('.' + P + '-slider__rail') || n, thumb = n.querySelector('.' + P + '-slider__thumb, .' + P + '-slider__cap') || n;
    var r = rail.getBoundingClientRect(), t = thumb.getBoundingClientRect();
    return { x0: r.left, x1: r.right, y: t.top + t.height / 2, min: 0, max: 12 };
  }
  function measure() {
    var f = {}; all('.file[data-file]').forEach(function (n) { f[n.getAttribute('data-file')] = rect(n); });
    return { files: f, resp: rect(resp), scene: rect($('scene')), text: rect($('c-text')), chart: rect($('c-chart')), number: rect($('c-number')),
      slider: sliderGeom(), gauge: gauge && S.gauge ? gauge.geom() : null, vw: W.innerWidth, vh: W.innerHeight, sx: W.scrollX, sy: W.scrollY };
  }

  var remounts = 0;
  if (W.MutationObserver) new MutationObserver(function (list) {
    list.forEach(function (m) { [].forEach.call(m.removedNodes, function (n) { if (n.classList && n.classList.contains('cell')) remounts++; }); });
    if (remounts) post({ type: 'remounts', n: remounts });
  }).observe($('scene'), { childList: true });

  var lastUser = 0;
  function userAct(e) { if (!e.isTrusted) return; var t = performance.now(); if (e.type !== 'pointermove' || t - lastUser > 200) { lastUser = t; post({ type: 'user', ev: e.type, x: e.clientX, y: e.clientY }); } }
  ['pointermove', 'pointerdown', 'keydown', 'wheel'].forEach(function (ev) { D.addEventListener(ev, userAct, { passive: true, capture: true }); });

  /* sound is switched on from the page's bar; the first touch inside this world wakes the audio for good */
  D.addEventListener('pointerdown', function (e) { if (e.isTrusted && K.sound && K.sound.enabled) K.sound.prime(); }, true);

  /* the demo cursor is drawn by the page; here it only stirs the kit's own field, lamp and rulers */
  function ghostAt(x, y) {
    var t = D.elementFromPoint(x, y) || D.documentElement;
    try { t.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true, pointerType: 'mouse', pointerId: 77 })); } catch (err) {}
  }

  function setActive(on, m) {
    active = on;
    K.setEnergy(on ? W.World.energy : 0);
    W.World.hooks.active.forEach(function (fn) { fn(on); });
    if (!on) { K.core.hide(); if (air) airCancel(true); if (cards.text) cards.text.streaming(false); return; }
    if (st.on) { if (cards.text) cards.text.streaming(true); coreOn(); }
    if (m && m.first && !reduced()) h1.reveal();
    if (m && m.x != null) ghostAt(m.x, m.y);
  }
  function applyState(n) {
    applying = true;
    if (n.g != null && n.g !== S.g) { S.g = n.g; sGrowth.set(n.g); }
    if (n.metric != null && n.metric !== S.metric) { S.metric = n.metric; tabs.select(n.metric); chart.set(M.series(S, S.metric), null, chartOpts(S.metric)); }
    if (n.churn != null && n.churn !== S.churn) { S.churn = n.churn; if (gauge) gauge.set(n.churn); }
    if (n.clients != null) S.clients = n.clients;
    update();
    W.World.hooks.state.forEach(function (fn) { fn(n); });
    applying = false;
  }

  W.addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== W.parent || !m || m.src !== 'hero') return;
    W.World.hooks.msg.forEach(function (fn) { fn(m); });
    switch (m.type) {
      case 'ping': post({ type: 'ready' }); break;
      case 'active': setActive(!!m.on, m); break;
      case 'state': applyState(m.state); break;
      case 'tick':
        if (active && !reduced() && !D.hidden) chart.fire(1100, function () { S.clients = m.clients; update(); });
        else { S.clients = m.clients; update(); }
        break;
      case 'reset': ['number', 'slider', 'chart', 'text'].forEach(function (k) { cards[k].hide(); }); break;
      case 'born': born(m.card); break;
      case 'tok': if (m.op === 'begin') streamBegin(); else if (m.op === 'push') streamPush(m.t); else streamEnd(m.full); break;
      case 'text': W.clearTimeout(st.endT); st.on = false; summary.set(m.full); setTag(false); break;
      case 'gauge': showGauge(!!m.on); break;
      case 'ghost': if (active) ghostAt(m.x, m.y); break;
      case 'gdrag':
        if (!active) break;
        if (m.phase === 'grab') { var f = D.querySelector('.file[data-file="' + m.file + '"]'); if (f) airStart(f, m.x, m.y); }
        else if (m.phase === 'move') airMove(m.x, m.y);
        else if (m.phase === 'drop') airDrop(m.x, m.y);
        else airCancel();
        break;
      case 'impulse': K.bus.emit({ x: m.x, y: m.y, power: m.power || 0.9, kind: 'data', pulse: true }); break;
      case 'measure': post({ type: 'rects', id: m.id, r: measure() }); break;
      case 'own':
        var o = $('own'); o.classList.toggle('is-read', !!m.ok);
        o.querySelector('.file-n').textContent = m.name; o.querySelector('.file-m').textContent = m.meta;
        break;
      case 'sound': post({ type: 'sound', on: !!(K.sound && K.sound.enable(!!m.on)) }); break;
      case 'hint': $('tray-hint').textContent = m.text; break;
    }
  });

  /* what sections.js builds on */
  W.World = { K: K, KIT: KIT, P: P, S: S, M: M, MINI: MINI, $: $, all: all, el: el, sv: sv, clamp: clamp, rect: rect, post: post, run: run, reduced: reduced,
    cards: cards, energy: 1, hooks: { state: [], msg: [], active: [], gauge: [] }, isActive: function () { return active; },
    apply: applyState, bindFile: bindFile, summary: function () { return st.on ? '' : sumEl.textContent; } };

  K.setEnergy(0);
  if (MINI) post({ type: 'ready' }); else W.setTimeout(function () { post({ type: 'ready' }); }, 0);
})();
