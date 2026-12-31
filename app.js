(function () {
  'use strict';
  var PAPERS = { Letter: { w: 215.9, h: 279.4 }, A4: { w: 210, h: 297 } };
  var CELL_H = 64;
  var TITLE_H = 9;
  var NAME_H = 8;
  var HEAD_GAP = 3;
  var KEY_HEAD_H = 9;
  var COL_GAP = 8;
  var PRECISIONS = {
    hour: { label: "o'clock only", step: 60, minutes: [0] },
    half: { label: 'hour and half hour', step: 30, minutes: [0, 30] },
    quarter: { label: 'quarter hours', step: 15, minutes: [0, 15, 30, 45] },
    fives: { label: 'five-minute steps', step: 5, minutes: [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] },
    exact: { label: 'exact minute', step: 1, minutes: [] }
  };
  var lastState = { valid: false, error: 'not rendered' };
  function el(id) { return document.getElementById(id); }
  function round3(v) { return Math.round(v * 1000) / 1000; }
  function svgEl(tag, attrs) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function wrapHour(h) { return ((h - 1 + 12) % 12) + 1; }
  function digital(hour, minute) { return hour + ':' + (minute < 10 ? '0' : '') + minute; }
  function pointOn(cx, cy, radius, angleDeg) {
    var rad = angleDeg * Math.PI / 180;
    return { x: round3(cx + radius * Math.sin(rad)), y: round3(cy - radius * Math.cos(rad)) };
  }
  function paginate(items, cols, rowsFirst, rowsRest) {
    var pages = [];
    var i = 0;
    var first = true;
    while (i < items.length) {
      var cap = (first ? rowsFirst : rowsRest) * cols;
      if (cap < 1) cap = cols;
      pages.push(items.slice(i, i + cap));
      i += cap;
      first = false;
    }
    if (!pages.length) pages.push([]);
    return pages;
  }
  function makeChoices(item, step, rng) {
    var h = item.hour, m = item.minute;
    var raw = [
      [wrapHour(h + 1), m],
      [wrapHour(h - 1), m],
      [h, (m + (step === 60 ? 30 : step)) % 60],
      [h, ((m - (step === 60 ? 30 : step)) + 60) % 60],
      [wrapHour(h + 1), (m + 5) % 60],
      [h, (m + 5) % 60],
      [h, ((m - 5) + 60) % 60],
      [h, (m + 15) % 60],
      [h, ((m - 15) + 60) % 60]
    ];
    var seen = {};
    seen[h + ':' + m] = true;
    var distractors = [];
    raw.forEach(function (c) {
      var key = c[0] + ':' + c[1];
      if (seen[key]) return;
      if (c[1] % step !== 0) return;
      seen[key] = true;
      distractors.push({ hour: c[0], minute: c[1], text: digital(c[0], c[1]) });
    });
    var choices = [{ hour: h, minute: m, text: digital(h, m), correct: true }].concat(distractors.slice(0, 2).map(function (d) { return { hour: d.hour, minute: d.minute, text: d.text, correct: false }; }));
    for (var i = choices.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = choices[i]; choices[i] = choices[j]; choices[j] = tmp;
    }
    var correctIdx = -1;
    choices.forEach(function (c, idx) { if (c.correct) correctIdx = idx; });
    return { choices: choices, correctIdx: correctIdx };
  }
  function render() {
    var sheet = el('sheet');
    var title = String(el('titleInput').value || '').trim();
    var precisionKey = el('precisionSelect').value;
    var prec = PRECISIONS[precisionKey] || PRECISIONS.quarter;
    var mode = el('modeSelect').value;
    var count = Number(el('countSelect').value);
    var cols = Number(el('columnsSelect').value);
    var seedRaw = String(el('seedInput').value || '').trim();
    var seed = seedRaw === '' ? NaN : Number(seedRaw);
    var margin = Number(el('marginSelect').value);
    var numbersOn = el('numbersCheck').checked;
    var stepsOn = el('stepsCheck').checked;
    var nameLine = el('nameLineCheck').checked;
    var keyOn = el('keyCheck').checked;
    var paper = el('paperSelect').value;
    var orientation = el('orientationSelect').value;
    var pd = PAPERS[paper];
    var pw = orientation === 'landscape' ? pd.h : pd.w;
    var ph = orientation === 'landscape' ? pd.w : pd.h;
    var innerW = round3(pw - 2 * margin);
    var innerH = round3(ph - 2 * margin);
    var cellGap = cols > 1 ? COL_GAP : 0;
    var cellW = round3((innerW - cellGap * (cols - 1)) / cols);
    var cellH = CELL_H;
    var header1Mm = (title ? TITLE_H : 0) + (nameLine ? NAME_H : 0) + ((title || nameLine) ? HEAD_GAP : 0);
    var rowsFirst = Math.floor((innerH - header1Mm + 1e-9) / cellH);
    var rowsRest = Math.floor((innerH + 1e-9) / cellH);
    var keyRowsFirst = Math.floor((innerH - KEY_HEAD_H + 1e-9) / cellH);
    sheet.dataset.orientation = orientation;
    sheet.dataset.paper = paper;
    el('pageRule').textContent = '@page { size: ' + paper + ' ' + orientation + '; margin: 0; }';
    var base = {
      title: title, precision: precisionKey, mode: mode, count: count, columns: cols, seed: seed,
      marginMm: margin, numbersOn: numbersOn, stepsOn: stepsOn, nameLine: nameLine, keyOn: keyOn,
      paper: paper, orientation: orientation, pw: pw, ph: ph, innerW: innerW, innerH: innerH,
      cellW: cellW, cellH: cellH, header1Mm: header1Mm, rowsFirst: rowsFirst, rowsRest: rowsRest
    };
    function fail(msg) {
      sheet.textContent = '';
      var m = document.createElement('div');
      m.className = 'chart-error';
      m.textContent = msg;
      sheet.appendChild(m);
      el('sheetInfo').textContent = '';
      var eb = el('formError');
      eb.hidden = false;
      eb.textContent = msg;
      el('printBtn').disabled = true;
      lastState = Object.assign({}, base, {
        valid: false, error: msg, pages: 0, pagesQ: 0, pagesK: 0, totalPages: 0,
        items: [], available: 0, qOnPage: [], kOnPage: [], renderedClocks: 0
      });
      return lastState;
    }
    if (title.length > 40) return fail('Sheet title must be 40 characters or fewer.');
    if (title && title.length * 6.5 * 0.58 > innerW) return fail('Sheet title is too long for this paper and margins. Shorten the title or reduce the margins.');
    if (!isFinite(seed) || Math.floor(seed) !== seed || seed < 0 || seed > 999999999) return fail('Enter a whole-number seed between 0 and 999999999, or press New set.');
    if (!isFinite(count) || count < 4 || count > 24) return fail('Choose 4 to 24 clocks.');
    if (!isFinite(cols) || cols < 1 || cols > 3) return fail('Choose 1 to 3 columns.');
    if (rowsFirst < 1 || cellH > innerH) return fail('Those cells are taller than one page. Choose landscape margins or smaller margins.');
    var pool = [];
    var mins = prec.minutes.length ? prec.minutes : (function () { var a = []; for (var mm = 0; mm < 60; mm++) a.push(mm); return a; })();
    for (var hh = 1; hh <= 12; hh++) mins.forEach(function (mn) { pool.push({ hour: hh, minute: mn }); });
    var available = pool.length;
    if (count > available) return fail('Only ' + available + ' different times at this level. Ask for ' + available + ' clocks or fewer, or pick a harder level.');
    var rng = mulberry32(seed);
    var shuffled = pool.slice();
    for (var i = shuffled.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = tmp;
    }
    var cycle = ['read', 'draw', 'circle'];
    var items = [];
    for (var qi = 0; qi < count; qi++) {
      var c = shuffled[qi];
      var modeItem = mode === 'mixed' ? cycle[qi % 3] : mode;
      var hourAngle = round3(((c.hour % 12) + c.minute / 60) * 30);
      var minuteAngle = round3(c.minute * 6);
      var made = modeItem === 'circle' ? makeChoices(c, prec.step, rng) : { choices: null, correctIdx: -1 };
      items.push({
        hour: c.hour, minute: c.minute, digital: digital(c.hour, c.minute),
        modeItem: modeItem, hourAngle: hourAngle, minuteAngle: minuteAngle,
        choices: made.choices, correctIdx: made.correctIdx
      });
    }
    var qPages = paginate(items, cols, rowsFirst, rowsRest);
    var kPages = keyOn ? paginate(items, cols, keyRowsFirst, rowsRest) : [];
    var qOnPage = qPages.map(function (p) { return p.length; });
    var kOnPage = kPages.map(function (p) { return p.length; });
    sheet.textContent = '';
    var renderedClocks = 0;
    function drawClock(svg, cx, cy, r, item, showHands) {
      renderedClocks++;
      var centreX = round3(cx + cellW / 2);
      var centreY = cy;
      svg.appendChild(svgEl('circle', { cx: centreX, cy: round3(centreY), r: r, fill: '#ffffff', stroke: '#16202e', 'stroke-width': 0.7, 'class': 'cp-clock' }));
      var ti;
      for (ti = 0; ti < 12; ti++) {
        var a1 = ti * 30;
        var pInner = pointOn(centreX, centreY, r - 2.6, a1);
        var pOuter = pointOn(centreX, centreY, r - 0.7, a1);
        svg.appendChild(svgEl('line', { x1: pInner.x, y1: pInner.y, x2: pOuter.x, y2: pOuter.y, stroke: '#16202e', 'stroke-width': 0.55, 'class': 'cp-tick' }));
      }
      if (stepsOn) {
        for (ti = 1; ti < 60; ti++) {
          if (ti % 5 === 0) continue;
          var ma = ti * 6;
          var mi = pointOn(centreX, centreY, r - 2.1, ma);
          var mo = pointOn(centreX, centreY, r - 0.7, ma);
          svg.appendChild(svgEl('line', { x1: mi.x, y1: mi.y, x2: mo.x, y2: mo.y, stroke: '#5a6d84', 'stroke-width': 0.35, 'class': 'cp-minute-tick' }));
        }
      }
      if (numbersOn) {
        for (ti = 1; ti <= 12; ti++) {
          var np = pointOn(centreX, centreY, r * 0.68, ti * 30);
          var nt = svgEl('text', { x: np.x, y: round3(np.y + r * 0.085), 'text-anchor': 'middle', 'font-size': round3(r * 0.24), fill: '#16202e', 'class': 'cp-number' });
          nt.textContent = String(ti);
          svg.appendChild(nt);
        }
      }
      if (showHands) {
        var hp = pointOn(centreX, centreY, r * 0.55, item.hourAngle);
        svg.appendChild(svgEl('line', { x1: centreX, y1: round3(centreY), x2: hp.x, y2: hp.y, stroke: '#16202e', 'stroke-width': 1.15, 'stroke-linecap': 'round', 'class': 'cp-hand-hour' }));
        var mp = pointOn(centreX, centreY, r * 0.82, item.minuteAngle);
        svg.appendChild(svgEl('line', { x1: centreX, y1: round3(centreY), x2: mp.x, y2: mp.y, stroke: '#16202e', 'stroke-width': 0.8, 'stroke-linecap': 'round', 'class': 'cp-hand-minute' }));
      }
      svg.appendChild(svgEl('circle', { cx: centreX, cy: round3(centreY), r: 1.3, fill: '#16202e', 'class': 'cp-centre' }));
      return centreY;
    }
    function drawCell(svg, item, cx, cy, isKey) {
      var centreX = round3(cx + cellW / 2);
      if (item.modeItem === 'circle') {
        drawClock(svg, cx, round3(cy + 21), 18, item, true);
        var boxW = round3((cellW - 8) / 3);
        item.choices.forEach(function (ch, idx) {
          var bx = round3(cx + 2 + idx * (boxW + 2));
          var isCorrect = isKey && ch.correct;
          svg.appendChild(svgEl('rect', { x: bx, y: round3(cy + 43), width: boxW, height: 15, fill: 'none', stroke: isCorrect ? '#16202e' : '#93a5bb', 'stroke-width': isCorrect ? 1.1 : 0.5, 'class': isCorrect ? 'cp-choice-box cp-choice-correct' : 'cp-choice-box' }));
          var ct = svgEl('text', { x: round3(bx + boxW / 2), y: round3(cy + 53.5), 'text-anchor': 'middle', 'font-size': 6.2, 'font-weight': isCorrect ? 700 : 500, fill: '#16202e', 'class': isCorrect ? 'cp-choice cp-choice-correct-text' : 'cp-choice' });
          ct.textContent = ch.text;
          svg.appendChild(ct);
        });
        return;
      }
      if (item.modeItem === 'draw') {
        drawClock(svg, cx, round3(cy + 25), 21, item, isKey);
        if (isKey) {
          var at = svgEl('text', { x: centreX, y: round3(cy + 56), 'text-anchor': 'middle', 'font-size': 6.5, 'font-weight': 700, fill: '#16202e', 'class': 'cp-answer' });
          at.textContent = item.digital;
          svg.appendChild(at);
        } else {
          var pt = svgEl('text', { x: centreX, y: round3(cy + 56), 'text-anchor': 'middle', 'font-size': 6, 'font-weight': 600, fill: '#16202e', 'class': 'cp-prompt' });
          pt.textContent = 'Draw the hands: ' + item.digital;
          svg.appendChild(pt);
        }
        return;
      }
      drawClock(svg, cx, round3(cy + 25), 21, item, true);
      if (isKey) {
        var at2 = svgEl('text', { x: centreX, y: round3(cy + 56), 'text-anchor': 'middle', 'font-size': 6.5, 'font-weight': 700, fill: '#16202e', 'class': 'cp-answer' });
        at2.textContent = item.digital;
        svg.appendChild(at2);
      } else {
        svg.appendChild(svgEl('line', { x1: round3(centreX - 15), y1: round3(cy + 54), x2: round3(centreX + 15), y2: round3(cy + 54), stroke: '#3366aa', 'stroke-width': 0.45, 'class': 'cp-write-line' }));
        var wt = svgEl('text', { x: centreX, y: round3(cy + 60), 'text-anchor': 'middle', 'font-size': 4.2, fill: '#5a6d84', 'class': 'cp-write-label' });
        wt.textContent = 'Write the time';
        svg.appendChild(wt);
      }
    }
    function drawPage(pageItems, kind, pageIdx) {
      var isFirstQ = kind === 'q' && pageIdx === 0;
      var isFirstK = kind === 'k' && pageIdx === 0;
      sheet.style.setProperty('--pw', pw + 'mm');
      sheet.style.setProperty('--ph', ph + 'mm');
      var page = document.createElement('div');
      page.className = 'sheet-page' + (kind === 'k' ? ' key-page' : ' question-page');
      page.dataset.kind = kind;
      page.style.aspectRatio = pw + ' / ' + ph;
      var svg = svgEl('svg', { viewBox: '0 0 ' + pw + ' ' + ph, role: 'img', 'aria-label': (kind === 'k' ? 'Answer key page ' + (pageIdx + 1) : 'Telling time worksheet page ' + (pageIdx + 1)) });
      var hy = margin;
      if (isFirstQ) {
        if (title) {
          var t = svgEl('text', { x: round3(pw / 2), y: round3(hy + 7), 'text-anchor': 'middle', 'font-size': 6.5, 'font-weight': 700, fill: '#16202e', 'class': 'cp-title' });
          t.textContent = title;
          svg.appendChild(t);
          hy += TITLE_H;
        }
        if (nameLine) {
          var ny = round3(hy + 6);
          var nlab = svgEl('text', { x: margin, y: ny, 'font-size': 4.5, fill: '#33475f', 'class': 'cp-name-label' });
          nlab.textContent = 'Name:';
          svg.appendChild(nlab);
          svg.appendChild(svgEl('line', { x1: round3(margin + 11), y1: round3(ny + 0.4), x2: round3(margin + 82), y2: round3(ny + 0.4), stroke: '#3366aa', 'stroke-width': 0.4, 'class': 'cp-name-line' }));
          var dlab = svgEl('text', { x: round3(margin + 92), y: ny, 'font-size': 4.5, fill: '#33475f', 'class': 'cp-date-label' });
          dlab.textContent = 'Date:';
          svg.appendChild(dlab);
          svg.appendChild(svgEl('line', { x1: round3(margin + 103), y1: round3(ny + 0.4), x2: round3(margin + 145), y2: round3(ny + 0.4), stroke: '#3366aa', 'stroke-width': 0.4, 'class': 'cp-name-line' }));
          hy += NAME_H;
        }
        hy += HEAD_GAP;
      }
      if (isFirstK) {
        var kt = svgEl('text', { x: round3(pw / 2), y: round3(hy + 6.5), 'text-anchor': 'middle', 'font-size': 6.5, 'font-weight': 700, fill: '#16202e', 'class': 'cp-key-title' });
        kt.textContent = 'Answer Key';
        svg.appendChild(kt);
        hy += KEY_HEAD_H;
      }
      pageItems.forEach(function (item, idx) {
        var row = Math.floor(idx / cols);
        var col = idx % cols;
        var cx = round3(margin + col * (cellW + cellGap));
        var cy = round3(hy + row * cellH);
        drawCell(svg, item, cx, cy, kind === 'k');
      });
      page.appendChild(svg);
      sheet.appendChild(page);
    }
    qPages.forEach(function (p, idx) { drawPage(p, 'q', idx); });
    kPages.forEach(function (p, idx) { drawPage(p, 'k', idx); });
    var modeLabel = mode === 'mixed' ? 'mixed types' : (mode === 'draw' ? 'draw the hands' : (mode === 'circle' ? 'circle the right time' : 'read and write'));
    el('sheetInfo').textContent = count + ' clocks - ' + prec.label + ' - ' + modeLabel + ' - seed ' + seed + ' - ' + qPages.length + ' question page' + (qPages.length === 1 ? '' : 's') + (keyOn ? ' + ' + kPages.length + ' answer key page' + (kPages.length === 1 ? '' : 's') : '') + ' - ' + paper + ' ' + orientation + '.';
    var eb2 = el('formError');
    eb2.hidden = true;
    eb2.textContent = '';
    el('printBtn').disabled = false;
    lastState = Object.assign({}, base, {
      valid: true, error: '', pages: qPages.length, pagesQ: qPages.length, pagesK: kPages.length,
      totalPages: qPages.length + kPages.length, items: items, available: available,
      qOnPage: qOnPage, kOnPage: kPages.length ? kOnPage : [], renderedClocks: renderedClocks, keyRowsFirst: keyRowsFirst
    });
    return lastState;
  }
  function init() {
    var controls = document.querySelectorAll('#titleInput,#precisionSelect,#modeSelect,#countSelect,#columnsSelect,#seedInput,#marginSelect,#numbersCheck,#stepsCheck,#nameLineCheck,#keyCheck,#paperSelect,#orientationSelect');
    Array.prototype.forEach.call(controls, function (c) {
      c.addEventListener('input', render);
      c.addEventListener('change', render);
    });
    el('newSetBtn').addEventListener('click', function () {
      var cur = Number(el('seedInput').value);
      if (!isFinite(cur)) cur = 0;
      el('seedInput').value = String((Math.floor(cur) + 1) % 1000000000);
      render();
    });
    el('printBtn').addEventListener('click', function () { window.print(); });
    render();
  }
  window.ClockPractice = { getState: function () { return lastState; }, render: render };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
