// Starts the app in a booted simulator, takes a picture whenever tests/ios/selftest.js asks, and starts it again halfway.
// Usage: node tests/ios/run.mjs <simulator id>
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
const id = process.argv[2], APP = 'com.mastergrowbot.vpdcalculatorai', lines = [], raw = [];
const start = () => new Promise((done) => {
  const p = spawn('xcrun', ['simctl', 'launch', '--console-pty', '--terminate-running-process', id, APP]); let buf = '', over = false;
  const end = (why) => { if (over) return; over = true; clearTimeout(t); try { execFileSync('xcrun', ['simctl', 'terminate', id, APP]); } catch (e) { /* already closed */ } p.kill(); done(why); };
  const t = setTimeout(() => end('TIMEOUT'), 240000);
  const read = (d) => { buf += d; const l = buf.split(/\r?\n/); buf = l.pop(); for (const x of l) { raw.push(x); const m = x.match(/SELFTEST (.*)/); if (!m) continue; const s = m[1].replace(/"?\s*$/, (q) => (q.includes('"') ? '' : q)).trim();
    if (s.startsWith('SHOT ')) { try { execFileSync('xcrun', ['simctl', 'io', id, 'screenshot', `shots/${s.slice(5)}.png`], { stdio: 'ignore' }); } catch (e) { lines.push('FAIL picture ' + s); } } else if (s.startsWith('RELAUNCH') || s.startsWith('DONE')) end(s.split(/\W/)[0]); else { lines.push(s); console.log(s); } } };
  p.stdout.on('data', read); p.stderr.on('data', read); p.on('close', () => end('CLOSED'));
});
const a = await start(), b = a === 'RELAUNCH' ? await start() : 'not started';
lines.push(`${a === 'RELAUNCH' && b === 'DONE' ? 'PASS' : 'FAIL'} both runs finished (${a}, ${b})`); console.log(lines.at(-1));
fs.writeFileSync('shots/result.txt', lines.join('\n') + '\n'); fs.writeFileSync('shots/log.txt', raw.slice(-400).join('\n').replace(/data:image[^"]{200,}/g, '[picture]'));
process.exit(lines.some((l) => l.startsWith('FAIL')) || lines.length < 40 ? 1 : 0);
