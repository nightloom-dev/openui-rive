/* The sample model behind the hero's AI response, shared by the page and by each world.
   1 284 clients paying $38 a month, growing g percent a month; the gauge, once it is in the screen,
   takes churn off that growth. Sample data: none of these figures describe a real company. */
(function () {
  var ARPU = 38;
  function money(v) { return Math.round(v).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  /* monthly growth after churn, percent */
  function drag(s) { return s.gauge ? s.churn * 0.08 : 0; }
  function eff(s) { return s.g - drag(s); }
  function series(s, m) {
    var out = [], n = s.clients, e = eff(s);
    for (var i = 0; i <= 12; i++) {
      var rev = n * ARPU;
      out.push(Math.round(m === 0 ? rev : m === 1 ? n : Math.max(0, rev * 0.62 - 18000)));
      n *= 1 + e / 100;
    }
    return out;
  }
  function zone(s) { return s.churn >= 70 ? 'danger' : s.churn >= 40 ? 'warn' : 'safe'; }
  function sentence(s) {
    var rev = series(s, 0), end = rev[s.h], d = (end / rev[0] - 1) * 100, cl = series(s, 1)[s.h];
    var t = 'At ' + s.g.toFixed(1) + '% monthly growth, MRR reaches $' + money(end) + ' in ' + s.h + ' months. ' +
      'That is ' + (d >= 0 ? '+' : '\u2212') + Math.abs(d).toFixed(0) + '% on today\u2019s $' + money(rev[0]) + ', with ' + money(cl) + ' clients by then.';
    if (s.gauge) t += ' Churn risk at ' + Math.round(s.churn) + ' takes ' + drag(s).toFixed(1) + ' points off growth every month' +
      (zone(s) === 'danger' ? ', and the forecast stops growing.' : zone(s) === 'warn' ? ', so the curve flattens.' : '.');
    else t += ' Every figure here is bound to the same state, so one change moves them all in a single frame.';
    return t;
  }
  window.HeroModel = { ARPU: ARPU, money: money, drag: drag, eff: eff, series: series, zone: zone, sentence: sentence,
    domains: [[0, 200000], [0, 6000], [0, 120000]], prefixes: ['$', '', '$'],
    labels: (function () { var l = ['Now']; for (var i = 1; i <= 12; i++) l.push(i + ' mo'); return l; })()
  };
})();
