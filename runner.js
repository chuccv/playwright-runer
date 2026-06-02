/**
 * Playwright Test Runner — minimal web control panel.
 *
 * Triet ly UX:
 *   - Chon PAGE de run (vd "cart"). Moi page GOM tat ca loai test cua page do:
 *     UI (cart.spec.ts) + UX (cart-ux.spec.ts) + ui-ux + responsive + a11y.
 *   - Moi page chay tren CA 3 device (desktop + tablet + mobile) cung luc.
 *   - Lighthouse (perf) tach rieng 1 nhom "lighthouse" (project=lighthouse, workers=1).
 *   - Config so workers cho functional tests.
 *
 * REPORT TICH LUY (blob + merge): moi page chay voi reporter=blob, giu trong
 *   page-blobs/<page>__*.zip. Chay page A roi page B -> ca 2 blob deu con ->
 *   merge-reports gop thanh 1 HTML report (:9324). Test page A KHONG mat page B.
 *
 * Khong dependency, node thuan. HTML thuong (khong service worker) nen mo
 * qua http://192.168.1.151:<PORT>/ trong LAN, khong can SSH/cert.
 */
const http = require('http');
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const DIR = '/var/www/html/magento/test-case/playwright';
const PORT = 8090;
const DEVICE_PROJECTS = ['desktop-chrome', 'tablet-chrome', 'mobile-chrome'];
const WORKER_OPTS = [1, 2, 4, 8, 16];
const REPORT_URL = 'http://192.168.1.151:9324/';

let running = false;
let currentChild = null;
let cancelled = false;

function listSpecs() {
  return fs.readdirSync(path.join(DIR, 'tests'))
    .filter((f) => f.endsWith('.spec.ts'));
}

// Site dang test = BASE_URL trong .env (neu co), nguoc lai la default cua config.
function getBaseUrl() {
  try {
    const env = fs.readFileSync(path.join(DIR, '.env'), 'utf8');
    const m = env.match(/^\s*BASE_URL\s*=\s*(.+?)\s*$/m);
    if (m) return m[1].trim();
  } catch (e) { /* khong co .env */ }
  return 'https://ingoodnic.ddev.site'; // default trong playwright.config.ts
}

function pageOf(spec) {
  let n = spec.replace(/\.spec\.ts$/, '');
  if (n.startsWith('lighthouse-')) return 'lighthouse';
  if (/^visual/.test(n)) return 'visual';
  if (n === 'a11y-pages') return 'a11y';
  n = n.replace(/^(a11y|ui-ux|responsive|lighthouse)-/, '');
  n = n.replace(/-ux$/, '');
  if (n === 'catalog') n = 'category';
  if (n === 'account-addresses') n = 'account';
  return n;
}

function buildGroups() {
  const groups = {};
  for (const s of listSpecs()) {
    const k = pageOf(s);
    (groups[k] = groups[k] || []).push(s);
  }
  for (const k of Object.keys(groups)) groups[k].sort();
  return groups;
}

const isLh = (s) => s.startsWith('lighthouse-');
const tp = (specs) => specs.map((s) => 'tests/' + s);
const REPORTERS = '--reporter=list,blob';

const fnArgs = (specs, workers) => ['playwright', 'test',
  ...DEVICE_PROJECTS.map((p) => '--project=' + p),
  '--workers=' + workers, ...tp(specs), REPORTERS];
const lhArgs = (specs) => ['playwright', 'test',
  '--project=lighthouse', '--workers=1', ...tp(specs), REPORTERS];

function buildCmd(pageKey, workers) {
  const groups = buildGroups();
  const specs = groups[pageKey];
  if (!specs) return null;
  const lh = specs.filter(isLh);
  const fn = specs.filter((s) => !isLh(s));
  if (fn.length) return fnArgs(fn, workers);
  if (lh.length) return lhArgs(lh);
  return null;
}

// Nhan ngan gon cho tung spec trong 1 page-group (de hien chip).
function chipLabel(spec, pageKey) {
  const n = spec.replace(/\.spec\.ts$/, '');
  if (pageKey === 'lighthouse') return n.replace(/^lighthouse-/, '');
  if (n === 'account-addresses') return 'addresses';
  if (n === 'a11y-pages') return 'all-pages';
  if (n === 'visual-mock-diff') return 'mock-diff';
  if (n.startsWith('ui-ux-')) return 'ui-ux';
  if (n.startsWith('responsive-')) return 'responsive';
  if (n.startsWith('a11y-')) return 'a11y';
  if (n.endsWith('-ux')) return 'UX';
  return 'UI';
}
function chipClass(lbl) {
  return ({
    UI: 'c-ui', UX: 'c-ux', responsive: 'c-resp', 'ui-ux': 'c-uiux',
    a11y: 'c-a11y', 'all-pages': 'c-a11y', addresses: 'c-misc', 'mock-diff': 'c-misc',
  })[lbl] || 'c-lh';
}

function page() {
  const groups = buildGroups();
  const keys = Object.keys(groups).sort();
  // Cac nhom KHONG phai "page" don le — la loai test cross-page.
  const SPECIAL = ['a11y', 'lighthouse', 'visual'];
  const rowHtml = (k) => {
    const specs = groups[k];
    const lh = specs.every(isLh);
    const badge = lh
      ? '<span class="badge b-lh">⚡ Lighthouse · workers=1</span>'
      : SPECIAL.includes(k)
        ? '<span class="badge b-cross">cross-page</span>'
        : '<span class="badge b-dev">3 devices</span>';
    const chips = specs
      .map((s) => { const l = chipLabel(s, k); return `<span class="chip ${chipClass(l)}">${l}</span>`; })
      .join('');
    return `<tr>
      <td>
        <div class="ptitle"><span class="pname">${k}</span> ${badge} <span class="pcount">${specs.length} spec</span></div>
        <div class="chips">${chips}</div>
      </td>
      <td class="run-cell"><button class="run" onclick="run('${k}')">▶ Run</button></td>
    </tr>`;
  };
  const pageRows = keys.filter((k) => !SPECIAL.includes(k)).map(rowHtml).join('\n');
  const specialRows = keys.filter((k) => SPECIAL.includes(k)).map(rowHtml).join('\n');

  const wopts = WORKER_OPTS
    .map((w) => `<option value="${w}"${w === 4 ? ' selected' : ''}>${w}</option>`)
    .join('');
  const baseUrl = getBaseUrl();

  return `<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Playwright Runner</title>
<style>
  :root { --bg:#0b1220; --panel:#151e2e; --panel2:#1b2638; --line:#26334a; --txt:#e2e8f0; --mut:#7d8aa0; }
  * { box-sizing: border-box; }
  body { font-family: system-ui, -apple-system, sans-serif; margin: 0; background: var(--bg); color: var(--txt); }
  header { position: sticky; top: 0; z-index: 5; padding: 12px 20px; background: var(--panel);
    border-bottom: 1px solid var(--line); display: flex; gap: 14px; align-items: center; flex-wrap: wrap; }
  h1 { font-size: 15px; margin: 0; font-weight: 700; letter-spacing: .2px; }
  .spacer { flex: 1; }
  label.ctl { font-size: 13px; color: var(--mut); display: flex; align-items: center; gap: 6px; }
  select { background: var(--bg); color: var(--txt); border: 1px solid var(--line); border-radius: 7px; padding: 5px 8px; }
  button { border: 0; border-radius: 8px; padding: 7px 16px; cursor: pointer; font-size: 13px; font-weight: 600; color: #fff; }
  button:disabled { opacity: .45; cursor: not-allowed; }
  .run { background: #2563eb; }
  .run:hover { background: #1d4ed8; }
  .runall { background: #16a34a; }
  .runall:hover { background: #15803d; }
  .stop { background: #dc2626; }
  .stop:hover { background: #b91c1c; }
  .clear { background: #475569; }
  .clear:hover { background: #334155; }
  a.report { color: #38bdf8; font-size: 13px; font-weight: 600; text-decoration: none; }
  a.report:hover { text-decoration: underline; }
  .status { font-size: 13px; color: var(--mut); }
  a.site { font-size: 12px; font-weight: 600; color: #fcd34d; text-decoration: none;
    background: rgba(146,64,14,.25); border: 1px solid #92400e88; padding: 4px 10px; border-radius: 7px; }
  a.site:hover { background: rgba(146,64,14,.4); }

  .wrap { display: flex; gap: 16px; padding: 16px; align-items: flex-start; }
  .list { flex: 0 0 520px; max-width: 520px; }
  table { border-collapse: separate; border-spacing: 0; width: 100%; background: var(--panel); border: 1px solid var(--line); border-radius: 12px; overflow: hidden; }
  td { padding: 12px 14px; border-bottom: 1px solid var(--line); vertical-align: middle; }
  tr:last-child td { border-bottom: none; }
  tr:hover td { background: var(--panel2); }
  .run-cell { width: 1%; white-space: nowrap; text-align: right; }
  .ptitle { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .pname { font-size: 15px; font-weight: 700; text-transform: capitalize; }
  .pcount { font-size: 11px; color: var(--mut); }
  .badge { font-size: 10px; padding: 2px 7px; border-radius: 6px; font-weight: 600; }
  .b-dev { background: #1e293b; color: #94a3b8; border: 1px solid var(--line); }
  .b-lh { background: #4c1d95; color: #ddd6fe; }
  .b-cross { background: #134e4a; color: #99f6e4; }
  .section-title { font-size: 12px; font-weight: 700; color: var(--mut); text-transform: uppercase; letter-spacing: .5px; margin: 4px 4px 8px; }
  .section-title:not(:first-child) { margin-top: 20px; }
  .chips { margin-top: 7px; display: flex; flex-wrap: wrap; gap: 5px; }
  .chip { font-size: 11px; padding: 2px 9px; border-radius: 999px; border: 1px solid transparent; line-height: 1.5; }
  .c-ui   { background: rgba(30,64,175,.22);  color: #93c5fd; border-color: #1e40af55; }
  .c-ux   { background: rgba(22,101,52,.22);  color: #86efac; border-color: #16653455; }
  .c-resp { background: rgba(146,64,14,.22);  color: #fcd34d; border-color: #92400e55; }
  .c-uiux { background: rgba(107,33,168,.22); color: #d8b4fe; border-color: #6b21a855; }
  .c-a11y { background: rgba(157,23,77,.22);  color: #f9a8d4; border-color: #9d174d55; }
  .c-misc { background: rgba(51,65,85,.35);   color: #cbd5e1; border-color: #47556955; }
  .c-lh   { background: rgba(76,29,149,.22);  color: #c4b5fd; border-color: #6d28d955; }

  .logwrap { flex: 1; min-width: 0; position: sticky; top: 64px; }
  pre { background: #060b16; padding: 14px; border-radius: 12px; border: 1px solid var(--line);
    height: calc(100vh - 96px); overflow: auto; font-size: 12px; line-height: 1.45; margin: 0;
    white-space: pre-wrap; font-family: ui-monospace, Menlo, monospace; }
</style>
</head>
<body>
<header>
  <h1>🎭 Playwright Runner</h1>
  <a class="site" href="${baseUrl}" target="_blank" title="Site dang test (BASE_URL trong .env)">🌐 ${baseUrl}</a>
  <label class="ctl">Workers <select id="workers">${wopts}</select></label>
  <button class="runall" onclick="run('__ALL__')">▶▶ Run ALL</button>
  <button class="stop" onclick="stop()">■ Stop</button>
  <button class="clear" onclick="clearLog()">🧹 Clear</button>
  <div class="spacer"></div>
  <span class="status" id="status">● San sang</span>
  <a class="report" href="${REPORT_URL}" target="_blank">Mo Report ↗</a>
</header>
<div class="wrap">
  <div class="list">
    <div class="section-title">📄 Pages</div>
    <table><tbody>${pageRows}</tbody></table>
    <div class="section-title">🧪 Cross-page / loai test khac</div>
    <table><tbody>${specialRows}</tbody></table>
  </div>
  <div class="logwrap"><pre id="log">// Chon 1 PAGE bam Run — gom UI + UX, chay tren desktop + tablet + mobile.
// Report TICH LUY: chay page A roi page B, report giu ca 2 (khong mat nhau).</pre></div>
</div>
<script>
  const logEl = document.getElementById('log');
  const statusEl = document.getElementById('status');
  let es = null;

  // Rolling buffer: chi giu MAX_LOG dong cuoi -> DOM khong phinh, browser khong lag.
  const MAX_LOG = 500;
  let logLines = [];
  let dirty = false;
  // Render co throttle bang requestAnimationFrame (toi da 1 lan/frame).
  function flushLog() {
    if (!dirty) return;
    dirty = false;
    const atBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 40;
    logEl.textContent = logLines.join('\\n');
    if (atBottom) logEl.scrollTop = logEl.scrollHeight;
  }
  function pushLog(line) {
    logLines.push(line);
    if (logLines.length > MAX_LOG) logLines.splice(0, logLines.length - MAX_LOG);
    if (!dirty) { dirty = true; requestAnimationFrame(flushLog); }
  }
  function clearLog() { logLines = []; dirty = true; flushLog(); }

  function setRunning(on) {
    document.querySelectorAll('button.run, button.runall').forEach((b) => { b.disabled = on; });
    statusEl.textContent = on ? '⏳ Dang chay...' : '● San sang';
  }
  function run(pageKey) {
    if (es) es.close();
    clearLog();
    setRunning(true);
    const workers = document.getElementById('workers').value;
    const q = new URLSearchParams({ page: pageKey, workers });
    es = new EventSource('/run?' + q.toString());
    es.onmessage = (e) => pushLog(e.data);
    es.addEventListener('done', () => { es.close(); setRunning(false); statusEl.textContent = '✅ Xong — report da cap nhat'; });
    es.onerror = () => { es.close(); setRunning(false); statusEl.textContent = '⚠️ Mat ket noi'; };
  }
  function stop() { fetch('/stop').then(() => { statusEl.textContent = '🛑 Da gui lenh dung'; }); }

  // Khi load trang: kiem tra server co dang chay khong, tranh UI bi ket "dang chay" sau F5.
  fetch('/status').then(r => r.json()).then(s => { if (!s.running) setRunning(false); });
</script>
</body>
</html>`;
}

const BLOB_STORE = 'page-blobs';
const MERGE_TMP = '_merge';

function stageBlobs(pg, cb) {
  const script = 'cd ' + DIR
    + ' && mkdir -p ' + BLOB_STORE
    + ' && rm -f "' + BLOB_STORE + '/' + pg + '__"*.zip'
    + ' && for f in blob-report/*.zip; do [ -e "$f" ] && cp "$f" "' + BLOB_STORE + '/' + pg + '__$(basename "$f")"; done; true';
  execFile('bash', ['-c', script], () => cb());
}

function mergeAndServe(send, finish) {
  send('>>> Merge tat ca blob -> report tong...');
  const prep = 'cd ' + DIR
    + ' && rm -rf ' + MERGE_TMP + ' && mkdir -p ' + MERGE_TMP
    + ' && cp ' + BLOB_STORE + '/*.zip ' + MERGE_TMP + '/ 2>/dev/null; true';
  execFile('bash', ['-c', prep], () => {
    execFile('npx', ['playwright', 'merge-reports', '--reporter=html', './' + MERGE_TMP],
      { cwd: DIR, env: { ...process.env, PLAYWRIGHT_HTML_OPEN: 'never' } },
      (err, _so, se) => {
        if (err) send('!! merge loi: ' + ((se || err.message) + '').split('\n')[0]);
        execFile('bash', [path.join(DIR, 'serve-report.sh')], () => {
          send('>>> Report da cap nhat (tich luy moi page): ' + REPORT_URL);
          finish();
        });
      });
  });
}

function runJobs(jobs, i, send, done) {
  if (cancelled || i >= jobs.length) return done();
  const { page: pg, cmd } = jobs[i];
  if (jobs.length > 1) send('===== PAGE: ' + pg + ' (' + (i + 1) + '/' + jobs.length + ') =====');
  send('$ npx ' + cmd.join(' '));

  const child = spawn('npx', cmd, { cwd: DIR });
  currentChild = child;
  let buf = '';
  const onData = (chunk) => {
    buf += chunk.toString();
    const lines = buf.split('\n');
    buf = lines.pop();
    lines.forEach(send);
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('close', (code) => {
    if (buf) { send(buf); buf = ''; }
    send('--- ' + pg + ' xong (exit ' + code + ') ---');
    currentChild = null;
    stageBlobs(pg, () => runJobs(jobs, i + 1, send, done));
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');

  if (url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(page());
    return;
  }
  if (url.pathname === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ running, cancelled }));
    return;
  }
  if (url.pathname === '/stop') {
    cancelled = true;
    if (currentChild && !currentChild.killed) currentChild.kill();
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('stopping');
    return;
  }
  if (url.pathname === '/run') {
    if (running) { res.writeHead(409); res.end('Da co test dang chay'); return; }
    const pageKey = url.searchParams.get('page') || '';
    let workers = parseInt(url.searchParams.get('workers') || '4', 10);
    if (!(workers >= 1 && workers <= 32)) workers = 4;

    const keys = pageKey === '__ALL__' ? Object.keys(buildGroups()).sort() : [pageKey];
    const jobs = keys.map((k) => ({ page: k, cmd: buildCmd(k, workers) }));
    if (jobs.some((j) => !j.cmd)) { res.writeHead(400); res.end('page khong hop le'); return; }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive',
    });
    // Strip ANSI color codes truoc khi gui xuong browser (pre khong parse duoc).
  const stripAnsi = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '');
  const send = (line) => res.write('data: ' + stripAnsi(line).replace(/\r/g, '') + '\n\n');

    running = true;
    cancelled = false;
    runJobs(jobs, 0, send, () => {
      mergeAndServe(send, () => {
        res.write('event: done\ndata: ok\n\n');
        res.end();
        running = false;
        currentChild = null;
      });
    });
    req.on('close', () => {
      // Browser dong (F5 / dong tab) -> huy test, reset trang thai ngay.
      // Khong cho stageBlobs/mergeAndServe xong de tranh bi ket "dang chay".
      cancelled = true;
      if (currentChild && !currentChild.killed) currentChild.kill();
      running = false;
      currentChild = null;
    });
    return;
  }
  res.writeHead(404);
  res.end('not found');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('Runner listening on http://0.0.0.0:' + PORT);
});
