// The Work invite, recorded before the Friends profile was added: page text, curl text and every P.S. line.
// GOLDEN_UPDATE=1 npm test records it; a normal run proves it is unchanged. Runs first, on a fresh database.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { client, checker, LOGINS, ROOT } from './server.mjs';
import { Q } from '../worker/qubool.js';
const { chromium } = createRequire(import.meta.url)('playwright');

const DIR = join(ROOT, 'tests', 'golden');
const norm = (s) => s.replace(/[kj]-[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{6}/g, '<code>').replace(/Saved for (Kaif|Jabeen) on [^.]+\./g, 'Saved for $1 on <when>.');

export async function run(base) {
  const t = checker('Golden Work invite');
  const host = client(base);
  await host.post('/api/host/login', { passphrase: LOGINS.Tester });
  const [g, r] = (await host.post('/api/host/guests', { entries: [{ name: 'Golden Guest', from: 'k', line: 9 }, { name: 'Golden Replied', from: 'k', line: 5 }] })).data.added;
  await host.patch('/api/host/guests/' + g.code, { note: 'A sample note for the golden check.' });
  // A guest who already replied: their reopened page shows the saved reply.
  await client(base).put('/api/rsvp/' + r.code, { coming: 'yes', seats: 2, veg: 1, message: 'A sample message.' });

  const curlOf = (code) => fetch(base + '/' + code + '?plain', { headers: { 'user-agent': 'curl/8.5.0' } }).then((x) => x.text());
  const curl = await curlOf(g.code), curlReplied = await curlOf(r.code);
  const b = await chromium.launch();
  let page, pageReplied;
  try {
    const p = await (await b.newContext({ reducedMotion: 'reduce' })).newPage();
    const text = async (code, ready) => { await p.goto(base + '/' + code); await p.waitForSelector('#shell:not([hidden])'); if (ready) await p.waitForSelector(ready); return p.evaluate(() => document.body.innerText); };
    page = await text(g.code);
    pageReplied = await text(r.code, '#done:not([hidden])');
  } finally { await b.close(); }
  const lines = {
    k: Q.lines.k.map((_, i) => Q.lineFor('Golden Guest', 'k', i)),
    j: Q.lines.j.map((_, i) => Q.lineFor('Golden Guest', 'j', i)),
    legacy: [Q.lineFor('Legacy One', 'k', null), Q.lineFor('Legacy Two', 'j', null)],
  };
  await host.del('/api/host/guests/' + g.code);
  await host.del('/api/host/guests/' + r.code);

  const got = { 'work-page.txt': norm(page), 'work-curl.txt': norm(curl), 'work-replied-page.txt': norm(pageReplied), 'work-replied-curl.txt': norm(curlReplied), 'lines.json': JSON.stringify(lines, null, 2) + '\n' };
  if (process.env.GOLDEN_UPDATE) {
    mkdirSync(DIR, { recursive: true });
    for (const [f, v] of Object.entries(got)) writeFileSync(join(DIR, f), v);
    console.log('  recorded tests/golden/');
  }
  for (const [f, v] of Object.entries(got)) {
    let want = null;
    try { want = readFileSync(join(DIR, f), 'utf8'); } catch {}
    t.ok(v === want, `the Work invite's ${f} is unchanged`, want === null ? 'no fixture: run GOLDEN_UPDATE=1 npm test on the untouched code' : v.slice(0, 300));
  }
  return t.done();
}
