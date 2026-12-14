/* The scripts of the deck in one file (tools/build.py, _scripts). Each one runs as its own <script>, exactly as in a private
 * build with one tag per file: a slip in one figure script (even a syntax error) costs that figure, not the deck. */
(function (files) {
  for (var i = 0; i < files.length; i++) {
    var s = document.createElement('script');
    s.text = files[i][1] + '\n//# sourceURL=' + files[i][0];
    document.head.appendChild(s);
    s.parentNode.removeChild(s);
  }
})([["assets/anim.js", "/*! Animated figures for the deck (step-aware).\n *\n * Markup:   <svg data-anim=\"pd-track\" viewBox=\"0 0 860 550\" style=\"...\"></svg>     any element; static parts may come from Python\n * Script:   assets/anim/pd-track.js   (every file in assets/anim/ is loaded by the build)\n *\n *   DeckAnim.register('pd-track', function (el, A) {\n *     // one-time set-up: create nodes with A.el('path', {stroke: A.C.g, ...}, el)\n *     return function draw(f) { ... };          // called on every animation frame while the slide is shown\n *   });\n *\n * draw(f):  f.t      seconds since the slide was entered (restarts every time the slide is shown)\n *           f.step   build step the slide is at: 0 before the first click, then 1, 2, ... (the slide's .fx elements define the steps)\n *           f.ts     seconds since that build step was entered  -> \"this click starts this motion\"\n *           f.steps  number of build steps on the slide\n * draw must be a PURE function of (t, step, ts): same input, same picture; no state carried between calls, no Math.random\n * (use A.rand(seed)). Then every frame can be reproduced for review:\n *           index.html?animt=2.5#7.3   slide 7 at build step 3, frozen at t = ts = 2.5 s\n *           index.html?still#7.99      every figure frozen at its still time, all steps on\n * data-anim-still=\"SECONDS\" on the element is that still time (default 4): the frame used for overview, print, PDF and for\n * figures on slides that are not being shown. Pick a moment where the figure is complete and readable.\n */\n(function () {\n  'use strict';\n  var NS = 'http://www.w3.org/2000/svg';\n  var q = new URLSearchParams(location.search);\n  var FROZEN = q.has('animt') ? parseFloat(q.get('animt')) : ((q.has('still') || q.has('audit') || q.has('print')) ? 'still' : null);\n  var defs = {}, figs = [];\n  var cur = null, curStep = 0, nsteps = 0, t0 = 0, ts0 = 0, raf = 0;\n\n  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }\n  var A = {\n    C: { g: '#76B900', gbr: '#8fd400', amber: '#f5b301', blue: '#4fc3f7', violet: '#c58cff', red: '#ff6b5e', white: '#fff', mid: '#b8b8b8', mute: '#7d7d7d',\n         line: '#4a4a4a', grid: '#262626', card: '#101010', body: '#8a8f96' },\n    FONT: \"'NVIDIA Sans', Arial, sans-serif\",\n    MATH: \"KaTeX_Math, 'Times New Roman', serif\",\n    HALO: 'paint-order:stroke;stroke:#101010;stroke-width:7px;stroke-linejoin:round',\n    /** create an SVG node: A.el('circle', {cx: 10, cy: 10, r: 4, fill: A.C.g}, parent) */\n    el: function (tag, attrs, parent) {\n      var n = document.createElementNS(NS, tag);\n      if (attrs) A.set(n, attrs);\n      if (parent) parent.appendChild(n);\n      return n;\n    },\n    /** set attributes; `text` sets textContent, `html` innerHTML */\n    set: function (n, attrs) {\n      for (var k in attrs) {\n        if (k === 'text') n.textContent = attrs[k];\n        else if (k === 'html') n.innerHTML = attrs[k];\n        else n.setAttribute(k, attrs[k]);\n      }\n      return n;\n    },\n    /** text node in the deck font: A.text(parent, x, y, 'label', {size: 21, fill: A.C.g, anchor: 'middle', weight: 700, halo: true}) */\n    text: function (parent, x, y, s, o) {\n      o = o || {};\n      return A.el('text', { x: x, y: y, 'text-anchor': o.anchor || 'start', text: s,\n        style: 'font:' + (o.weight || 700) + ' ' + (o.size || 21) + 'px ' + A.FONT + ';fill:' + (o.fill || '#fff') + ';' + (o.halo === false ? '' : A.HALO) }, parent);\n    },\n    clamp: clamp,\n    lerp: function (a, b, u) { return a + (b - a) * u; },\n    /** 0 before a, 1 after b, linear in between */\n    ramp: function (t, a, b) { return clamp((t - a) / (b - a), 0, 1); },\n    /** smooth 0..1 easing of a 0..1 value */\n    ease: function (u) { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); },\n    /** t wrapped into [0, period) */\n    loop: function (t, period) { return ((t % period) + period) % period; },\n    /** deterministic random generator: var r = A.rand(7); r() -> [0, 1) */\n    rand: function (seed) {\n      var a = (seed | 0) + 0x6D2B79F5;\n      return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };\n    },\n    /** standard normal sample from a generator made by A.rand */\n    gauss: function (r) { var u = Math.max(1e-9, r()), v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307179586 * v); },\n    /** 'M x y L x y ...' from [[x, y], ...] */\n    path: function (pts) { var s = ''; for (var i = 0; i < pts.length; i++) s += (i ? 'L' : 'M') + pts[i][0].toFixed(1) + ' ' + pts[i][1].toFixed(1) + ' '; return s; },\n    /** show / hide with opacity (0..1) */\n    show: function (n, o) { n.style.opacity = o; }\n  };\n\n  function slideOf(el) { return el.closest('section.slide'); }\n  function stepCount(slide) {\n    var keys = {}, n = 0;\n    Array.prototype.forEach.call(slide.querySelectorAll('.fx[data-step]'), function (f) { var k = f.getAttribute('data-step'); if (!keys[k]) { keys[k] = 1; n++; } });\n    return n;\n  }\n  /** Create the figures that are not created yet. scope: the slides whose figures are wanted (null: every figure of the deck).\n   *  Returns the records of the figures created by this call. A figure of a far slide costs nothing until its slide comes near. */\n  function setup(scope) {\n    var made = [];\n    Array.prototype.forEach.call(document.querySelectorAll('[data-anim]'), function (el) {\n      if (el._anim) return;\n      var s = slideOf(el);\n      if (scope && scope.indexOf(s) < 0) return;\n      el._anim = true;\n      var name = el.getAttribute('data-anim'), draw = null;\n      if (!defs[name]) { el.setAttribute('data-anim-error', 'no script registered for \"' + name + '\"'); console.error('DeckAnim: no script for', name); return; }\n      try { draw = defs[name](el, A); } catch (e) { el.setAttribute('data-anim-error', String(e && e.message || e)); console.error('DeckAnim setup ' + name, e); return; }\n      if (typeof draw !== 'function') { el.setAttribute('data-anim-error', 'register() callback must return draw(f)'); return; }\n      var rec = { el: el, name: name, draw: draw, slide: s, still: parseFloat(el.getAttribute('data-anim-still') || '4'), nsteps: s ? stepCount(s) : 0 };\n      figs.push(rec); made.push(rec);\n    });\n    return made;\n  }\n  function drawFig(f, frame) {\n    try { f.draw(frame); }\n    catch (e) { if (!f.err) { f.err = true; f.el.setAttribute('data-anim-error', String(e && e.message || e)); console.error('DeckAnim draw ' + f.name, e); } }\n  }\n  function stillOf(f) { return { t: f.still, step: f.nsteps, ts: f.still, steps: f.nsteps }; }\n  function now() { return performance.now() / 1000; }\n  function tick() {\n    raf = 0;\n    if (!cur) return;\n    var t = now(), fr = { t: t - t0, step: curStep, ts: t - ts0, steps: nsteps }, any = false;\n    figs.forEach(function (f) { if (f.slide === cur) { any = true; drawFig(f, fr); } });\n    if (any) raf = requestAnimationFrame(tick);\n  }\n\n  window.DeckAnim = {\n    A: A,\n    register: function (name, fn) { defs[name] = fn; },\n    /** deck.js calls this whenever the shown slide or its build step changes. near: the slides around the shown one (deck.js);\n     *  their figures are created now, so that the next slide appears with its figure already drawn. Without near, or in a frozen\n     *  view (?still, ?animt, ?audit, ?print), every figure of the deck is created at once. */\n    sync: function (slide, step, steps, near) {\n      if (FROZEN !== null) {\n        setup(null);\n        figs.forEach(function (f) {\n          var T = FROZEN === 'still' ? f.still : FROZEN;\n          drawFig(f, f.slide === slide ? { t: T, step: step, ts: T, steps: steps } : stillOf(f));\n        });\n        cur = slide; return;\n      }\n      var made = setup(near ? (near.indexOf(slide) < 0 ? near.concat([slide]) : near) : null);\n      var first = cur === null;                                                            // page load: the shown slide's figures start with their live frame, as before\n      made.forEach(function (f) { if (!first || f.slide !== slide) drawFig(f, stillOf(f)); });   // every other new figure is drawn once in its complete state, as it was at page load before\n      var t = now();\n      if (slide !== cur) {\n        var left = cur;\n        figs.forEach(function (f) { if (f.slide === left && f.slide !== slide) drawFig(f, stillOf(f)); });   // the slide we leave shows its complete figure again\n        cur = slide; t0 = t; ts0 = t; curStep = step;\n      } else if (step !== curStep) { curStep = step; ts0 = t; }\n      nsteps = steps;\n      if (!raf) raf = requestAnimationFrame(tick);\n    },\n    /** overview: every slide is on screen, so every figure is created and drawn in its complete state (the shown slide keeps running) */\n    warmAll: function () { setup(null).forEach(function (f) { if (f.slide !== cur) drawFig(f, stillOf(f)); }); },\n    /** print / PDF: every figure at its still frame */\n    stillAll: function () { setup(null); figs.forEach(function (f) { drawFig(f, stillOf(f)); }); },\n    /** for tests: names of figures whose script failed */\n    errors: function () { return Array.prototype.map.call(document.querySelectorAll('[data-anim-error]'), function (e) { return e.getAttribute('data-anim') + ': ' + e.getAttribute('data-anim-error'); }); }\n  };\n})();\n"], ["assets/anim/hw-intro-same.js", "/* Slide \"Same recipe, four years apart\", last click (tools/slides/01_intro.py).   <svg data-anim=\"hw-intro-same\" viewBox=\"0 0 1740 H\">\n * The svg lies UNDER the statement rows of both clips and spans the slide's content width. At the last click one band grows out of the\n * gap between the two clips, to the left and to the right, until it lies behind the first row on both sides (\"a frozen LLM picks ...\" and\n * \"a frontier agent decides ...\"), and an equals sign appears in the gap: the two rows are the same part of the recipe.\n * data-fig = {\"gap\": [x0, x1], \"step\": K}   the gap between the two rows (svg coordinates) and the click that draws the band.\n * Schematic emphasis only: no data. draw(f) is a pure function of (f.step, f.ts).\n */\nDeckAnim.register('hw-intro-same', function (el, A) {\n  'use strict';\n  var D = JSON.parse(el.getAttribute('data-fig'));\n  var vb = el.viewBox.baseVal, W = vb.width, H = vb.height, mid = (D.gap[0] + D.gap[1]) / 2;\n  var band = A.el('rect', { x: mid, y: 1.5, width: 0, height: H - 3, rx: 9, fill: 'rgba(118,185,0,.17)', stroke: A.C.g, 'stroke-width': 2 }, el);\n  var eq = A.el('g', null, el);\n  A.el('circle', { cx: mid, cy: H / 2, r: H / 2 - 1, fill: '#000', stroke: A.C.g, 'stroke-width': 2 }, eq);\n  A.el('path', { d: 'M' + (mid - 9) + ' ' + (H / 2 - 5) + ' H' + (mid + 9) + ' M' + (mid - 9) + ' ' + (H / 2 + 5) + ' H' + (mid + 9), fill: 'none', stroke: A.C.gbr, 'stroke-width': 3.6, 'stroke-linecap': 'round' }, eq);\n\n  return function draw(f) {\n    var u = f.step < D.step ? 0 : (f.step > D.step ? 1 : A.ease(A.ramp(f.ts, 0.15, 1.0)));\n    var half = (W / 2) * u;                                    // the band grows from the gap to both margins\n    var x0 = Math.max(1, mid - half), x1 = Math.min(W - 1, mid + half);\n    A.set(band, { x: x0, width: Math.max(0, x1 - x0) });\n    A.show(band, u > 0 ? 1 : 0);\n    A.show(eq, f.step < D.step ? 0 : (f.step > D.step ? 1 : A.ramp(f.ts, 0, 0.3)));\n  };\n});\n"], ["assets/anim/hw-intro-swap.js", "/* Slide \"Why put a language model in the loop?\", third reason (tools/slides/01_intro.py).   <svg data-anim=\"hw-intro-swap\" viewBox=\"0 0 560 315\">\n * \"A better model, a better robot\": SayCan, Table 3 (arXiv 2204.01691). The same SayCan system is run with two language models,\n * FLAN (137B) and PaLM (540B), on 101 instructions; the table reports, in total, plans correct 70 % -> 84 % and executed 61 % -> 74 %.\n * The four numbers are the paper's (data-fig, written by the slide file). The boxes and the exchange of the LLM are a schematic.\n *   at its click   FLAN sits in the LLM slot, its two bars grow; FLAN leaves the slot, then PaLM takes it; PaLM's two bars grow under FLAN's.\n *                  Every bar carries the name of its LLM. The rest of the system (right box, locked) never moves.\n *                  The sequence repeats every PERIOD seconds while the click is current.\n *   later clicks   the finished picture.\n * draw(f) is a pure function of (f.step, f.ts).\n */\nDeckAnim.register('hw-intro-swap', function (el, A) {\n  'use strict';\n  var D = JSON.parse(el.getAttribute('data-fig'));           // {step, rows: [[label, flan, palm], ...], a: [name, size], b: [name, size]}\n  var DIM = '#6f9a1f', BR = A.C.gbr, PERIOD = 9;\n  var F = function (size, wt) { return 'font:' + (wt || 700) + ' ' + size + 'px ' + A.FONT; };\n  var all = A.el('g', null, el);\n\n  // ---- top row: the LLM slot, and the rest of the system\n  A.el('text', { x: 20, y: 30, text: 'THE LLM', style: F(20) + ';fill:#8c8c8c;letter-spacing:.1em' }, all);\n  A.el('text', { x: 300, y: 30, text: 'REST OF SAYCAN', style: F(20) + ';fill:#8c8c8c;letter-spacing:.1em' }, all);\n  A.el('rect', { x: 20, y: 44, width: 232, height: 56, rx: 12, fill: '#0c0c0c', stroke: '#4a4a4a', 'stroke-width': 2, 'stroke-dasharray': '6 6' }, all);\n  var clip = A.el('clipPath', { id: 'hw-intro-swap-slot' }, all);                      // the chips never leave the slot: they slide behind its edge\n  A.el('rect', { x: 22, y: 46, width: 228, height: 52, rx: 10 }, clip);\n  var slot = A.el('g', { 'clip-path': 'url(#hw-intro-swap-slot)' }, all);\n  function chip(d, col, ink) {\n    var g = A.el('g', null, slot);\n    A.el('rect', { x: 28, y: 51, width: 216, height: 42, rx: 9, fill: col }, g);\n    A.el('text', { x: 136, y: 80, 'text-anchor': 'middle', text: d[0] + ' · ' + d[1], style: F(24) + ';fill:' + ink }, g);\n    return g;\n  }\n  var cA = chip(D.a, DIM, '#0b1400'), cB = chip(D.b, BR, '#0b1400');\n  A.el('path', { d: 'M258 72 H290 M282 64 L291 72 L282 80', fill: 'none', stroke: '#8c8c8c', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, all);\n  A.el('rect', { x: 300, y: 44, width: 240, height: 56, rx: 12, fill: '#141006', stroke: A.C.amber, 'stroke-width': 2 }, all);\n  A.el('path', { d: 'M322 70 h20 v17 h-20 Z M326 70 v-6 a6 6 0 0 1 12 0 v6', fill: 'none', stroke: A.C.amber, 'stroke-width': 2.6, 'stroke-linejoin': 'round' }, all);   // a lock\n  A.el('text', { x: 356, y: 80, text: 'unchanged', style: F(23) + ';fill:#ffe08a' }, all);\n\n  // ---- the two measures, two bars each (FLAN above, PaLM below), the value at the end of each bar\n  var X0 = 178, FULL = 270, BH = 26;\n  var rows = D.rows.map(function (r, i) {\n    var y = 134 + i * 92;\n    A.el('text', { x: 20, y: y + BH + 9, text: r[0], style: F(21, 500) + ';fill:#e0e0e0' }, all);\n    A.el('line', { x1: X0, y1: y - 6, x2: X0, y2: y + 2 * BH + 10, stroke: '#4a4a4a', 'stroke-width': 2 }, all);\n    var bar = [A.el('rect', { x: X0, y: y, width: 0, height: BH, rx: 4, fill: DIM }, all), A.el('rect', { x: X0, y: y + BH + 4, width: 0, height: BH, rx: 4, fill: BR }, all)];\n    return { v: [r[1], r[2]], bar: bar,\n             who: [A.el('text', { x: X0 + 9, y: y + 20, text: D.a[0], style: F(20) + ';fill:#0b1400' }, all), A.el('text', { x: X0 + 9, y: y + BH + 24, text: D.b[0], style: F(20) + ';fill:#0b1400' }, all)],   // which LLM a bar belongs to, written in the bar\n             num: [A.el('text', { x: X0, y: y + 20, text: r[1] + '%', style: F(22) + ';fill:#c9d8a8' }, all), A.el('text', { x: X0, y: y + BH + 24, text: r[2] + '%', style: F(22) + ';fill:#fff' }, all)] };\n  });\n\n  return function draw(f) {\n    var done = f.step > D.step, t = done ? 6 : A.loop(f.ts, PERIOD);\n    var gA = A.ease(A.ramp(t, 0.3, 1.1));                       // FLAN's bars grow\n    var out = A.ease(A.ramp(t, 1.7, 2.05)), inn = A.ease(A.ramp(t, 2.1, 2.5));   // the LLM is exchanged: FLAN leaves the slot upward, then PaLM comes in from below\n    var gB = A.ease(A.ramp(t, 2.7, 3.7));                       // PaLM's bars grow\n    A.set(cA, { transform: 'translate(0 ' + (-18 * out).toFixed(1) + ')' }); A.show(cA, 1 - out);\n    A.set(cB, { transform: 'translate(0 ' + (18 * (1 - inn)).toFixed(1) + ')' }); A.show(cB, inn);\n    rows.forEach(function (r) {\n      [gA, gB].forEach(function (g, k) {\n        var w = FULL * r.v[k] / 100 * g;\n        A.set(r.bar[k], { width: w.toFixed(1) });\n        A.set(r.num[k], { x: (X0 + w + 9).toFixed(1) });\n        A.show(r.num[k], A.ramp(g, 0.75, 1));\n        A.show(r.who[k], A.ramp(g, 0.45, 0.7));\n      });\n    });\n    A.show(all, f.step < D.step ? 0 : (done ? 1 : Math.min(A.ramp(t, 0, 0.25), 1 - A.ramp(t, PERIOD - 0.5, PERIOD - 0.05))));\n  };\n});\n"], ["assets/anim/hw-intro-sync.js", "/* Text that stays in step with a clip.   Slides \"Same recipe, four years apart\" and \"Why put a language model in the loop?\"\n * (tools/slides/01_intro.py).   <svg data-anim=\"hw-intro-sync\" viewBox=\"0 0 4 4\">: the svg itself shows nothing, it only hosts the clock.\n *\n * The slide file writes, anywhere in the slide, elements with\n *     data-sync=\"<clip name>\"   the clip (assets/video/<clip name>.mp4) whose time this element follows\n *     data-dur=\"7.1\"            length of that clip in seconds\n *     data-on=\"0.5-1.4,5.9-6.8\" spans of the clip's time during which the element carries the class \"lit\"\n * What \"lit\" looks like is CSS of the slide (a dot that lights up, a line that becomes readable, one of several stacked texts).\n * The spans were read off the frames of the clips (tools/slides/01_intro.py lists them with what happens in the picture).\n *\n * Clock: the clip's own currentTime, so text and picture cannot drift apart. When the clip is not playing (print, audit, overview,\n * review screenshots) the clock is the time since the click, wrapped at the clip's length; in review screenshots (?animt, ?still)\n * the clip is also held at that moment, so that the screenshot shows the frame that the text belongs to.\n * Nothing is simulated and nothing is invented here: the script only switches prepared texts on and off.\n */\nDeckAnim.register('hw-intro-sync', function (el, A) {\n  'use strict';\n  var frozen = /[?&](animt|still|audit|print)\\b/.test(location.search), shot = /[?&](animt|still)\\b/.test(location.search);\n  var sec = el.closest('section');\n  var clips = {}, items = [];\n  Array.prototype.forEach.call(sec.querySelectorAll('[data-sync]'), function (n) {\n    var name = n.getAttribute('data-sync');\n    if (!clips[name]) clips[name] = { vid: sec.querySelector('video[src*=\"' + name + '.mp4\"]'), dur: 10, t: 0 };\n    if (n.hasAttribute('data-dur')) clips[name].dur = parseFloat(n.getAttribute('data-dur'));\n    var spans = (n.getAttribute('data-on') || '').split(',').filter(Boolean).map(function (s) { var p = s.split('-'); return [parseFloat(p[0]), parseFloat(p[1])]; });\n    items.push({ n: n, clip: clips[name], spans: spans, lit: null });\n  });\n  function shown(v) { var f = v.closest('.fx'); return !f || f.classList.contains('on'); }\n\n  return function draw(f) {\n    var k, c, v, live, i, it, on, j;\n    for (k in clips) {\n      c = clips[k]; v = c.vid;\n      live = !frozen && v && !v.paused && !v.seeking && v.readyState >= 2;\n      c.t = live ? v.currentTime : A.loop(f.ts, c.dur);\n      if (shot && v && shown(v) && Math.abs(v.currentTime - c.t) > 0.05) { try { v.pause(); v.currentTime = c.t; } catch (e) {} }\n    }\n    for (i = 0; i < items.length; i++) {\n      it = items[i]; on = false;\n      for (j = 0; j < it.spans.length; j++) if (it.clip.t >= it.spans[j][0] && it.clip.t < it.spans[j][1]) { on = true; break; }\n      if (on !== it.lit) { it.lit = on; it.n.classList.toggle('lit', on); }\n    }\n  };\n});\n"]]);

;(function () {
// Device and network hints only affect buffering. All devices play the same files.
const connection = navigator.connection;
const saveData = !!connection && (connection.saveData || /2g|3g/.test(connection.effectiveType));
const compact = saveData || matchMedia('(pointer: coarse), (max-width: 700px), (max-width: 960px) and (max-height: 500px)').matches;

// The player and introductory slides work without the later animated figures.
// Keep the most recent slide/step if the reader navigates during the download.
const figuresURL = document.currentScript.dataset.figures;
let loading;
function loadFigures() {
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = figuresURL;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }
  return loading;
}

function startLecture(boot) {
  if (location.search || (location.hash && location.hash !== '#1')) {
    // Deep links, print and audit need the complete figure registry at boot.
    loadFigures().then(boot, boot);
    return;
  }
  const anim = window.DeckAnim;
  const original = { ...anim };
  let latest, pending = false;
  function requestFigures() {
    if (pending) return;
    pending = true;
    loadFigures().then(() => {
      Object.assign(anim, original);
      if (latest) anim.sync(...latest);
      if (document.documentElement.classList.contains('deck-overview')) {
        if (original.warmAll) anim.warmAll();
        else anim.stillAll();
      }
    }, () => {
      loading = null;
      pending = false; // retry on navigation
    });
  }
  anim.sync = (...args) => {
    latest = args;
    const slide = args[0];
    if (slide.previousElementSibling) requestFigures();
    // The first four slides' figures are bundled with the player.
    if (slide.matches('section:nth-of-type(-n+4)')) original.sync(slide, args[1], args[2], [slide]);
  };
  anim.stillAll = requestFigures;
  if (original.warmAll) anim.warmAll = requestFigures;
  boot();
}

startLecture(function () {
/* Tiny dependency-free slide engine (adapted from the GRAIL CoRL 2026 oral deck engine;
 * additions: speaker notes + timer, on-screen controls, lazy YouTube embeds).
 *
 * Markup:   <div class="deck"> <section class="slide" data-title="..."> ... </section> ... </div>
 * Builds:   any element with class "fx" is revealed step by step (data-step="n" groups/reorders; default = DOM order).
 * Counters: <span data-count-to="88.9" data-decimals="1" data-suffix="%"></span> counts up once visible.
 * Videos:   <video> in the active slide play from the start (muted, looped); inside an .fx they wait for the build.
 * Loading:  nothing of a slide is fetched until the slide comes near. The build writes <video preload="none" data-poster="...">
 *           and <img data-src="...">; warm() gives a slide its pictures and posters when it is the one shown, the one before it or
 *           one of the next three, and the clips of the next slide are buffered ahead. Overview, print, audit and the
 *           frozen views (?still, ?animt) load everything at once, as before. ?eager does the same in the normal view.
 * Notes:    a served page keeps the speaker notes in a file of their own (<div class="deck" data-notes="...">): it is fetched
 *           the first time the notes panel opens (key N, the N button, ?notes) and fills the <aside class="notes"> of every slide.
 *
 * Keys:  → ↓ Space PgDn  next      ← ↑ PgUp  previous      Home/End  first/last
 *        F fullscreen   O overview   B blackout   N speaker notes   T reset timer   ? help   <num>+Enter jump
 * URL:   #7 opens slide 7 · ?print renders every slide (fully built) for PDF export.
 */
(function () {
  'use strict';
  var W = 1920, H = 1080;
  var params = new URLSearchParams(location.search);
  var MODE = params.has('print') ? 'print' : 'main';
  var deck = document.querySelector('.deck');
  // typeset $...$ with KaTeX before anything is measured
  if (window.renderMathInElement) {
    try { renderMathInElement(deck, { delimiters: [{ left: '$', right: '$', display: false }], throwOnError: false, ignoredClasses: ['notes'] }); } catch (e) {}
  }
  var slides = Array.prototype.slice.call(deck.querySelectorAll(':scope > section.slide'));
  var N = slides.length;
  document.documentElement.classList.add('mode-' + MODE);
  // frozen views (screenshots, audit): no fades, entrance animations jump to their end state
  if (params.has('still') || params.has('animt') || params.has('audit')) document.documentElement.classList.add('deck-frozen');

  // ---------- per-slide build steps ----------
  var steps = slides.map(function (s) {
    var frags = Array.prototype.slice.call(s.querySelectorAll('.fx'));
    var auto = 0, keys = [];
    frags.forEach(function (f) {
      var k = f.hasAttribute('data-step') ? parseFloat(f.getAttribute('data-step')) : ++auto;
      if (!f.hasAttribute('data-step')) f.setAttribute('data-step', k);
      if (keys.indexOf(k) < 0) keys.push(k);
    });
    keys.sort(function (a, b) { return a - b; });
    return { frags: frags, keys: keys };
  });

  // ---------- media on demand ----------
  // EAGER: every picture, poster and clip header at once (print, audit, frozen views; ?eager). Otherwise slide by slide: warm().
  var EAGER = MODE === 'print' || params.has('still') || params.has('animt') || params.has('audit') || params.has('eager');
  var AHEAD = 3;                                         // pictures and posters: this many slides ahead (clips: the next slide only)
  function posterOf(v) {                                 // data-poster from the build; else assets/poster/<name>.jpg beside assets/video/<name>.mp4
    var p = v.getAttribute('data-poster');
    if (p) return p;
    var src = v.getAttribute('src') || (v.querySelector('source') || {}).src || '';
    var m = src.match(/([^\/]+)\.mp4$/);
    return m ? src.replace(/video\/[^\/]+\.mp4$/, 'poster/' + m[1] + '.jpg') : '';
  }
  function warm(s) {
    if (!s || s._warm) return;
    s._warm = true; s.setAttribute('data-warm', '');
    Array.prototype.forEach.call(s.querySelectorAll('img[data-src]'), function (im) { im.setAttribute('src', im.getAttribute('data-src')); im.removeAttribute('data-src'); });
    Array.prototype.forEach.call(s.querySelectorAll('video'), function (v) {
      if (v.dataset.src) { v.src = v.dataset.src; v.removeAttribute('data-src'); }
      if (!v.hasAttribute('poster')) { var p = posterOf(v); if (p) v.setAttribute('poster', p); }
    });
  }
  function warmAll() { slides.forEach(warm); }
  function buffer(s, waiting) {                          // fetch the clips of a slide that is about to be shown (matters for remote viewing)
    if (!s) return; s._hot = true;                       // waiting: the slide SHOWN; only its clips that still wait for their click
    warm(s);
    Array.prototype.forEach.call(s.querySelectorAll('video'), function (v) {
      if (v._buf || v.readyState >= 3 || (waiting && (v._started || !v.paused))) return;
      v._buf = true; v.preload = 'auto';
      if (v.networkState !== 2) v.load();                // Chrome starts the download as soon as preload changes: load() would drop that request and ask again
    });
  }
  Array.prototype.forEach.call(deck.querySelectorAll('video'), function (v) {
    v.muted = true; v.loop = !v.hasAttribute('data-once'); v.playsInline = true;
    v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
    if (EAGER) v.setAttribute('preload', 'metadata');
    else if (!v.getAttribute('preload')) v.setAttribute('preload', 'none');
  });
  if (EAGER) warmAll();
  function release(s) {
    s._hot = false; s._cold = true;
    Array.prototype.forEach.call(s.querySelectorAll('video[src]'), function (v) {
      if (!v._buf && !v._live) return;
      v._buf = v._live = v._started = false;
      v.pause(); v.setAttribute('data-src', v.getAttribute('src'));
      v.removeAttribute('src'); v.load();                // with src left in place, Chrome fetches the clip again whatever preload says
    });
  }
  function restore(s) {                                  // near again: src back (figures look clips up by it), nothing fetched yet
    if (!s._cold) return;
    s._cold = false;
    Array.prototype.forEach.call(s.querySelectorAll('video[data-src]'), function (v) {
      v.preload = 'none'; v.setAttribute('src', v.getAttribute('data-src')); v.removeAttribute('data-src');
    });
  }

  var cur = 0, step = 0, bufT = null;

  // ---------- counters ----------
  function fmt(x, d) { return x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function setCounter(el, val) {
    var d = parseInt(el.getAttribute('data-decimals') || '0', 10);
    el.textContent = (el.getAttribute('data-prefix') || '') + fmt(val, d) + (el.getAttribute('data-suffix') || '');
  }
  function runCounter(el) {
    if (el._ran) return; el._ran = true;
    var to = parseFloat(el.getAttribute('data-count-to'));
    var from = parseFloat(el.getAttribute('data-count-from') || '0');
    var dur = parseFloat(el.getAttribute('data-duration') || '1600');
    var delay = parseFloat(el.getAttribute('data-delay') || '0');
    var t0 = null;
    setCounter(el, from);
    function tick(t) {
      if (!el._ran) return;
      if (t0 === null) t0 = t + delay;
      var p = Math.max(0, Math.min(1, (t - t0) / dur));
      var e = 1 - Math.pow(1 - p, 4);
      setCounter(el, from + (to - from) * e);
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }
  function resetCounter(el) { el._ran = false; setCounter(el, parseFloat(el.getAttribute('data-count-from') || '0')); }

  function revealed(el, slide) {
    var f = el.closest('.fx');
    return !f || !slide.contains(f) || f.classList.contains('on');
  }

  // ---------- render ----------
  function render(fromNav) {
    slides.forEach(function (s, i) {
      var was = s.classList.contains('active');
      s.classList.toggle('active', i === cur);
      s.classList.toggle('past', i < cur);
      s.classList.toggle('future', i > cur);
      if (i !== cur) {
        if (was) {
          Array.prototype.forEach.call(s.querySelectorAll('video'), function (v) { v.pause(); v._started = false; });
          Array.prototype.forEach.call(s.querySelectorAll('[data-count-to]'), resetCounter);
        }
      }
    });
    var S = slides[cur], st = steps[cur];
    var near = [], j;                                   // the slide shown, the one before it, the next AHEAD: their pictures and posters
    var currentOnly = !EAGER && (compact || cur === 0);
    if (currentOnly) { warm(S); near.push(S); }
    else for (j = cur - 1; j <= cur + AHEAD; j++) if (j >= 0 && j < N) { warm(slides[j]); near.push(slides[j]); }
    var nx = mainFrom(cur, 1), pv = mainFrom(cur, -1);  // where "next" and "previous" lead (optional slides are skipped)
    if (!currentOnly && nx >= 0) { warm(slides[nx]); if (near.indexOf(slides[nx]) < 0) near.push(slides[nx]); }
    if (!currentOnly && pv >= 0) { warm(slides[pv]); if (near.indexOf(slides[pv]) < 0) near.push(slides[pv]); }
    var limit = step > 0 ? st.keys[step - 1] : -Infinity;
    S._hot = true;
    if (!EAGER && !overview) slides.forEach(function (s) { if (s._hot && near.indexOf(s) < 0) release(s); });
    near.forEach(restore);
    st.frags.forEach(function (f) {
      var k = parseFloat(f.getAttribute('data-step'));
      f.classList.toggle('on', k <= limit);
      f.classList.toggle('current', k === limit);
    });
    S.setAttribute('data-at-step', step);
    if (step === st.keys.length) S.setAttribute('data-last-step', ''); else S.removeAttribute('data-last-step');
    Array.prototype.forEach.call(S.querySelectorAll('video'), function (v) {
      if (revealed(v, S)) {
        if (!v._started) { v._started = true; try { v.currentTime = 0; } catch (e) {} }
        else if (v.ended && v.hasAttribute('data-once')) return;   // play-once videos hold their last frame
        v._live = true; var p = v.play(); if (p && p.catch) p.catch(function (err) { if (err.name === 'NotAllowedError') v.controls = true; });
      } else { v.pause(); v._started = false; }
    });
    Array.prototype.forEach.call(S.querySelectorAll('[data-count-to]'), function (c) {
      if (revealed(c, S)) runCounter(c); else resetCounter(c);
    });
    if (window.DeckAnim) window.DeckAnim.sync(S, step, st.keys.length, near);     // animated figures follow the slide and its build step; figures of nearby slides are set up ahead
    syncEmbeds(S);
    syncNotes(S);
    document.documentElement.style.setProperty('--deck-progress', N > 1 ? (cur / (N - 1)) : 1);
    var counter = document.querySelector('.deck-counter');
    if (counter) counter.textContent = (cur + 1) + ' / ' + N;
    var pos = document.querySelector('.deck-controls .pos');
    var dv = diveCount(cur);
    if (pos) pos.textContent = (cur + 1) + ' / ' + N + (isOpt[cur] ? '  · optional' : (dv ? '  · ↓ ' + dv : '')) + (allMode ? '  · all' : '');
    if (MODE === 'main') {
      try { if (history.replaceState) history.replaceState(null, '', '#' + (cur + 1) + (step ? '.' + step : '')); } catch (e) {}   // not allowed when a <base href> is set (private builds)
    }
    // buffer the clips of the next slide (once each); a moment later, so that what this slide needs goes first on a slow link,
    // and nothing is fetched for slides that are only passed through
    clearTimeout(bufT);
    var at = cur;
    bufT = setTimeout(function () {
      if (at !== cur) return;
      if (!EAGER && (compact || document.hidden || Array.prototype.some.call(S.querySelectorAll('video'),
          function (v) { return v._started && v.readyState < 3; }))) return;
      buffer(slides[at], true);                          // a slide reached by a jump (or within 0.4 s) was never buffered as "next"
      if (nx >= 0) buffer(slides[nx]);                    // the slide "next" leads to, and the next in order (Down): their clips whole.
      buffer(slides[at + 1]);                            // Two ahead gets its pictures and posters only (warm): its clips start to arrive when it becomes "next"
      if (slides[at + 1] && slides[at + 1].classList.contains('chap')) buffer(slides[at + 2]);   // ... except behind a chapter divider, which is passed in seconds
    }, EAGER ? 0 : 1200);
  }

  // ---------- lazy YouTube embeds: <div class="yt" data-yt="ID" data-start="12"> only loads while its slide is active ----------
  function syncEmbeds(S) {
    Array.prototype.forEach.call(deck.querySelectorAll('.yt[data-yt]'), function (box) {
      var live = /^https?:$/.test(location.protocol) && S.contains(box) && revealed(box, S);
      var fr = box.querySelector('iframe');
      if (live && !fr) {
        fr = document.createElement('iframe');
        fr.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(box.getAttribute('data-yt')) +
          '?rel=0&mute=1&autoplay=1&start=' + (parseInt(box.getAttribute('data-start') || '0', 10) || 0);
        fr.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture'); fr.setAttribute('allowfullscreen', '');
        fr.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
        box.appendChild(fr);
      } else if (!live && fr) { box.removeChild(fr); }
    });
  }

  // ---------- speaker notes ----------
  var notesBody = null, notesHead = null, t0 = Date.now();
  var NOTES_SRC = deck.getAttribute('data-notes') || '';   // a served page: the notes are in a file of their own
  var notesAt = NOTES_SRC ? 0 : 2;                         // 0 not asked for · 1 on their way · 2 in the page
  window.DeckNotes = function (list) {                     // the notes file calls this with the notes of every slide, in order
    if (!list || list.length !== N) return;                // a file of another build: never written into the wrong slides (wantNotes then reports the failure)
    slides.forEach(function (s, i) {
      var a = s.querySelector(':scope > aside.notes');
      if (a && typeof list[i] === 'string') a.innerHTML = list[i];
    });
    notesAt = 2;
    if (notesBody) syncNotes(slides[cur]);
  };
  function wantNotes() {
    if (notesAt) return;
    notesAt = 1;
    var sc = document.createElement('script'), over = false;
    function failed() {                                    // also: the file came but did not fill the notes (cut off, an error page), or never came
      if (over || notesAt === 2) return;
      over = true; notesAt = 0;
      if (notesBody) { notesBody.innerHTML = '<span style="opacity:.6">(the notes could not be fetched; press N twice to try again, or reload the page)</span>'; notesBody._key = 'failed'; }
    }
    sc.src = NOTES_SRC;
    sc.onerror = failed; sc.onload = failed;
    setTimeout(failed, 15000);
    document.head.appendChild(sc);
  }
  function notesShown() { return document.documentElement.classList.contains('deck-show-notes'); }
  function toggleNotes() { document.documentElement.classList.toggle('deck-show-notes'); syncNotes(slides[cur]); }
  function syncNotes(S) {
    if (!notesBody) return;
    if (notesAt < 2 && notesShown()) wantNotes();
    var n = S.querySelector('aside.notes');
    var key = cur + '|' + (n ? n.innerHTML.length : 0) + '|' + notesAt;
    if (notesBody._key !== key) {
      notesBody.innerHTML = notesAt === 1 ? '<span style="opacity:.6">(fetching the notes …)</span>' : (n ? n.innerHTML : '<i>(no notes)</i>');
      notesBody._key = key; notesBody.parentNode.scrollTop = 0;
    }
    var dv = diveCount(cur);
    notesHead.textContent = (cur + 1) + ' / ' + N + '  ·  ' + (S.getAttribute('data-title') || '') +
      (isOpt[cur] ? '  ·  optional slide (→ returns to the main path, ↓ next optional)' : (dv ? '  ·  ↓ ' + dv + ' optional slide' + (dv > 1 ? 's' : '') : ''));
    // narration: the paragraph of the current click is highlighted and kept in view
    var ps = notesBody.querySelectorAll('p.nar'), box = notesBody.parentNode;
    Array.prototype.forEach.call(ps, function (p) {
      var k = parseInt(p.getAttribute('data-k'), 10), on = k === step;
      p.classList.toggle('cur', on); p.classList.toggle('done', k < step);
      if (on && box.scrollHeight > box.clientHeight) box.scrollTop = Math.max(0, p.offsetTop - 60);
    });
  }
  function tickTimer() {
    var el = document.querySelector('.deck-notes .tm'); if (!el) return;
    var s = Math.floor((Date.now() - t0) / 1000), m = Math.floor(s / 60); s = s % 60;
    el.textContent = (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function go(i, s) {
    i = Math.max(0, Math.min(N - 1, i));
    cur = i; step = Math.max(0, Math.min(steps[i].keys.length, s || 0));
    render(true);
  }
  // The lecture's main path: slides marked data-opt (deep dives, slides of papers told briefly) are skipped by next / prev.
  // Down / Up walk the deck in order, so Down on a main slide enters the optional slides that follow it. Key A: every slide in order.
  var isOpt = slides.map(function (s) { return s.hasAttribute('data-opt'); });
  var allMode = params.has('all');
  function mainFrom(i, d) { for (var j = i + d; j >= 0 && j < N; j += d) if (allMode || !isOpt[j]) return j; return -1; }
  function diveCount(i) { var n = 0; if (!isOpt[i]) while (i + 1 + n < N && isOpt[i + 1 + n]) n++; return n; }
  function next() {
    if (step < steps[cur].keys.length) { step++; render(true); }
    else { var j = mainFrom(cur, 1); if (j >= 0) go(j, 0); }
  }
  function prev() {
    if (step > 0) { step--; render(true); }
    else { var j = mainFrom(cur, -1); if (j >= 0) go(j, steps[j].keys.length); }
  }
  function down() { if (cur < N - 1) go(cur + 1, 0); }
  function up() { if (cur > 0) go(cur - 1, steps[cur - 1].keys.length); }

  // ---------- scaling ----------
  function fit() {
    if (MODE === 'print') return;
    var availableHeight = window.innerHeight - ((MODE === 'main' && !document.fullscreenElement) ? 64 : 0);
    var s = Math.min(window.innerWidth / W, availableHeight / H);
    deck.style.transform = 'translate(-50%, -50%) scale(' + s + ')';
  }

  // ---------- chrome (progress, counter, help, overview) ----------
  function buildChrome() {
    var bar = document.createElement('div'); bar.className = 'deck-progress'; bar.innerHTML = '<i></i>';
    var ctr = document.createElement('div'); ctr.className = 'deck-counter';
    var help = document.createElement('div'); help.className = 'deck-help';
    help.innerHTML = '<h3>Keyboard</h3><table>' +
      '<tr><td>→ / Space / PgDn</td><td>next build / slide</td></tr>' +
      '<tr><td>← / PgUp</td><td>previous</td></tr>' +
      '<tr><td>↓ / ↑</td><td>into / back through optional slides</td></tr><tr><td>A</td><td>all slides in order (no skipping)</td></tr>' +
      '<tr><td>F</td><td>fullscreen</td></tr><tr><td>O</td><td>overview</td></tr>' +
      '<tr><td>N</td><td>speaker notes</td></tr><tr><td>T</td><td>reset timer</td></tr>' +
      '<tr><td>B</td><td>blackout</td></tr><tr><td>7 Enter</td><td>jump to slide 7</td></tr></table><p>Press ? to close</p>';
    var black = document.createElement('div'); black.className = 'deck-black';
    var notes = document.createElement('div'); notes.className = 'deck-notes';
    notes.innerHTML = '<div class="nh"><span class="tt"></span><span class="tm">00:00</span></div><div class="nb"></div>';
    var ctl = document.createElement('div'); ctl.className = 'deck-controls';
    ctl.innerHTML = '<button data-a="prev" title="Previous">&#8592;</button><span class="pos"></span><button data-a="next" title="Next">&#8594;</button>' +
      '<button data-a="notes" title="Speaker notes (N)">N</button><button data-a="over" title="Overview (O)">&#9638;</button><button data-a="full" title="Fullscreen (F)">&#x26F6;</button>';
    ctl.addEventListener('click', function (e) {
      var a = e.target.getAttribute && e.target.getAttribute('data-a'); if (!a) return;
      if (a === 'prev') prev(); else if (a === 'next') next();
      else if (a === 'notes') toggleNotes();
      else if (a === 'over') toggleOverview();
      else if (a === 'full') toggleFull();
      e.target.blur();
    });
    [bar, ctr, help, black, notes, ctl].forEach(function (el) { document.body.appendChild(el); });
    notesBody = notes.querySelector('.nb'); notesHead = notes.querySelector('.tt');
    setInterval(tickTimer, 1000);
    document.addEventListener('fullscreenchange', fit);
    if (params.has('notes')) document.documentElement.classList.add('deck-show-notes');   // index.html?notes opens with speaker notes visible
  }

  var overview = false;
  function toggleOverview(force) {
    overview = typeof force === 'boolean' ? force : !overview;
    if (overview) { warmAll(); if (window.DeckAnim && window.DeckAnim.warmAll) window.DeckAnim.warmAll(); }   // every slide is on screen at once
    document.documentElement.classList.toggle('deck-overview', overview);
    var cols = Math.ceil(Math.sqrt(N * 1.0)) + 1, rows = Math.ceil(N / cols);
    var gap = 28, cw = (W - gap * (cols + 1)) / cols, sc = cw / W, ch = H * sc;
    var oy = (H - (rows * ch + (rows - 1) * gap)) / 2;
    slides.forEach(function (s, i) {
      if (overview) {
        var c = i % cols, r = Math.floor(i / cols);
        s.style.transform = 'translate(' + (gap + c * (cw + gap)) + 'px,' + (oy + r * (ch + gap)) + 'px) scale(' + sc + ')';
        s.style.transformOrigin = '0 0';
      } else { s.style.transform = ''; s.style.transformOrigin = ''; }
    });
  }

  function toggleFull() {
    if (!document.fullscreenEnabled || !document.documentElement.requestFullscreen || !document.exitFullscreen) return;
    var action = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    action.catch(function () {});
  }

  // ---------- keyboard ----------
  var typed = '';
  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key, act = null;
    if (['ArrowRight', ' ', 'PageDown', 'Enter'].indexOf(k) >= 0 && !(k === 'Enter' && typed)) act = next;
    else if (['ArrowLeft', 'PageUp', 'Backspace'].indexOf(k) >= 0) act = prev;
    else if (k === 'ArrowDown') act = down;
    else if (k === 'ArrowUp') act = up;
    if (act) { e.preventDefault(); typed = ''; act(); return; }
    if (/^[0-9]$/.test(k)) { typed += k; return; }
    if (k === 'Enter' && typed) { var n = parseInt(typed, 10) - 1; typed = ''; go(n, 0); return; }
    typed = '';
    if (k === 'Home') go(0, 0);
    else if (k === 'End') go(N - 1, steps[N - 1].keys.length);
    else if (k === 'f' || k === 'F') toggleFull();
    else if (k === 'a' || k === 'A') { allMode = !allMode; document.documentElement.classList.toggle('deck-all', allMode); render(true); }
    else if (k === 'n' || k === 'N') toggleNotes();
    else if (k === 't' || k === 'T') { t0 = Date.now(); tickTimer(); }
    else if (k === 'o' || k === 'O' || k === 'Escape') toggleOverview(k === 'Escape' ? false : undefined);
    else if (k === 'b' || k === 'B' || k === '.') document.documentElement.classList.toggle('deck-blackout');
    else if (k === '?' || k === 'h' || k === 'H') document.documentElement.classList.toggle('deck-show-help');
  }

  // ---------- print mode ----------
  function printBuild() {
    warmAll();
    slides.forEach(function (s, i) {
      s.classList.add('active');
      steps[i].frags.forEach(function (f) { f.classList.add('on'); });
      Array.prototype.forEach.call(s.querySelectorAll('[data-count-to]'), function (c) { setCounter(c, parseFloat(c.getAttribute('data-count-to'))); });
      Array.prototype.forEach.call(s.querySelectorAll('video'), function (v) { v.removeAttribute('autoplay'); v.pause(); });
    });
    if (window.DeckAnim) window.DeckAnim.stillAll();
  }

  // ---------- auto-fit: shrink the font of .fit boxes until their content fits ----------
  function fitText() {
    Array.prototype.forEach.call(deck.querySelectorAll('.fit'), function (el) {
      var fs = parseFloat(getComputedStyle(el).fontSize), n = 0;
      while (el.scrollHeight > el.clientHeight + 1 && fs > 13 && n++ < 40) { fs -= 0.5; el.style.fontSize = fs + 'px'; }
      el.setAttribute('data-fs', fs);
      if (el.scrollHeight > el.clientHeight + 1) el.setAttribute('data-overflow', '1');
    });
    // layout self-check (read with: chrome --headless --dump-dom): single-line boxes that are clipped
    Array.prototype.forEach.call(deck.querySelectorAll('.s-uh .hd h2, .usc div, .src, .lab'), function (el) {
      if (el.scrollWidth > el.clientWidth + 2) el.setAttribute('data-clip', '1');
    });
    Array.prototype.forEach.call(deck.querySelectorAll('.dn'), function (el) {      // diagram nodes: text must fit the box
      if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) el.setAttribute('data-overflow', '1');
    });
    Array.prototype.forEach.call(deck.querySelectorAll('.dl'), function (el) {      // edge labels must stay inside the canvas
      var c = el.parentNode.getBoundingClientRect(), r = el.getBoundingClientRect();
      if (r.left < c.left - 1 || r.right > c.right + 1 || r.top < c.top - 1 || r.bottom > c.bottom + 1) el.setAttribute('data-clip', '1');
    });
    Array.prototype.forEach.call(deck.querySelectorAll('.dgc'), function (c) {     // diagram edge labels must not sit on a node or on each other
      var ls = Array.prototype.slice.call(c.querySelectorAll('.dl')), ns = Array.prototype.slice.call(c.querySelectorAll('.dn'));
      function hit(a, b, m) { return a.left < b.right - m && b.left < a.right - m && a.top < b.bottom - m && b.top < a.bottom - m; }
      ls.forEach(function (l, i) {
        var r = l.getBoundingClientRect();
        ns.forEach(function (n) { if (hit(r, n.getBoundingClientRect(), 3)) { l.setAttribute('data-clip', '1'); l.setAttribute('data-why', 'label overlaps node ' + n.getAttribute('data-id')); } });
        ls.slice(i + 1).forEach(function (m) { if (hit(r, m.getBoundingClientRect(), 2)) { l.setAttribute('data-clip', '1'); l.setAttribute('data-why', 'label overlaps label "' + m.textContent.slice(0, 20) + '"'); } });
      });
    });
    document.documentElement.setAttribute('data-fit-done', '1');
    if (params.has('audit')) audit();
  }
  // ---------- layout audit (index.html?audit): geometry of every block on every slide, read by tools/audit.py ----------
  function audit() {
    var dr = deck.getBoundingClientRect(), sc = dr.width / W, out = { slides: [] };
    function rr(r) { return { x: Math.round((r.left - dr.left) / sc), y: Math.round((r.top - dr.top) / sc), w: Math.round(r.width / sc), h: Math.round(r.height / sc) }; }
    function tight(el) { var g = document.createRange(); g.selectNodeContents(el); return g.getBoundingClientRect(); }
    function name(el) { return (el.getAttribute('class') || el.tagName.toLowerCase()).split(' ').slice(0, 2).join('.') + ' "' + (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 38) + '"'; }
    slides.forEach(function (s, i) {
      var blocks = [], issues = [], media = [];
      (function walk(parent) {
        Array.prototype.forEach.call(parent.children, function (el) {
          var cl = el.classList, tag = el.tagName.toLowerCase();
          if (tag === 'aside' || cl.contains('trk') || cl.contains('num') || cl.contains('bgv') || cl.contains('shade') || cl.contains('dim')) return;
          if (tag === 'svg' && getComputedStyle(el).pointerEvents === 'none') return;
          var r = el.getBoundingClientRect();
          if (cl.contains('hd') || (r.width * r.height < 16 && el.children.length)) { walk(el); return; }
          if (r.width * r.height < 16) return;
          var textish = /^(h2|h1)$/.test(tag) || cl.contains('kicker') || cl.contains('sub') || cl.contains('cap') || cl.contains('src');
          blocks.push({ el: el, r: rr(textish ? tight(el) : r) });
        });
      })(s);
      var full = function (b) { return b.r.w >= 1900 && b.r.h >= 1000; };
      blocks.forEach(function (b, k) {
        if (!full(b) && (b.r.x < -2 || b.r.y < -2 || b.r.x + b.r.w > W + 2 || b.r.y + b.r.h > H + 2)) issues.push({ kind: 'off-canvas', a: name(b.el), box: b.r });
        if (!full(b) && s.querySelector(':scope > .trk') && b.r.y + b.r.h > 1010 && b.r.y < 1050) issues.push({ kind: 'into-footer', a: name(b.el), box: b.r });
        if (!full(b) && s.querySelector(':scope > .trk') && b.r.w > 40 && (b.r.x < 84 || b.r.x + b.r.w > 1836)) issues.push({ kind: 'outside-margins', a: name(b.el), box: b.r });
        blocks.slice(k + 1).forEach(function (c) {
          if (full(b) || full(c)) return;
          var iw = Math.min(b.r.x + b.r.w, c.r.x + c.r.w) - Math.max(b.r.x, c.r.x), ih = Math.min(b.r.y + b.r.h, c.r.y + c.r.h) - Math.max(b.r.y, c.r.y);
          if (iw > 4 && ih > 4 && iw * ih / Math.min(b.r.w * b.r.h, c.r.w * c.r.h) > 0.02) issues.push({ kind: 'overlap', a: name(b.el), b: name(c.el), px: iw + 'x' + ih });
        });
      });
      Array.prototype.forEach.call(s.querySelectorAll('.src, .hand > div, .callout, .c3 > div, .stat, .fb, .uc, .dn, .chain > div, .rm > div, .lens .v, .lens .k, .gt > div, .hp > div, .ftl, .badge, .usc > div, .pn, .vcap'), function (el) {
        if (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) issues.push({ kind: 'text-overflows-box', a: name(el), by: (el.scrollWidth - el.clientWidth) + 'x' + (el.scrollHeight - el.clientHeight) });
      });
      // kit (tools/slides/00_kit.py): number tiles centre their text, so text that is too tall sticks out at the top AND the bottom: compare rectangles
      Array.prototype.forEach.call(s.querySelectorAll('.nt > div, .nt > b'), function (el) {
        var a = el.getBoundingClientRect(), p = el.parentNode.getBoundingClientRect();
        if (a.top < p.top + 2 * sc || a.bottom > p.bottom - 2 * sc || a.right > p.right - 4 * sc) issues.push({ kind: 'text-overflows-box', a: name(el.parentNode), by: Math.round((a.height - p.height) / sc) + ' px too tall' });
      });
      Array.prototype.forEach.call(s.querySelectorAll('.inh, .clm, .lz .c, .tm, .tm .ln, .callout.tk, .ob'), function (el) {
        if (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) issues.push({ kind: 'text-overflows-box', a: name(el), by: (el.scrollWidth - el.clientWidth) + 'x' + (el.scrollHeight - el.clientHeight) });
      });
      Array.prototype.forEach.call(s.querySelectorAll('.hd h2, .hd .sub'), function (el) {
        var g = document.createRange(); g.selectNodeContents(el); var a = g.getBoundingClientRect();
        if ((a.right - dr.left) / sc > 1836) issues.push({ kind: 'outside-margins', a: name(el), by: Math.round((a.right - dr.left) / sc - 1830) + ' px past the right margin' });
      });
      Array.prototype.forEach.call(s.querySelectorAll('.vc > .lab, .tile > .lab'), function (el) {
        var a = el.getBoundingClientRect(), p = el.parentNode.getBoundingClientRect();
        if (a.right > p.right - 4 * sc || a.left < p.left) issues.push({ kind: 'label-clipped-by-card', a: name(el) });
      });
      Array.prototype.forEach.call(s.querySelectorAll('[data-overflow], [data-clip]'), function (el) { issues.push({ kind: 'fit-check', a: name(el), why: el.getAttribute('data-why') || '' }); });
      Array.prototype.forEach.call(s.querySelectorAll('[data-anim-error]'), function (el) { issues.push({ kind: 'anim-error', a: el.getAttribute('data-anim'), why: el.getAttribute('data-anim-error') }); });
      Array.prototype.forEach.call(s.querySelectorAll('[data-anim]'), function (el) { if (!el._anim) issues.push({ kind: 'anim-error', a: el.getAttribute('data-anim'), why: 'never set up' }); });
      Array.prototype.forEach.call(s.querySelectorAll('video, .vc img, .tile img, img.bgv'), function (m) {
        var r = rr(m.getBoundingClientRect());
        media.push({ src: (m.getAttribute('src') || '').split('/').pop(), w: r.w, h: r.h, fit: getComputedStyle(m).objectFit, nw: m.naturalWidth || 0, nh: m.naturalHeight || 0, eq: !!m.closest('.eqsz') });
      });
      out.slides.push({ n: i + 1, title: s.getAttribute('data-title') || '', issues: issues, media: media });
    });
    out.fonts = { failed: [] };                         // a font file that did not load (tools/build.py refuses to publish such a page)
    if (document.fonts) document.fonts.forEach(function (f) { if (f.status === 'error') out.fonts.failed.push(f.family + ' ' + f.weight + ' ' + f.style); });
    var pre = document.createElement('pre'); pre.id = 'audit-json'; pre.textContent = JSON.stringify(out); document.body.appendChild(pre);
  }
  function whenPictures(cb) {                           // audit: the natural size of every picture is part of the report
    var ims = Array.prototype.filter.call(deck.querySelectorAll('img'), function (im) { return im.getAttribute('src') && !im.complete; });
    var left = ims.length, done = false;
    function fin() { if (!done) { done = true; cb(); } }
    if (!left) return fin();
    ims.forEach(function (im) { var f = function () { if (--left <= 0) fin(); }; im.addEventListener('load', f); im.addEventListener('error', f); });
    setTimeout(fin, 8000);
  }
  var fitWhenReady = params.has('audit') ? function () { whenPictures(fitText); } : fitText;
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitWhenReady); else window.addEventListener('load', fitWhenReady);

  document.addEventListener('visibilitychange', function () {
    if (MODE !== 'main') return;
    if (document.hidden) {
      clearTimeout(bufT);
      slides[cur].querySelectorAll('video').forEach(function (v) { v.pause(); });
    } else if (!overview) render(false);
  });
  // ---------- boot ----------
  if (MODE === 'print') { printBuild(); return; }
  fit(); window.addEventListener('resize', fit);
  if (MODE === 'main') {
    buildChrome();
    document.addEventListener('keydown', function (e) { onKey(e); });
    slides.forEach(function (s, i) { s.addEventListener('click', function () { if (overview) { toggleOverview(false); go(i, 0); } }); });
    // fullscreen polish: hide the mouse cursor after 1.5 s without movement
    var hideT = null;
    document.addEventListener('mousemove', function () {
      document.documentElement.classList.remove('deck-hide-cursor');
      clearTimeout(hideT); hideT = setTimeout(function () { document.documentElement.classList.add('deck-hide-cursor'); }, 1500);
    });
    var tx = null;
    document.addEventListener('touchstart', function (e) { tx = e.touches[0].clientX; }, { passive: true });
    document.addEventListener('touchend', function (e) { if (tx === null) return; var dx = e.changedTouches[0].clientX - tx; if (Math.abs(dx) > 50) (dx < 0 ? next : prev)(); tx = null; });
    var hm = (location.hash || '').match(/^#(\d+)(?:\.(\d+))?/);   // #7 or #7.2 (slide 7, build 2)
    go(hm ? parseInt(hm[1], 10) - 1 : 0, hm && hm[2] ? parseInt(hm[2], 10) : 0);
  } else {
    go(0, 0);
  }
  window.Deck = window.GrailDeck = { next: next, prev: prev, down: down, up: up, go: go, get index() { return cur; }, get step() { return step; }, count: N, steps: steps };
})();

});
})();
