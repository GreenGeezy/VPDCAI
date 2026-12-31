// Local stand-in for the Convex AI endpoint, for testing the store build in a browser without keys.
//   node tools/mock-ai.mjs 5181
//   CONVEX_SITE_URL=http://127.0.0.1:5181 npm run build && node tools/serve.mjs www 5180
// Answers with the model's enum choices only, like the real endpoint. Add ?mode=quota|not_pro|fail to the
// mock's own URL path (/ai/insight-quota etc.) to try the other replies. Never used by the shipped app.
import http from 'node:http';
import { validateRequest } from '../convex/lib/insight.ts';
import { validateScan } from '../convex/lib/scan.ts';

const port = Number(process.argv[2] || 5181);
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
let mode = 'ok';

http.createServer(async (req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(body)); };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
  if (req.url === '/mode' && req.method === 'POST') { let b = ''; for await (const c of req) b += c; mode = b.trim() || 'ok'; send(200, { mode }); return; }
  if (req.method !== 'POST' || !req.url.startsWith('/ai/')) { send(404, { ok: false }); return; }
  let text = ''; for await (const c of req) text += c;
  if (req.url === '/ai/report') { send(200, { ok: true }); return; }
  if (req.url === '/ai/scan') { // always reads 79 °F and 72%, whatever the photo shows
    if (!validateScan(JSON.parse(text || 'null')).ok) { send(400, { ok: false, error: 'bad_request' }); return; }
    if (mode !== 'ok') { send(503, { ok: false, error: mode }); return; }
    await new Promise((r) => setTimeout(r, 1500));
    send(200, { ok: true, reading: { status: 'ok', air: 26.1111, rh: 72, unit: 'F', check: [] } }); return;
  }
  const p = validateRequest(JSON.parse(text || 'null'));
  if (!p.ok) { send(400, { ok: false, error: 'bad_request' }); return; }
  if (mode === 'quota') { send(429, { ok: false, error: 'quota' }); return; }
  if (mode === 'not_pro') { send(403, { ok: false, error: 'not_pro' }); return; }
  if (mode === 'fail') { send(502, { ok: false, error: 'provider' }); return; }
  await new Promise((r) => setTimeout(r, 600));
  const out = p.task === 'recap_week'
    ? { factIds: ['W3', 'W2'], observationType: 'wide_range', followUpId: 'fill_gap', uncertaintyFlag: false }
    : { factIds: ['F2', 'F1'], observationType: 'largest_change', followUpId: 'check_after_change', uncertaintyFlag: true };
  send(200, { ok: true, out });
}).listen(port, '127.0.0.1', () => console.log(`mock AI endpoint on http://127.0.0.1:${port}/ai/insight`));
