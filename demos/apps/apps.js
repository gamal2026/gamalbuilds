'use strict';

const $ = (selector, scope = document) => scope.querySelector(selector);
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lines = value => value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private window: keep in memory only */ } };
function download(name, content, type) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- ChairForge: parametric furniture parts + DXF export ---------- */
function chairforge(host) {
  const fields = [['seatW', 'Seat width', 450, 300, 700], ['seatD', 'Seat depth', 420, 300, 600], ['seatH', 'Seat height', 450, 300, 750],
    ['backH', 'Back height', 420, 200, 700], ['leg', 'Leg width', 45, 25, 90], ['t', 'Board thickness', 18, 9, 36], ['qty', 'Number of chairs', 1, 1, 8]];
  host.innerHTML = `<div class="cols"><form class="panel stack-gap">${fields.map(([id, label, value, min, max]) =>
    `<label>${label}${id === 'qty' ? '' : ' (mm)'}<input type="number" id="${id}" value="${value}" min="${min}" max="${max}"></label>`).join('')}
    <button class="btn btn-primary" type="button" id="dxf">Download DXF</button></form>
    <div class="stack-gap"><div id="preview"></div><div class="panel scroll"><table><thead><tr><th>Part</th><th>Qty</th><th>Length</th><th>Width</th></tr></thead><tbody id="cuts"></tbody></table></div><p class="count" id="sheet"></p></div></div>`;
  let placed = [], sheets = 1;
  const SHEET_W = 2440, SHEET_H = 1220, GAP = 8;
  function update() {
    const v = {};
    for (const [id, , value, min, max] of fields) v[id] = Math.min(max, Math.max(min, Number($('#' + id, host).value) || value));
    v.qty = Math.round(v.qty);
    const parts = [
      ['Seat', 1, v.seatW, v.seatD], ['Back panel', 1, v.seatW, v.backH],
      ['Front leg', 2, v.seatH - v.t, v.leg], ['Rear leg', 2, v.seatH + v.backH, v.leg],
      ['Side rail', 2, v.seatD - 2 * v.leg, v.leg + 15], ['Front/back rail', 2, v.seatW - 2 * v.leg, v.leg + 15]
    ].map(([name, qty, length, width]) => [name, qty * v.qty, length, width]);
    $('#cuts', host).innerHTML = parts.map(p => `<tr>${p.map(c => `<td>${c}</td>`).join('')}</tr>`).join('');

    // Shelf nesting: tallest parts first, left to right, new row or sheet when full
    const flat = parts.flatMap(([name, qty, w, h]) => Array.from({ length: qty }, () => ({ name, w, h }))).sort((a, b) => b.h - a.h || b.w - a.w);
    let x = 0, y = 0, row = 0, sheet = 0;
    placed = flat.map(part => {
      if (x + part.w > SHEET_W) { x = 0; y += row + GAP; row = 0; }
      if (y + part.h > SHEET_H) { x = 0; y = 0; row = 0; sheet++; }
      const spot = { ...part, x, y, sheet };
      x += part.w + GAP; row = Math.max(row, part.h);
      return spot;
    });
    sheets = sheet + 1;
    const used = placed.reduce((sum, p) => sum + p.w * p.h, 0) / (sheets * SHEET_W * SHEET_H) * 100;
    $('#sheet', host).textContent = `${placed.length} parts on ${sheets} sheet(s) of ${SHEET_W} × ${SHEET_H} mm · ${used.toFixed(0)}% material used. Simple shelf layout; check grain direction and kerf before cutting.`;

    const height = sheets * (SHEET_H + 120);
    $('#preview', host).innerHTML = `<svg class="drawing" viewBox="-40 -40 ${SHEET_W + 80} ${height}" role="img" aria-label="Cutting layout">${
      Array.from({ length: sheets }, (_, i) => `<rect x="0" y="${i * (SHEET_H + 120)}" width="${SHEET_W}" height="${SHEET_H}" fill="#10102a" stroke="#4b46a8" stroke-width="6"/>`).join('')}${
      placed.map(p => { const top = p.y + p.sheet * (SHEET_H + 120); return `<rect x="${p.x}" y="${top}" width="${p.w}" height="${p.h}" fill="#5148e855" stroke="#a5b4fc" stroke-width="4"/>` +
        (p.w > 280 && p.h > 55 ? `<text x="${p.x + 14}" y="${top + 42}" fill="#e8eaff" font-size="34">${p.name} ${p.w}×${p.h}</text>` : ''); }).join('')}</svg>`;
  }
  $('form', host).addEventListener('input', update);
  $('#dxf', host).addEventListener('click', () => {
    const line = (x1, y1, x2, y2, layer) => ['0', 'LINE', '8', layer, '10', x1, '20', y1, '11', x2, '21', y2];
    const rect = (x, y, w, h, layer) => [...line(x, y, x + w, y, layer), ...line(x + w, y, x + w, y + h, layer), ...line(x + w, y + h, x, y + h, layer), ...line(x, y + h, x, y, layer)];
    const out = ['0', 'SECTION', '2', 'ENTITIES'];
    for (let i = 0; i < sheets; i++) out.push(...rect(0, i * (SHEET_H + 120), SHEET_W, SHEET_H, 'SHEET'));
    for (const p of placed) out.push(...rect(p.x, p.y + p.sheet * (SHEET_H + 120), p.w, p.h, 'CUT'));
    out.push('0', 'ENDSEC', '0', 'EOF', '');
    download('chair-cutting-layout.dxf', out.join('\r\n'), 'application/dxf');
  });
  update();
}

/* ---------- Image tools ---------- */
function samplePlan(canvas) {
  canvas.width = 900; canvas.height = 540;
  const g = canvas.getContext('2d');
  g.fillStyle = '#eef0fa'; g.fillRect(0, 0, 900, 540);
  g.strokeStyle = '#23254a'; g.lineWidth = 8; g.strokeRect(60, 50, 780, 440);
  g.lineWidth = 5;
  for (const [x1, y1, x2, y2] of [[320, 50, 320, 280], [320, 360, 320, 490], [580, 50, 580, 200], [580, 280, 580, 490], [60, 270, 240, 270], [580, 270, 840, 270]]) {
    g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
  }
  g.fillStyle = '#5148e8'; g.font = '600 24px system-ui';
  for (const [t, x, y] of [['LIVING', 140, 160], ['KITCHEN', 400, 270], ['BEDROOM 1', 645, 165], ['BEDROOM 2', 645, 385], ['STUDY', 150, 385]]) g.fillText(t, x, y);
}
function fileToCanvas(file, canvas, done) {
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.onload = () => {
    const scale = Math.min(1, 1400 / Math.max(image.width, image.height));
    canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url); done();
  };
  image.onerror = () => { URL.revokeObjectURL(url); alert('This image could not be opened.'); };
  image.src = url;
}

function vision(host) {
  host.innerHTML = `<div class="tools"><label>Filter<select id="mode"><option value="edge">Edge detection</option><option value="threshold">Threshold</option><option value="gray">Grayscale</option><option value="contrast">High contrast</option><option value="original">Original</option></select></label>
    <label>Your image<input type="file" id="file" accept="image/*"></label></div><canvas id="out"></canvas>`;
  const source = document.createElement('canvas'), out = $('#out', host), mode = $('#mode', host);
  function apply() {
    const { width: w, height: h } = source;
    out.width = w; out.height = h;
    const g = out.getContext('2d');
    g.drawImage(source, 0, 0);
    if (mode.value === 'original') return;
    const data = g.getImageData(0, 0, w, h), d = data.data, gray = new Float32Array(w * h);
    for (let i = 0; i < gray.length; i++) gray[i] = .2126 * d[i * 4] + .7152 * d[i * 4 + 1] + .0722 * d[i * 4 + 2];
    for (let i = 0; i < gray.length; i++) {
      let v = gray[i];
      if (mode.value === 'threshold') v = v > 128 ? 255 : 0;
      if (mode.value === 'contrast') v = (v - 128) * 1.9 + 128;
      if (mode.value === 'edge') v = Math.hypot((gray[i + 1] || 0) - (gray[i - 1] || 0), (gray[i + w] || 0) - (gray[i - w] || 0)) * 1.4;
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    }
    g.putImageData(data, 0, 0);
  }
  mode.onchange = apply;
  $('#file', host).onchange = e => e.target.files[0] && fileToCanvas(e.target.files[0], source, apply);
  samplePlan(source); apply();
}

function markup(host) {
  host.innerHTML = `<div class="tools"><label>Tool<select id="tool"><option value="box">Highlight box</option><option value="hide">Hide area</option></select></label>
    <label>Your screenshot<input type="file" id="file" accept="image/*"></label><button class="btn btn-ghost" type="button" id="undo">Undo</button><button class="btn btn-primary" type="button" id="get">Download PNG</button></div>
    <p class="count">Drag on the picture to draw.</p><canvas id="out" style="touch-action:none;cursor:crosshair"></canvas>`;
  const source = document.createElement('canvas'), out = $('#out', host), g = out.getContext('2d');
  let shapes = [{ tool: 'box', x: 645, y: 125, w: 170, h: 70 }, { tool: 'hide', x: 130, y: 350, w: 120, h: 60 }], start = null;
  function paint(extra) {
    out.width = source.width; out.height = source.height; g.drawImage(source, 0, 0);
    for (const s of extra ? [...shapes, extra] : shapes) {
      if (s.tool === 'hide') { g.fillStyle = '#14152b'; g.fillRect(s.x, s.y, s.w, s.h); }
      else { g.strokeStyle = '#f43f5e'; g.lineWidth = Math.max(3, out.width / 220); g.strokeRect(s.x, s.y, s.w, s.h); }
    }
  }
  const point = e => { const r = out.getBoundingClientRect(); return [(e.clientX - r.left) * out.width / r.width, (e.clientY - r.top) * out.height / r.height]; };
  const shape = e => { const [x, y] = point(e); return { tool: $('#tool', host).value, x: Math.min(x, start[0]), y: Math.min(y, start[1]), w: Math.abs(x - start[0]), h: Math.abs(y - start[1]) }; };
  out.onpointerdown = e => { start = point(e); out.setPointerCapture(e.pointerId); };
  out.onpointermove = e => start && paint(shape(e));
  out.onpointerup = e => { if (!start) return; const s = shape(e); if (s.w > 3 && s.h > 3) shapes.push(s); start = null; paint(); };
  $('#undo', host).onclick = () => { shapes.pop(); paint(); };
  $('#get', host).onclick = () => out.toBlob(blob => download('markup.png', blob));
  $('#file', host).onchange = e => e.target.files[0] && fileToCanvas(e.target.files[0], source, () => { shapes = []; paint(); });
  samplePlan(source); paint();
}

/* ---------- Text tools ---------- */
function brief(host) {
  const sample = 'Building information modelling gives project teams a shared model of a building. The model stores geometry and also data about every element. Teams use that data to coordinate disciplines, count quantities and produce drawings. Much of the daily work is still repetitive, such as renaming views, placing tags and exporting sheets. Custom plugins can automate these repetitive tasks inside Revit. Automation saves hours on each project and reduces mistakes. AI assistants can now call those tools through an agreed protocol. A good workflow still lets an engineer review the result before it is issued.';
  host.innerHTML = `<div class="cols"><form class="panel stack-gap"><label>Text<textarea id="text" rows="14">${sample}</textarea></label><label>Sentences to keep<input type="number" id="n" value="3" min="1" max="10"></label></form>
    <div class="panel stack-gap" aria-live="polite"><h3>Key points</h3><ul class="items" id="out"></ul><h3>Keywords</h3><ul class="chips" id="keys"></ul><p class="count">Extractive summary: picks the sentences with the most frequent terms. Best with English text.</p></div></div>`;
  const stop = new Set('the a an and or of to in on for with is are was were be that this it as by at from can they their such also not but more than about into has have will its'.split(' '));
  function update() {
    const sentences = $('#text', host).value.match(/[^.!?]+[.!?]*/g)?.map(s => s.trim()).filter(Boolean) || [];
    const words = s => (s.toLowerCase().match(/\p{L}{3,}/gu) || []).filter(w => !stop.has(w));
    const freq = {};
    sentences.flatMap(words).forEach(w => freq[w] = (freq[w] || 0) + 1);
    const top = sentences.map((s, i) => ({ s, i, score: words(s).reduce((t, w) => t + freq[w], 0) / Math.sqrt(words(s).length || 1) }))
      .sort((a, b) => b.score - a.score).slice(0, Number($('#n', host).value) || 3).sort((a, b) => a.i - b.i);
    $('#out', host).innerHTML = top.map(t => `<li>${esc(t.s)}</li>`).join('');
    $('#keys', host).innerHTML = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => `<li>${esc(w)}</li>`).join('');
  }
  $('form', host).addEventListener('input', update);
  update();
}

function triage(host) {
  host.innerHTML = `<div class="cols"><form class="panel stack-gap"><label>One observation per line<textarea id="text" rows="10">Urgent: duct clashes with beam above corridor.
Confirm clearance at the electrical panel.
Review the door schedule for Level 02.
Drain pipe slope is blocked near the shaft.
Column location differs from structural drawing.</textarea></label></form><div class="panel"><ul class="items" id="out" aria-live="polite"></ul></div></div>`;
  const rules = [[/duct|hvac|vent|damper/i, 'Mechanical'], [/panel|electrical|cable|circuit|light/i, 'Electrical'], [/pipe|drain|plumb|water/i, 'Plumbing'], [/beam|column|slab|steel|structur/i, 'Structural'], [/door|wall|finish|window/i, 'Architecture']];
  const update = () => {
    $('#out', host).innerHTML = lines($('#text', host).value).map(note => {
      const discipline = rules.find(([r]) => r.test(note))?.[1] ?? 'General';
      const urgent = /urgent|unsafe|blocked|clash|critical/i.test(note);
      return `<li><strong class="${urgent ? 'warn' : 'pass'}">${discipline} · ${urgent ? 'Priority' : 'Standard'}</strong><br>${esc(note)}</li>`;
    }).join('');
  };
  $('form', host).addEventListener('input', update);
  update();
}

function seo(host) {
  host.innerHTML = `<div class="cols"><form class="panel stack-gap"><label>Paste page HTML (View source → copy)<textarea id="text" rows="14">&lt;html lang="en"&gt;
&lt;head&gt;
  &lt;title&gt;Custom Revit plugins for engineering teams&lt;/title&gt;
  &lt;meta name="viewport" content="width=device-width"&gt;
&lt;/head&gt;
&lt;body&gt;
  &lt;h1&gt;Revit automation&lt;/h1&gt;
  &lt;img src="plan.png"&gt;
&lt;/body&gt;
&lt;/html&gt;</textarea></label></form><div class="panel"><ul class="items" id="out" aria-live="polite"></ul></div></div>`;
  const update = () => {
    const doc = new DOMParser().parseFromString($('#text', host).value, 'text/html');
    const title = doc.title.trim(), desc = doc.querySelector('meta[name=description]')?.content.trim() || '';
    const images = [...doc.images], missing = images.filter(i => !i.hasAttribute('alt')).length;
    const checks = [
      [title.length >= 20 && title.length <= 65, 'Page title', title ? `${title.length} characters` : 'Missing'],
      [desc.length >= 70 && desc.length <= 160, 'Meta description', desc ? `${desc.length} characters` : 'Missing'],
      [doc.querySelectorAll('h1').length === 1, 'One main heading', `${doc.querySelectorAll('h1').length} h1 found`],
      [missing === 0, 'Image alt text', `${missing} of ${images.length} images without alt`],
      [!!doc.querySelector('meta[name=viewport]'), 'Mobile viewport', doc.querySelector('meta[name=viewport]') ? 'Present' : 'Missing'],
      [!!doc.documentElement.lang, 'Page language', doc.documentElement.lang || 'Missing'],
      [!!doc.querySelector('meta[property="og:title"]'), 'Social preview tags', doc.querySelector('meta[property="og:title"]') ? 'Present' : 'Missing']
    ];
    $('#out', host).innerHTML = checks.map(([ok, name, detail]) => `<li><strong class="${ok ? 'pass' : 'warn'}">${ok ? '✓' : '!'} ${name}</strong><br>${esc(detail)}</li>`).join('');
  };
  $('form', host).addEventListener('input', update);
  update();
}

/* ---------- Documents ---------- */
function sitereport(host) {
  const today = new Date().toISOString().slice(0, 10);
  const fields = [['work', 'Work completed', 'Poured foundation slab, zone A\nInstalled rebar for columns C1–C6'], ['issues', 'Issues', 'Late delivery of formwork'], ['next', 'Next steps', 'Cure slab\nStart column formwork']];
  host.innerHTML = `<div class="cols"><form class="panel stack-gap no-print"><label>Project<input id="project" value="Residential Block A"></label><label>Date<input type="date" id="date" value="${today}"></label><label>Workers on site<input type="number" id="crew" value="18" min="0"></label>
    ${fields.map(([id, l, v]) => `<label>${l}<textarea id="${id}" rows="3">${v}</textarea></label>`).join('')}<button class="btn btn-primary" type="button" onclick="print()">Print / save PDF</button></form><article class="paper" id="out"></article></div>`;
  const update = () => {
    const get = id => $('#' + id, host).value;
    $('#out', host).innerHTML = `<h2>Daily site report</h2><p class="muted">${esc(get('project'))} · ${esc(get('date'))} · ${esc(get('crew'))} workers on site</p>` +
      fields.map(([id, l]) => `<h3>${l}</h3><ul>${lines(get(id)).map(x => `<li>${esc(x)}</li>`).join('') || '<li>None recorded</li>'}</ul>`).join('');
  };
  $('form', host).addEventListener('input', update);
  update();
}

function invoice(host) {
  host.innerHTML = `<div class="cols"><form class="panel stack-gap no-print"><label>Client<input id="client" value="Sample Client Ltd"></label><label>Invoice number<input id="number" value="INV-001"></label><label>Tax %<input type="number" id="tax" value="0" min="0" step="0.5"></label>
    <label>Items, one per line: description | quantity | price<textarea id="items" rows="6">Revit plugin design | 1 | 400
Development | 20 | 30
Testing and handover | 1 | 150</textarea></label><button class="btn btn-primary" type="button" onclick="print()">Print / save PDF</button></form><article class="paper scroll" id="out"></article></div>`;
  const money = n => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const update = () => {
    const rows = lines($('#items', host).value).map(line => { const [d, q, p] = line.split('|'); return { d: d.trim(), q: Number(q) || 0, p: Number(p) || 0 }; });
    const sub = rows.reduce((t, r) => t + r.q * r.p, 0), tax = sub * (Number($('#tax', host).value) || 0) / 100;
    $('#out', host).innerHTML = `<h2>Invoice ${esc($('#number', host).value)}</h2><p class="muted">Billed to ${esc($('#client', host).value)} · ${new Date().toLocaleDateString('en-GB')}</p>
      <table><thead><tr><th>Description</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead><tbody>${rows.map(r => `<tr><td>${esc(r.d)}</td><td>${r.q}</td><td>${money(r.p)}</td><td>${money(r.q * r.p)}</td></tr>`).join('')}</tbody></table>
      <p class="muted" style="text-align:right;margin-top:1rem">Subtotal ${money(sub)} · Tax ${money(tax)}</p><p class="total">Total ${money(sub + tax)}</p>`;
  };
  $('form', host).addEventListener('input', update);
  update();
}

/* ---------- Dashboards ---------- */
function pricetrail(host) {
  const products = { '27" monitor': [329, 319, 335, 310, 299, 305, 289, 279, 284, 269, 258, 262], 'Graphics tablet': [199, 205, 199, 189, 195, 179, 182, 175, 169, 172, 165, 159], 'Laptop dock': [149, 149, 139, 142, 135, 138, 129, 134, 131, 127, 129, 124] };
  host.innerHTML = `<div class="tools"><label>Product<select id="product">${Object.keys(products).map(p => `<option>${esc(p)}</option>`).join('')}</select></label><label>Target price ($)<input type="number" id="target" value="260"></label></div><div id="chart"></div><p class="count" id="alert" role="status"></p><p class="count">Sample data for the last 12 weeks.</p>`;
  const update = () => {
    const values = products[$('#product', host).value], target = Number($('#target', host).value) || 0;
    const max = Math.max(...values, target) + 15, min = Math.max(0, Math.min(...values, target || Infinity) - 15);
    const x = i => 70 + i * 78, y = v => 330 - (v - min) / (max - min) * 290;
    $('#chart', host).innerHTML = `<svg class="drawing" viewBox="0 0 980 370" role="img" aria-label="Price history">${[0, 1, 2, 3, 4].map(i => { const v = min + (max - min) * i / 4; return `<line x1="70" x2="928" y1="${y(v)}" y2="${y(v)}" stroke="#1e1e3a"/><text x="16" y="${y(v) + 5}" fill="#9a9cb8" font-size="14">$${Math.round(v)}</text>`; }).join('')}
      <line x1="70" x2="928" y1="${y(target)}" y2="${y(target)}" stroke="#34d399" stroke-dasharray="8 6" stroke-width="2"/><polyline fill="none" stroke="#818cf8" stroke-width="4" points="${values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}"/>
      ${values.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="6" fill="#c4b5fd"><title>Week ${i + 1}: $${v}</title></circle><text x="${x(i) - 14}" y="358" fill="#9a9cb8" font-size="13">W${i + 1}</text>`).join('')}</svg>`;
    const now = values.at(-1);
    $('#alert', host).innerHTML = now <= target ? `<span class="pass">Target reached: current price $${now}.</span>` : `Current price $${now}, $${now - target} above your target.`;
  };
  host.addEventListener('input', update);
  update();
}

function reviewboard(host) {
  const issues = [['M-021', 'Mechanical', 'Duct crosses main corridor beam', 'Open'], ['E-014', 'Electrical', 'Confirm access at distribution panel', 'In review'], ['A-032', 'Architecture', 'Update Level 02 door schedule', 'Resolved'], ['M-036', 'Mechanical', 'Verify diffuser clearance', 'In review'], ['P-009', 'Plumbing', 'Check roof drain offset', 'Open'], ['S-011', 'Structural', 'Beam penetration needs approval', 'Open']];
  host.innerHTML = `<div class="tools"><label>Status<select id="status"><option value="">All statuses</option><option>Open</option><option>In review</option><option>Resolved</option></select></label><label>Find<input type="search" id="find"></label><button class="btn btn-primary" type="button" id="csv">Export CSV</button></div><div class="panel scroll"><table><thead><tr><th>ID</th><th>Discipline</th><th>Issue</th><th>Status</th></tr></thead><tbody id="rows"></tbody></table></div>`;
  let shown = issues;
  const update = () => {
    const status = $('#status', host).value, find = $('#find', host).value.toLowerCase();
    shown = issues.filter(i => (!status || i[3] === status) && i.join(' ').toLowerCase().includes(find));
    $('#rows', host).innerHTML = shown.map(i => `<tr>${i.map(c => `<td>${c}</td>`).join('')}</tr>`).join('');
  };
  host.addEventListener('input', update);
  $('#csv', host).onclick = () => download('issues.csv', [['ID', 'Discipline', 'Issue', 'Status'], ...shown].map(r => r.map(c => `"${c}"`).join(',')).join('\r\n'), 'text/csv');
  update();
}

/* ---------- Productivity ---------- */
function notes(host) {
  host.innerHTML = `<div class="cols"><form class="panel stack-gap"><label>Note<textarea id="text" rows="4" required></textarea></label><label>Tag<input id="tag" placeholder="work"></label><button class="btn btn-primary">Save note</button></form><div class="stack-gap"><label>Search<input type="search" id="find"></label><ul class="items" id="out"></ul></div></div>`;
  let list = load('gb-notes', [{ text: 'Send the client the updated sheet list', tag: 'client' }, { text: 'Check flex duct sizes on Level 3', tag: 'mep' }, { text: 'Prepare demo for Friday', tag: 'work' }]);
  const update = () => {
    const find = $('#find', host).value.toLowerCase();
    $('#out', host).innerHTML = list.map((n, i) => ({ ...n, i })).filter(n => (n.text + n.tag).toLowerCase().includes(find))
      .map(n => `<li>${esc(n.text)}<br><span class="kicker">${esc(n.tag)}</span> <button class="btn btn-ghost btn-sm" data-delete="${n.i}">Delete</button></li>`).join('') || '<li>No notes found.</li>';
  };
  $('form', host).onsubmit = e => { e.preventDefault(); const text = $('#text', host).value.trim(); if (!text) return; list.unshift({ text, tag: $('#tag', host).value.trim() || 'note' }); save('gb-notes', list); e.target.reset(); update(); };
  $('#out', host).onclick = e => { const i = e.target.dataset.delete; if (i === undefined) return; list.splice(Number(i), 1); save('gb-notes', list); update(); };
  $('#find', host).oninput = update;
  update();
}

function focus(host) {
  host.innerHTML = `<div class="panel stack-gap" style="max-width:560px;margin:auto;text-align:center"><p class="kicker" id="phase">Focus session</p><p class="big" id="time">25:00</p>
    <div class="actions" style="justify-content:center"><button class="btn btn-primary" id="toggle">Start</button><button class="btn btn-ghost" id="reset">Reset</button></div><p class="count" id="done"></p></div>`;
  const key = 'gb-focus-' + new Date().toDateString();
  let count = load(key, 0), rest = false, left = 1500, end = 0, timer = 0;
  const paint = () => {
    $('#time', host).textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
    $('#phase', host).textContent = rest ? 'Break' : 'Focus session';
    $('#toggle', host).textContent = timer ? 'Pause' : 'Start';
    $('#done', host).textContent = `Focus sessions completed today: ${count}`;
  };
  const stop = () => { clearInterval(timer); timer = 0; };
  const tick = () => {
    left = Math.max(0, Math.round((end - Date.now()) / 1000));
    if (!left) { stop(); if (!rest) save(key, ++count); rest = !rest; left = rest ? 300 : 1500; }
    paint();
  };
  $('#toggle', host).onclick = () => { if (timer) stop(); else { end = Date.now() + left * 1000; timer = setInterval(tick, 250); } paint(); };
  $('#reset', host).onclick = () => { stop(); rest = false; left = 1500; paint(); };
  paint();
}

const APPS = {
  chairforge: ['ChairForge', 'Edit the dimensions. Parts and the cutting layout redraw, and the DXF opens in CAD.', chairforge],
  vision: ['Vision Lab', 'Image processing on a sample floor plan or your own picture. Nothing is uploaded.', vision],
  brief: ['Brief', 'Get the key sentences and keywords from a long text.', brief],
  sitereport: ['SiteReport', 'Type short notes and print a clean daily report.', sitereport],
  triage: ['Coordination Triage', 'Notes are sorted by discipline and priority using keyword rules.', triage],
  invoice: ['InvoiceDesk', 'Edit the items and save the invoice as a PDF.', invoice],
  pricetrail: ['PriceTrail', 'Follow a price over time and set a target.', pricetrail],
  seo: ['MetaCheck', 'Check the on-page basics of any HTML.', seo],
  markup: ['MarkupShot', 'Highlight or hide areas of a screenshot.', markup],
  notes: ['NoteDock', 'Notes stay in this browser.', notes],
  focus: ['FocusBlock', '25 minutes of focus, 5 minutes of break.', focus],
  reviewboard: ['Model Review Board', 'Filter sample coordination issues and export them.', reviewboard]
};
const id = new URLSearchParams(location.search).get('app');
const [title, lead, start] = APPS[Object.hasOwn(APPS, id) ? id : 'chairforge'];
document.title = title + ' — live demo';
$('#app-title').textContent = title;
$('#app-lead').textContent = lead;
start($('#app'));
