/* openui-rive landing · the sections under the hero, for one world.
   Built on what world.js exposes as window.World. As in the hero, the page owns shared state: a control here
   reports what the person did, and the other two worlds are told, so a world swapped in from anywhere on the
   page shows the same thing. */
(function () {
  'use strict';
  var W = window, D = document, X = W.World;
  if (!X || X.MINI) return;
  var K = X.K, KIT = X.KIT, S = X.S, M = X.M, $ = X.$, all = X.all, el = X.el, sv = X.sv, clamp = X.clamp, post = X.post, run = X.run, reduced = X.reduced;

  /* the sections' share of the state; T mirrors what the page holds */
  var T = { seats: 12, yearly: false, ws: '', pl: false, pt: false, pq: false, px: false, mail: '', role: 0, inv: 5 };
  var quiet = false;   // true while a value arrives from the page, so a control does not echo it back
  function send(key, value) { T[key] = value; post({ type: 'input', key: key, value: value }); }
  function code(ln, text, o) { if (X.isActive()) post({ type: 'code', ln: ln, text: text, patch: !!(o && o.patch), same: !!(o && o.same) }); }
  function restart(node, cls) { node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); }

  function Tag(node, text, state) {
    var t = KIT === 'hardware' ? K.Text(node, { mode: 'tag', status: 'off' }) : null;
    var api = { set: function (text, st) {
      if (t) { t.set(text); t.setStatus(st === 'busy' ? 'busy' : st === 'off' ? 'off' : 'positive'); }
      else { node.textContent = text; node.classList.toggle('is-busy', st === 'busy'); node.style.opacity = st === 'off' ? 0.6 : ''; }
    } };
    api.set(text, state); return api;
  }
  all('[data-btn]').forEach(function (n) { K.Button(n, { variant: n.getAttribute('data-btn'), size: n.getAttribute('data-size') || 'md' }); });

  /* ───────── 1 · the stream on the scroll wheel ───────── */

  var scN = K.Number($('sc-n'), { value: 0, style: 'lg', emit: false, flash: false });
  var scTag = Tag($('sc-tag'), 'Waiting', 'off');
  var nSeats = K.Number($('n-seats'), { value: T.seats, style: 'md', emit: false });
  var nPrice = K.Number($('n-price'), { value: T.seats * 20, prefix: '$', group: ',', style: 'lg', emit: false });
  var sSeats = K.Slider($('s-seats'), { min: 1, max: 50, step: 1, value: T.seats, bubble: false, label: 'Seats',
    onInput: function (v) { if (quiet) return; send('seats', v); price(); } });
  var tBill = K.Tabs($('tabs-bill'), { onChange: function (i) { if (quiet) return; send('yearly', i === 1); price(); } });
  $('f-ws').addEventListener('input', function () { send('ws', this.value); });

  function noteText() {
    var s = T.seats;
    return T.yearly ? 'Yearly billing saves $' + M.money(s * 48) + ' a year on ' + s + ' seats.'
      : 'Switch to yearly and ' + s + ' seats cost $' + M.money(s * 16) + ' a month instead of $' + M.money(s * 20) + '.';
  }
  var steps = [
    { id: 'sc-head', n: 1, code: 'root = Card([title, about, name, seats, billing, total, actions, note])' },
    { id: 'sc-title', style: 'title', text: function () { return 'Upgrade to Team'; }, code: 'title = Header("' },
    { id: 'sc-body', style: 'body', tone: 'muted', text: function () { return 'Seats are billed monthly. Add or remove them at any time.'; }, code: 'about = Text("' },
    { id: 'sc-field', n: 1, code: 'name = Input("Workspace name", $workspace)' },
    { id: 'sc-seats', n: 1, code: 'seats = Slider("Seats", $seats, {min: 1, max: 50})' },
    { id: 'sc-bill', n: 1, code: 'billing = Tabs(["Monthly", "Yearly"], $billing)' },
    { id: 'sc-price', n: 1, code: 'total = Stat("Total per month", $seats * 20, "", "$")' },
    { id: 'sc-keys', n: 2, code: 'actions = Stack([Button("Upgrade", {type: "submit"}), Button("Compare plans")], "row")' },
    { id: 'sc-note', style: 'body', tone: 'muted', text: noteText, code: 'note = Text("' }
  ];
  var N = 0, kNow = -1;
  steps.forEach(function (s) { s.el = $(s.id); if (s.text) s.tx = K.Text(s.el, { style: s.style, tone: s.tone || 'ink' }); });
  function measureSteps() {
    N = 0;
    steps.forEach(function (s) { if (s.text) { s.words = s.text().split(' '); s.shown = null; } s.len = s.text ? s.words.length : s.n; N += s.len; });
    $('sc-of').textContent = 'of ' + N;
  }
  function setK(k, force) {
    k = clamp(k, 0, N);
    if (k === kNow && !force) return;
    var at = 0, cur = null, moved = k !== kNow;
    kNow = k;
    steps.forEach(function (s, i) {
      var m = clamp(k - at, 0, s.len);
      if (s.el.hidden !== (m === 0)) s.el.hidden = m === 0;
      if (s.text) { var t = s.words.slice(0, m).join(' '); if (s.shown !== t) { s.shown = t; s.tx.set(t); } }
      if (m > 0) cur = { s: s, i: i, m: m };
      at += s.len;
    });
    scN.set(k);
    scTag.set(k === 0 ? 'Waiting' : k >= N ? 'Done' : 'Streaming', k === 0 ? 'off' : k >= N ? 'ok' : 'busy');
    if (X.cards.scrub) X.cards.scrub.streaming(k > 0 && k < N && X.isActive());
    if (moved && cur) code(cur.i + 1, cur.s.text ? cur.s.code + cur.s.shown + (cur.m < cur.s.len ? '' : '")') : cur.s.code, { same: true });
  }
  function price() {
    nSeats.set(T.seats); nPrice.set(T.seats * (T.yearly ? 16 : 20));
    var k = kNow, full = k >= N;
    measureSteps(); setK(full ? N : Math.min(k, N), true);
  }
  var scrubSec = $('s-scrub');
  function scrub() {
    var vh = W.innerHeight, top = scrubSec.offsetTop, h = scrubSec.offsetHeight, y = W.scrollY, p;
    p = W.innerWidth > 860 ? (y - top) / Math.max(1, h - vh) : (y + vh * 0.7 - top) / Math.max(1, h);
    p = clamp((clamp(p, 0, 1) - 0.04) / 0.8, 0, 1);
    $('sc-bar').style.setProperty('--p', p.toFixed(3));
    setK(Math.round(p * N));
  }

  /* ───────── 2 · patches: bars that become a line, months that become quarters ───────── */

  function MorphChart(host, data) {
    var H = 250, pad = { l: 34, r: 8, t: 14, b: 22 }, Wd = 0, R0 = { atelier: 5, blueprint: 0, hardware: 1 }[KIT];
    var svg = sv('svg', { 'class': 'mc', height: H, role: 'img', 'aria-label': 'Revenue by month in thousands of dollars' });
    var defs = sv('defs');
    defs.innerHTML = '<pattern id="mc-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" style="stroke:var(--ink);stroke-opacity:.5" stroke-width="1"/></pattern>' +
      '<pattern id="mc-led" width="8" height="6" patternUnits="userSpaceOnUse"><rect width="8" height="4" style="fill:var(--accent)"/></pattern>';
    svg.appendChild(defs);
    var plot = sv('rect', { 'class': 'mc-plot' }); svg.appendChild(plot);
    var grid = [0, 0.5, 1].map(function (f) { var g = { f: f, ln: sv('line', { 'class': 'mc-grid' }), tx: sv('text', { 'class': 'mc-lab', 'text-anchor': 'end' }) }; svg.appendChild(g.ln); svg.appendChild(g.tx); return g; });
    var area = sv('path', { 'class': 'mc-area' }); svg.appendChild(area);
    var cfg = { atelier: { k: 170, c: 14 }, blueprint: { k: 420, c: 38 }, hardware: { k: 320, c: 30 } }[KIT];
    var marks = data.map(function (v) {
      var m = { r: sv('rect', { 'class': 'mc-bar' }), x: new K.Spring(0, cfg, 0.05), w: new K.Spring(0, cfg, 0.05), v: new K.Spring(v, cfg, 0.05), d: new K.Spring(0, cfg, 0.002), due: 0 };
      svg.appendChild(m.r); return m;
    });
    var line = sv('path', { 'class': 'mc-line', pathLength: '1' }); line.style.strokeDasharray = '1'; svg.appendChild(line);
    var tgt = sv('line', { 'class': 'mc-tgt' }), tgtL = sv('text', { 'class': 'mc-tgt-l' }); svg.appendChild(tgt); svg.appendChild(tgtL);
    var mo = 'JFMAMJJASOND'.split('').map(function (c) { var t = sv('text', { 'class': 'mc-lab', 'text-anchor': 'middle' }); t.textContent = c; svg.appendChild(t); return t; });
    var qs = [1, 2, 3, 4].map(function (q) { var t = sv('text', { 'class': 'mc-lab', 'text-anchor': 'middle' }); t.textContent = 'Q' + q; svg.appendChild(t); return t; });
    host.appendChild(svg);
    var soft = { k: 200, c: 28 };
    var dmax = new K.Spring(160, soft, 0.05), lp = new K.Spring(0, { k: 110, c: 21 }, 0.002), tg = new K.Spring(0, soft, 0.002), grp = new K.Spring(0, soft, 0.002);
    var st = { line: false, quarter: false, target: false };

    function smooth(p) {
      var d = 'M' + p[0][0].toFixed(1) + ' ' + p[0][1].toFixed(1);
      for (var i = 0; i < p.length - 1; i++) {
        if (KIT === 'blueprint') { d += 'L' + p[i + 1][0].toFixed(1) + ' ' + p[i + 1][1].toFixed(1); continue; }
        var a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], e = p[Math.min(p.length - 1, i + 2)];
        d += 'C' + (b[0] + (c[0] - a[0]) / 6).toFixed(1) + ' ' + (b[1] + (c[1] - a[1]) / 6).toFixed(1) + ' ' + (c[0] - (e[0] - b[0]) / 6).toFixed(1) + ' ' + (c[1] - (e[1] - b[1]) / 6).toFixed(1) + ' ' + c[0].toFixed(1) + ' ' + c[1].toFixed(1);
      }
      return d;
    }
    function aim(now, jump) {
      var pw = Wd - pad.l - pad.r;
      marks.forEach(function (m, i) {
        var q = Math.floor(i / 3), slot = st.quarter ? pw / 4 : pw / 12;
        m.tx = pad.l + slot * ((st.quarter ? q : i) + 0.5); m.tw = slot * (st.quarter ? 0.56 : 0.62);
        m.tv = st.quarter ? data[q * 3] + data[q * 3 + 1] + data[q * 3 + 2] : data[i]; m.td = st.line ? 1 : 0;
        if (jump) { m.x.jump(m.tx); m.w.jump(m.tw); m.v.jump(m.tv); m.d.jump(m.td); m.due = 0; } else m.due = now + (reduced() ? 0 : i * 26);
      });
      dmax.t = st.quarter ? 420 : 160; lp.t = st.line ? 1 : 0; tg.t = st.target ? 1 : 0; grp.t = st.quarter ? 1 : 0;
      if (jump) { dmax.jump(dmax.t); lp.jump(lp.t); tg.jump(tg.t); grp.jump(grp.t); }
    }
    function tick(dt, t) {
      var busy = false, ph = H - pad.t - pad.b, base = H - pad.b, pts = [], pw = Wd - pad.l - pad.r;
      [dmax, lp, tg, grp].forEach(function (s) { if (s.step(dt)) busy = true; });
      marks.forEach(function (m) {
        if (m.due) { if (t >= m.due) { m.x.t = m.tx; m.w.t = m.tw; m.v.t = m.tv; m.d.t = m.td; m.due = 0; } busy = true; }
        if (m.x.step(dt)) busy = true; if (m.w.step(dt)) busy = true; if (m.v.step(dt)) busy = true; if (m.d.step(dt)) busy = true;
        var d = clamp(m.d.x, 0, 1), top = base - clamp(m.v.x / dmax.x, 0, 1.06) * ph, w = Math.max(1, m.w.x + (9 - m.w.x) * d), hg = Math.max(0, base - top), hh = hg + (9 - hg) * d;
        m.r.setAttribute('x', (m.x.x - w / 2).toFixed(1)); m.r.setAttribute('y', (top - 4.5 * d).toFixed(1));
        m.r.setAttribute('width', w.toFixed(1)); m.r.setAttribute('height', Math.max(0, hh).toFixed(1)); m.r.setAttribute('rx', (R0 + (4.5 - R0) * d).toFixed(1));
        pts.push([m.x.x, top]);
      });
      var g = clamp(grp.x, 0, 1), use = g > 0.5 ? [pts[1], pts[4], pts[7], pts[10]] : pts, a = clamp(lp.x, 0, 1), d0 = smooth(use);
      line.setAttribute('d', d0); line.style.strokeDashoffset = (1 - a).toFixed(3); line.style.opacity = a > 0.01 ? 1 : 0;
      area.setAttribute('d', d0 + 'L' + use[use.length - 1][0].toFixed(1) + ' ' + base + 'L' + use[0][0].toFixed(1) + ' ' + base + 'Z'); area.style.opacity = (a * 0.1).toFixed(3);
      grid.forEach(function (gl) {
        var y = base - gl.f * ph;
        gl.ln.setAttribute('x1', pad.l); gl.ln.setAttribute('x2', Wd - pad.r); gl.ln.setAttribute('y1', y); gl.ln.setAttribute('y2', y);
        gl.tx.setAttribute('x', pad.l - 7); gl.tx.setAttribute('y', y + 3.5); gl.tx.textContent = Math.round(dmax.x * gl.f / 10) * 10;
      });
      var tv = 120 * (1 + 2 * g), ty = base - tv / dmax.x * ph, ta = clamp(tg.x, 0, 1);
      tgt.setAttribute('x1', pad.l); tgt.setAttribute('x2', pad.l + pw * ta); tgt.setAttribute('y1', ty); tgt.setAttribute('y2', ty); tgt.style.opacity = ta;
      tgtL.setAttribute('x', Wd - pad.r - 2); tgtL.setAttribute('y', ty - 6); tgtL.textContent = 'target ' + Math.round(tv / 10) * 10; tgtL.style.opacity = ta;
      mo.forEach(function (tx, i) { tx.setAttribute('x', pad.l + pw / 12 * (i + 0.5)); tx.setAttribute('y', H - 5); tx.style.opacity = (1 - g).toFixed(2); });
      qs.forEach(function (tx, i) { tx.setAttribute('x', pad.l + pw / 4 * (i + 0.5)); tx.setAttribute('y', H - 5); tx.style.opacity = g.toFixed(2); });
      return busy;
    }
    function size() {
      var w = host.clientWidth; if (!w || w === Wd) return;
      Wd = w; svg.setAttribute('viewBox', '0 0 ' + Wd + ' ' + H);
      plot.setAttribute('x', pad.l); plot.setAttribute('y', pad.t - 6); plot.setAttribute('width', Wd - pad.l - pad.r); plot.setAttribute('height', H - pad.t - pad.b + 6);
      aim(0, true); tick(0, 0);
    }
    if (W.ResizeObserver) new ResizeObserver(size).observe(host);
    size();
    return { set: function (n) { st.line = n.line; st.quarter = n.quarter; st.target = n.target; if (!Wd) return; aim(performance.now(), false); run(tick); } };
  }
  var mc = MorphChart($('p-chart'), [84, 92, 88, 101, 97, 109, 114, 108, 121, 126, 119, 135]);
  K.Number($('p-n1'), { value: 1294, prefix: '$', unit: 'k', group: ',', style: 'md', emit: false });
  K.Number($('p-n2'), { value: 135, prefix: '$', unit: 'k', style: 'md', emit: false });
  var nTouched = K.Number($('p-touched'), { value: 0, style: 'lg', emit: false });
  var LN = { board: 4, title: 5, range: 5, k1: 6, k2: 7, chart: 8 };
  function hl(s) {
    return s.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; })
      .replace(/("(?:[^"\\]|\\.)*")|(\$[a-z]\w*)|\b([A-Z][A-Za-z]+)(?=\()/g, function (m, s1, v, k) { return s1 ? '<span class="s">' + s1 + '</span>' : v ? '<span class="v">' + v + '</span>' : '<span class="k">' + k + '</span>'; });
  }
  function chartLine(t) { return 'chart = ' + (t.pl ? 'LineChart' : 'BarChart') + '(revenue, {group: "' + (t.pq ? 'quarter' : 'month') + '"' + (t.pt ? ', target: ' + (t.pq ? 360 : 120) : '') + '})'; }
  function headLine(t) { return 'title = Header("Revenue, $k", "' + (t.pq ? 'Quarterly' : 'Monthly') + '")'; }
  function diff(b4) {
    var now = { h: headLine(T), c: chartLine(T) }, h = '<span class="c">// the patch Claude streamed</span>\n';
    if (!b4) { $('p-diff').innerHTML = '<span class="c">// the screen as Claude wrote it; pick a patch above</span>\n' + hl(now.h) + '\n' + hl(now.c); return; }
    [['h', b4.h, now.h], ['c', b4.c, now.c]].forEach(function (r) { h += r[1] === r[2] ? '  ' + hl(r[2]) + '\n' : '<span class="del">- ' + hl(r[1]).replace(/<[^>]+>/g, '') + '</span>\n<span class="add">+ ' + hl(r[2]) + '</span>\n'; });
    $('p-diff').innerHTML = h.replace(/\n$/, '');
  }
  var xr = $('p-xr'), xT = 0;
  function xdraw(hot) {
    if (!T.px) return;
    var base = $('patch-screen').getBoundingClientRect();
    xr.textContent = '';
    all('#patch-screen [data-x]').forEach(function (n) {
      var r = n.getBoundingClientRect(), id = n.getAttribute('data-x'), b = el('div', 'xb' + (hot && hot.indexOf(id) > -1 ? ' hot' : ''));
      b.style.cssText = 'left:' + (r.left - base.left).toFixed(1) + 'px;top:' + (r.top - base.top).toFixed(1) + 'px;width:' + r.width.toFixed(1) + 'px;height:' + r.height.toFixed(1) + 'px';
      b.appendChild(el('b', '', id + ' \u00b7 line ' + LN[id])); xr.appendChild(b);
    });
    W.clearTimeout(xT); if (hot) xT = W.setTimeout(function () { xdraw(); }, 1100);
  }
  function patch(key, on, mine) {
    var b4 = { h: headLine(T), c: chartLine(T) }, btn = D.querySelector('#p-keys [data-p="' + key + '"]');
    T[key] = on; btn.setAttribute('aria-pressed', on);
    if (mine) post({ type: 'input', key: key, value: on });
    if (key === 'px') { xr.classList.toggle('is-on', on); xdraw(); return; }
    mc.set({ line: T.pl, target: T.pt, quarter: T.pq });
    var touched = ['chart'];
    if (key === 'pq') { $('p-sub').textContent = on ? 'Quarterly' : 'Monthly'; touched.push('range'); restart($('p-sub'), 'is-patched'); }
    nTouched.set(touched.length);
    restart($('p-chart'), 'is-patched');
    if (X.cards.patch && X.isActive()) X.cards.patch.patch();
    diff(b4); xdraw(touched);
    code(8, chartLine(T), { patch: true });
  }
  all('#p-keys [data-p]').forEach(function (b) { b.addEventListener('click', function () { var k = b.getAttribute('data-p'); patch(k, !T[k], true); }); });
  diff();

  /* ───────── 3 · the designer's seat: three properties of this world's file ───────── */

  var DEF = { atelier: { r: 14, h: 230, rl: 'Corner radius', lo: 0, hi: 26, st: 1, md: 0.72, sm: 0.43 }, blueprint: { r: 1, h: 41, rl: 'Line weight', lo: 0.5, hi: 3, st: 0.25 }, hardware: { r: 10, h: 26, rl: 'Corner radius', lo: 0, hi: 22, st: 1, md: 0.6, sm: 0.3 } }[KIT];
  var ed = { e: 100, r: DEF.r, h: DEF.h }, live = { e: 100, r: DEF.r, h: DEF.h }, revMsg = 'Nothing to export';
  var inE = $('rev-e'), inR = $('rev-r'), inH = $('rev-h'), seatTag = Tag($('seat-tag'), KIT + '.riv', 'ok');
  inR.min = DEF.lo; inR.max = DEF.hi; inR.step = DEF.st; inR.value = DEF.r; inH.value = DEF.h; $('rev-r-l').textContent = DEF.rl;
  function accent(h) { return KIT === 'atelier' ? 'hsl(' + h + ' 86% 55%)' : 'hsl(' + h + ' 100% 58%)'; }
  function appCode(ms) {
    $('app-code').innerHTML = '<span class="c">// app.ts, the whole integration. Lines changed since this page opened: 0</span>\n' +
      '<span class="k">import</span> kit <span class="k">from</span> <span class="s">\'openui-rive/kits/' + KIT + '.riv\'</span>\n' +
      '<span class="k">const</span> ui = mount(<span class="s">\'#app\'</span>, { kit })' +
      (ms ? '\n<span class="c">// ' + KIT + '.riv changed on disk: reloaded in ' + ms + ' ms, state kept</span>' : '\n<span class="c">// watching ' + KIT + '.riv</span>');
  }
  function show() {
    var dirty = ed.e !== live.e || ed.r !== live.r || ed.h !== live.h;
    $('rev-e-o').textContent = ed.e + '%'; $('rev-r-o').textContent = ed.r + ' px'; $('rev-h-o').firstChild.style.setProperty('--sw', accent(ed.h));
    $('rev-dirty').hidden = !dirty; $('rev-export').disabled = !dirty;
    $('rev-status').textContent = dirty ? 'Edited, not exported' : revMsg;
  }
  function exportRiv() {
    var t0 = performance.now(), scr = $('seat-screen'), st = scr.style;
    live = { e: ed.e, r: ed.r, h: ed.h };
    X.energy = live.e / 100; if (X.isActive()) K.setEnergy(X.energy);
    if (live.h === DEF.h) { st.removeProperty('--accent'); st.removeProperty('--accent-soft'); }
    else { st.setProperty('--accent', accent(live.h)); st.setProperty('--accent-soft', 'hsl(' + live.h + ' 90% 55% / .16)'); }
    if (KIT === 'blueprint') { st.setProperty('--stroke-line', live.r + 'px'); st.setProperty('--chart-stroke', (live.r * 1.5) + 'px'); }
    else { st.setProperty('--radius-lg', live.r + 'px'); st.setProperty('--radius-md', (live.r * DEF.md).toFixed(1) + 'px'); st.setProperty('--radius-sm', (live.r * DEF.sm).toFixed(1) + 'px'); }
    void scr.offsetWidth;
    W.requestAnimationFrame(function () {
      var ms = Math.max(1, Math.round(performance.now() - t0));
      revMsg = 'Exported \u00b7 reloaded in ' + ms + ' ms'; appCode(ms); show();
      seatTag.set(KIT + '.riv \u00b7 reloaded', 'ok');
      restart(scr, 'is-loaded');
      if (X.cards.seat && X.isActive()) X.cards.seat.patch();
      code(2, "import kit from 'openui-rive/kits/" + KIT + ".riv'  // reloaded in " + ms + ' ms, 0 lines changed', { patch: true });
    });
    show();
  }
  inE.addEventListener('input', function () { ed.e = +inE.value; show(); });
  inR.addEventListener('input', function () { ed.r = +inR.value; show(); });
  inH.addEventListener('input', function () { ed.h = +inH.value; show(); });
  $('rev-export').addEventListener('click', exportRiv);
  $('rev-reset').addEventListener('click', function () { ed = { e: 100, r: DEF.r, h: DEF.h }; inE.value = 100; inR.value = DEF.r; inH.value = DEF.h; show(); if (!$('rev-export').disabled) exportRiv(); });
  var nInv = K.Number($('n-inv'), { value: T.inv, style: 'md', emit: false });
  var sInv = K.Slider($('s-inv'), { min: 1, max: 20, step: 1, value: T.inv, bubble: false, label: 'Invites', onInput: function (v) { if (quiet) return; send('inv', v); nInv.set(v); } });
  var tRole = K.Tabs($('tabs-role'), { onChange: function (i) { if (quiet) return; send('role', i); } });
  $('f-mail').addEventListener('input', function () { send('mail', this.value); });
  appCode(0); show();

  /* ───────── 4 · proof ───────── */

  var fleet = $('fleet'), cells = [], stRun = null, stLbl = $('st-run').querySelector('span') || $('st-run');
  var nAvg = K.Number($('st-avg'), { value: 0, style: 'md', emit: false }), nMin = K.Number($('st-min'), { value: 0, style: 'md', emit: false });
  function stressStop(done) {
    stRun = null; stLbl.textContent = 'Run again';
  }
  function stress() {
    if (stRun) { stressStop(false); return; }
    var id = stRun = {}, t0 = performance.now(), last = t0, n = 0, sum = 0, worst = 0, win = 0, winN = 0;
    stLbl.textContent = 'Stop';
    (function step() {
      if (stRun !== id) return;
      var t = performance.now(), dt = t - last, i, c, v; last = t;
      for (i = 0; i < 10 && cells.length < 300; i++) { c = el('i'); fleet.appendChild(c); cells.push(c); }
      for (i = 0; i < 45 && cells.length; i++) { c = cells[(Math.random() * cells.length) | 0]; v = Math.random(); c.style.setProperty('--v', Math.round(15 + v * 85) + '%'); c.className = v > 0.93 ? 'd' : v > 0.8 ? 'w' : ''; }
      if (t - t0 > 500 && dt > 0) {
        n++; sum += dt; winN++; win += dt;
        if (win >= 500) { var f = winN * 1000 / win; worst = worst ? Math.min(worst, f) : f; win = 0; winN = 0; nAvg.set(Math.round(n * 1000 / sum)); nMin.set(Math.round(worst)); }
      }
      if (t - t0 < 9500) W.requestAnimationFrame(step); else stressStop(true);
    })();
  }
  $('st-run').addEventListener('click', stress);

  K.Slider($('s-vol'), { min: 0, max: 100, step: 5, value: 40, suffix: '%', label: 'Volume, percent' });
  K.Tabs($('tabs-fo'), {});
  function describe(n) {
    var role = n.getAttribute('role') || ({ BUTTON: 'button', A: 'link', SELECT: 'list', TEXTAREA: 'text field', INPUT: n.type === 'range' ? 'slider' : 'text field' })[n.tagName] || n.tagName.toLowerCase();
    var name = n.getAttribute('aria-label') || (n.labels && n.labels[0] && n.labels[0].firstElementChild && n.labels[0].firstElementChild.textContent) || n.textContent || n.getAttribute('placeholder') || '';
    var val = n.getAttribute('aria-valuetext') || n.getAttribute('aria-valuenow') || (n.tagName === 'INPUT' ? n.value : '') || (n.getAttribute('aria-pressed') === 'true' ? 'on' : '');
    name = name.replace(/\s+/g, ' ').trim().slice(0, 44);
    return role + (name ? ' \u00b7 ' + name : '') + (val ? ' \u00b7 ' + String(val).slice(0, 24) : '');
  }
  D.addEventListener('focusin', function (e) { var n = e.target; if (n && n !== D.body && n.nodeType === 1) $('fo-name').textContent = describe(n); });
  $('fo-walk').addEventListener('click', function () {
    var list = all('#fo-zone [role="slider"], #fo-zone button, #fo-zone [tabindex="0"]').filter(function (n, i, a) { return !n.disabled && n.tabIndex > -1 && a.indexOf(n) === i; }), i = 0, prev = null;
    (function next() {
      if (prev) prev.style.outline = '';
      if (i >= list.length) return;
      prev = list[i++];
      try { prev.focus({ preventScroll: true }); } catch (err) {}
      prev.style.outline = '2px solid var(--focus)'; prev.style.outlineOffset = '3px';
      W.setTimeout(next, 1100);
    })();
  });
  K.Number($('n-conf'), { value: 71, style: 'lg', emit: false });
  for (var ti = 0; ti < 71; ti++) $('tests').appendChild(el('i'));

  /* ───────── 5 · the footer: five lines, and the three files side by side ───────── */

  function snip() {
    var g = S.gauge, opts = ['atelier', 'blueprint', 'hardware'].map(function (k) { return '<option' + (k === KIT ? ' selected' : '') + '>' + k + '</option>'; }).join('');
    $('snip').innerHTML = '<span class="k">import</span> { mount } <span class="k">from</span> <span class="s">\'openui-rive/web\'</span>\n' +
      '<span class="k">import</span> kit <span class="k">from</span> <span class="s">\'openui-rive/kits/</span><select id="snip-kit" aria-label="Kit file: changing it swaps the world">' + opts + '</select><span class="s">.riv\'</span>\n' +
      (g ? '<span class="k">import</span> { Gauge } <span class="k">from</span> <span class="s">\'./riv\'</span> <span class="c">// Gauge.riv</span>\n' : '<span class="c">// no custom .riv components yet: drop gauge.riv into the first screen</span>\n') +
      '<span class="k">const</span> ui = mount(<span class="s">\'#app\'</span>, { kit, components: [' + (g ? 'Gauge' : '') + '], ghosts: <span class="k">false</span> })\n' +
      'ui.stream(<span class="k">await</span> fetch(<span class="s">\'/api/openui\'</span>, { method: <span class="s">\'POST\'</span>, body: prompt }))';
    $('snip-kit').addEventListener('change', function () {
      var v = this.value, r = this.getBoundingClientRect();
      this.value = KIT;
      if (v !== KIT) post({ type: 'drop', file: v, x: r.left + r.width / 2, y: r.top + r.height / 2 });
    });
  }
  X.hooks.gauge.push(snip);
  snip();
  all('[data-copy]').forEach(function (btn) { btn.addEventListener('click', function () {
    var t = btn.querySelector('.npm-t'), cmd = 'npm i openui-rive';
    var ok = function () { t.textContent = 'Copied'; W.setTimeout(function () { t.textContent = cmd; }, 1400); };
    var fb = function () { var a = el('textarea'); a.value = cmd; a.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0'; D.body.appendChild(a); a.select(); try { if (D.execCommand('copy')) ok(); } catch (err) {} a.remove(); };
    try { navigator.clipboard.writeText(cmd).then(ok, fb); } catch (err) { fb(); }
  }); });

  /* the footer's own links: the ones that point into this page scroll to their section */
  all('.foot a[href^="#"]').forEach(function (a) { a.addEventListener('click', function (e) {
    e.preventDefault();
    var t = a.getAttribute('href').length > 1 ? $(a.getAttribute('href').slice(1)) : null;
    if (t) W.scrollTo({ top: t.id === 'top' ? 0 : t.offsetTop, behavior: reduced() ? 'auto' : 'smooth' });
  }); });

  /* the three-up: the first screen's response in all three kits, alive only while the footer is near and this world is on stage.
     This world is their page: what one of them reports goes to the other two and up to the real page. */
  var three = $('three'), minis = null, minisOn = false;
  function tell(m, msg) { var c = { src: 'hero' }; for (var k in msg) if (k !== 'src' && k !== 'kit') c[k] = msg[k]; try { m.el.contentWindow.postMessage(c, '*'); } catch (err) {} }
  function sync(m) { tell(m, { type: 'state', state: { g: S.g, churn: S.churn, clients: S.clients, metric: S.metric } }); if (S.gauge) tell(m, { type: 'gauge', on: true }); }
  function threeCheck() {
    var r = three.getBoundingClientRect(), near = X.isActive() && r.top < W.innerHeight * 1.25 && r.bottom > -W.innerHeight * 0.25;
    if (near && !minis) minis = ['atelier', 'blueprint', 'hardware'].map(function (k) {
      var f = el('iframe'); f.src = 'w-' + k + '.html#mini'; f.title = 'The same response drawn by ' + k + '.riv'; three.appendChild(f);
      return { kit: k, el: f, ready: false };
    });
    if (minis && near !== minisOn) { minisOn = near; minis.forEach(function (m) { if (m.ready) { tell(m, { type: 'active', on: near }); if (near) sync(m); } }); }
  }
  X.hooks.active.push(function (on) {
    if (!on && minis) { three.textContent = ''; minis = null; minisOn = false; }
    if (!on && stRun) stressStop(false);
    if (on) threeCheck();
  });
  W.addEventListener('message', function (e) {
    var m = e.data;
    if (!minis || !m || m.src !== 'world') return;
    var from = minis.filter(function (x) { return x.el.contentWindow === e.source; })[0];
    if (!from) return;
    if (m.type === 'ready') { from.ready = true; tell(from, { type: 'active', on: minisOn }); sync(from); }
    else if (m.type === 'input') {
      var n = {}; n[m.key] = m.value;
      X.apply(n);
      minis.forEach(function (o) { if (o !== from && o.ready) tell(o, { type: 'state', state: n }); });
      post({ type: 'input', key: m.key, value: m.value });
    } else if (m.type === 'change') post({ type: 'change', key: m.key });
  });
  X.hooks.msg.push(function (m) {
    if (minis && (m.type === 'state' || m.type === 'tick' || m.type === 'gauge')) minis.forEach(function (o) { if (o.ready) tell(o, m); });
  });

  /* ───────── shared state arriving from the page ───────── */

  X.hooks.state.push(function (n) {
    quiet = true;
    if (n.seats != null && n.seats !== T.seats) { T.seats = n.seats; sSeats.set(n.seats); }
    if (n.yearly != null && n.yearly !== T.yearly) { T.yearly = n.yearly; tBill.select(n.yearly ? 1 : 0); }
    if (n.ws != null && $('f-ws').value !== n.ws) { T.ws = n.ws; $('f-ws').value = n.ws; }
    if (n.mail != null && $('f-mail').value !== n.mail) { T.mail = n.mail; $('f-mail').value = n.mail; }
    if (n.role != null && n.role !== T.role) { T.role = n.role; tRole.select(n.role); }
    if (n.inv != null && n.inv !== T.inv) { T.inv = n.inv; sInv.set(n.inv); nInv.set(n.inv); }
    ['pl', 'pt', 'pq', 'px'].forEach(function (k) { if (n[k] != null && n[k] !== T[k]) patch(k, n[k], false); });
    quiet = false;
    if (n.seats != null || n.yearly != null) price();
    /* a world behind the stage follows the scroll of the one on it, section by section */
    if (n.scroll && !X.isActive()) { var s = $(n.scroll.sec); if (s) W.scrollTo(0, Math.round(s.offsetTop + n.scroll.f * s.offsetHeight)); }
  });

  /* ───────── scroll: the scrub, the dock of files, and telling the page where we are ───────── */

  var secs = all('[data-sec]'), dock = $('dockf'), tray = $('tray'), foot = $('foot'), sRaf = 0, sEnd = 0, sAt = 0;
  function where() {
    var y = W.scrollY;
    for (var i = secs.length - 1; i >= 0; i--) if (y >= secs[i].offsetTop - 1) return { sec: secs[i].id, f: (y - secs[i].offsetTop) / Math.max(1, secs[i].offsetHeight) };
    return { sec: secs[0].id, f: 0 };
  }
  function report() { if (!X.isActive()) return; sAt = performance.now(); var w = where(); post({ type: 'scroll', y: W.scrollY, sec: w.sec, f: w.f }); }
  function onScroll() {
    if (sRaf) return;
    sRaf = W.requestAnimationFrame(function () {
      sRaf = 0;
      scrub();
      dock.classList.toggle('is-on', tray.getBoundingClientRect().bottom < 0 && foot.getBoundingClientRect().top > W.innerHeight - 24);
      threeCheck();
      if (T.px) xdraw();
      if (performance.now() - sAt > 110) report();
      W.clearTimeout(sEnd); sEnd = W.setTimeout(report, 150);
    });
  }
  W.addEventListener('scroll', onScroll, { passive: true });
  W.addEventListener('resize', onScroll);

  if (W.MutationObserver) {
    var rm = 0, mo = new MutationObserver(function (list) {
      list.forEach(function (m) { [].forEach.call(m.removedNodes, function (n) { if (n.classList && n.classList.contains('cell')) rm++; }); });
      if (rm) post({ type: 'remounts', n: rm, part: 'sec' });
    });
    all('.sec-screen, .proofs').forEach(function (n) { mo.observe(n, { childList: true }); });
  }

  measureSteps();
  scrub();
})();
