import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const ROOT = process.cwd();
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  html, body { margin: 0; padding: 0; width: 1290px; height: 2796px; overflow: hidden; background: #F7F6EE; }
  iframe { border: 0; width: 430px; height: 932px; transform: scale(3); transform-origin: 0 0; display: block; }
</style>
</head>
<body>
<iframe id="f" src="/app/index.html#shot-paywall"></iframe>
<script>
  const f = document.getElementById('f');
  f.addEventListener('load', () => {
    setTimeout(() => {
      const d = f.contentDocument;
      if (!d) return;
      const wk = d.querySelector('[data-arg="week"]') ||
        Array.from(d.querySelectorAll('button, [role="radio"], label')).find(e => (e.textContent || '').includes('Weekly'));
      if (wk) wk.click();
      setTimeout(() => {
        d.querySelectorAll('p, div, span').forEach(el => {
          if (el.children.length === 0 && /preview|demo/i.test(el.textContent || '')) el.style.display = 'none';
        });
      }, 150);
    }, 350);
  });
</script>
</body>
</html>`;

const server = http.createServer((req, res) => {
  if (req.url === '/wrap') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(HTML);
    return;
  }
  const rel = req.url.replace(/^\/app\//, '').split('#')[0].split('?')[0];
  const p = path.join(ROOT, 'artifact', rel);
  if (fs.existsSync(p) && fs.statSync(p).isFile()) {
    res.writeHead(200, { 'Content-Type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
    fs.createReadStream(p).pipe(res);
    return;
  }
  res.writeHead(404);
  res.end();
});

await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'vpd-wk-'));
const out = path.resolve('store-assets/final/paywall-review-weekly.png');

try {
  await execFileAsync(CHROME, [
    '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--user-data-dir=' + prof, '--force-device-scale-factor=1', '--window-size=1290,2796',
    '--virtual-time-budget=2500', '--screenshot=' + out, `http://127.0.0.1:${port}/wrap`
  ], { timeout: 25000 });
  const b = fs.readFileSync(out);
  console.log('OK paywall-review-weekly.png:', b.readUInt32BE(16) + 'x' + b.readUInt32BE(20), 'colorType=' + b[25], Math.round(b.length / 1024) + 'KB');
} finally {
  fs.rmSync(prof, { recursive: true, force: true });
  server.close();
}
