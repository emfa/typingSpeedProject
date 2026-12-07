// The Worker's API, exercised with fetch. Run through tests/run.mjs.
import { client, checker, LOGINS } from './server.mjs';
import { Q } from '../worker/qubool.js';

// The Friends invite's paragraph, as the owner wrote it (7 December 2026).
const FRIENDS_TEXT = 'Happy to share some special news with you all — I’m getting married! 💍\n\nWith the blessings of Allah and our families, I’m beginning a new chapter of my life. It would mean a lot to have all of you join us and be part of my special day.';

export async function run(base) {
  const t = checker('API');
  const host = client(base), anon = client(base);

  // Host sign-in and guards
  t.ok((await anon.get('/api/host/state')).status === 401, 'host state needs a session');
  let r = await host.post('/api/host/login', { passphrase: 'not the passphrase' });
  t.ok(r.status === 401 && r.data.error === 'wrong_passphrase', 'wrong passphrase refused', r);
  r = await host.post('/api/host/login', { passphrase: LOGINS.Kaif });
  t.ok(r.status === 200 && r.data.user === 'Kaif', 'Kaif signs in with his own passphrase', r.data);
  const setCookie = r.headers.get('set-cookie') || '';
  t.ok(/HttpOnly/.test(setCookie) && /Secure/.test(setCookie) && /SameSite=Strict/.test(setCookie), 'session cookie is HttpOnly, Secure, SameSite=Strict', setCookie);
  r = await host.post('/api/host/login', { passphrase: LOGINS.Tester });
  t.ok(r.data.user === 'Tester', 'the second host signs in as themselves');
  const forged = client(base); forged.cookie = host.cookie.replace(/\.[^.]+$/, '.AAAA');
  t.ok((await forged.get('/api/host/state')).status === 401, 'a tampered session cookie is refused');
  r = await fetch(base + '/api/host/guests', { method: 'POST', headers: { 'content-type': 'application/json', cookie: host.cookie, origin: 'https://evil.example' }, body: '{"entries":[{"name":"X","from":"k"}]}' });
  t.ok(r.status === 403, 'a host write from another site is refused', r.status);
  r = await fetch(base + '/api/host/guests', { method: 'POST', headers: { 'content-type': 'application/json', cookie: host.cookie }, body: '{"entries":[{"name":"X","from":"k"}]}' });
  t.ok(r.status === 403, 'a host write with no Origin is refused', r.status);

  // Adding guests
  r = await host.post('/api/host/guests', { entries: [{ name: 'Priya Nair', from: 'k' }, { name: 'priya nair', from: 'k' }, { name: 'Priya Nair', from: 'j' }, { name: '  ', from: 'k' }, { name: 'Imran', from: 'x' }, { name: 'Ayesha Khan', from: 'k', line: 12 }] });
  const added = r.data.added || [];
  t.ok(added.length === 3, 'three guests added', r.data);
  t.ok(r.data.skipped?.map((s) => s.reason).join() === 'duplicate,not_a_name,no_sender', 'duplicate, blank and senderless names skipped', r.data.skipped);
  t.ok(added.every((g) => /^[kj]-[a-z0-9-]+-[a-z0-9]{6}$/.test(g.code)), 'codes are sender, name and six random characters', added.map((g) => g.code));
  t.ok(added[2].line === 12, 'an imported line number is kept', added[2]);
  const [priya, priyaJ] = added;
  r = await host.post('/api/host/guests', { entries: [{ name: 'x'.repeat(61), from: 'k' }] });
  t.ok(r.data.skipped?.[0]?.reason === 'too_long', 'a name over 60 characters is skipped as too long, not as "not a name"', r.data.skipped);

  // Invite profiles: Work (every existing guest) and Friends, chosen when a guest is added and fixed after
  r = await host.post('/api/host/guests', { entries: [{ name: 'Api Friend', from: 'k', profile: 'friends' }, { name: 'Api Old Tab', from: 'k' }, { name: 'Api Odd Type', from: 'k', profile: 'vip' }, { name: 'Api Empty Type', from: 'k', profile: '' }, { name: 'Api Import Two', from: 'k', profile: 'friends', line: 2 }] });
  const byName = (n) => (r.data.added || []).find((g) => g.name === n);
  const friend = byName('Api Friend'), oldTab = byName('Api Old Tab'), importTwo = byName('Api Import Two');
  t.ok(r.data.added?.length === 3 && r.data.skipped?.map((s) => s.reason).join() === 'bad_profile,bad_profile', 'an unknown or empty invite type is refused', r.data);
  const guestNow = async (c) => (await host.get('/api/host/state')).data.guests.find((g) => g.code === c);   // fresh read each time
  t.ok((await guestNow(friend?.code))?.profile === 'friends' && (await guestNow(oldTab?.code))?.profile === 'work', 'the profile is stored; an add without one (an old console tab) is Work');
  t.ok((await Promise.all([priya, priyaJ, added[2]].map((g) => guestNow(g.code)))).every((g) => g.profile === 'work'), 'guests added before profiles read as Work');
  t.ok([0, 1, 3, 4, 5, 6, 7, 8, 9].includes(friend?.line) && importTwo?.line !== 2, 'Friends get a line from the nine; an imported line 2 is refused', [friend?.line, importTwo?.line]);
  r = await host.patch('/api/host/guests/' + friend?.code, { profile: 'work', sent: true });
  const after = await guestNow(friend?.code);
  t.ok(r.status === 400 && r.data.error === 'profile_fixed' && after?.profile === 'friends' && !after?.sentAt, 'a profile can never be changed, and nothing else in that request is applied', [r.status, r.data, after?.sentAt]);
  const csvText = (await host.get('/api/host/export.csv')).data;
  t.ok(String(csvText).split('\r\n')[0].endsWith(',note,invite') && String(csvText).includes(',friends\r\n'), 'the CSV ends with the invite column');
  // The Friends page is built on the server: the terminal, the Friends paragraph, an open nikah, and no work wording in what is sent
  const raw = String((await anon.get('/' + friend?.code)).data);
  t.ok(raw.includes('<section class="q-term"') && !/id="echo"|P1 bridge/.test(raw) && raw.includes('<span id="invite-text">' + FRIENDS_TEXT + '</span>'), 'the served Friends page has the terminal, the Friends paragraph and no work wording');
  t.ok(!raw.includes('<li data-private>') && !/family only/i.test(raw) && (raw.match(/>You are invited</g) || []).length === 3, 'Friends: the nikah is open, like the reception and lunch');
  t.ok(raw.includes('"plain":true') && !/profile|friends/i.test(raw.replace(/<script[\s\S]*?<\/script>/g, '')), 'the page names no profile outside its data');
  const rawWork = String((await anon.get('/' + oldTab?.code)).data);
  t.ok(rawWork.includes('q-term') && rawWork.includes('P1 bridge') && !rawWork.includes('"plain"'), 'a Work page is served as before');
  t.ok(/<li data-private>[\s\S]*?<span class="q-tag" id="nikah-tag">Family only<\/span>/.test(rawWork) && (rawWork.match(/you are invited/gi) || []).length === 4, 'a Work page keeps the nikah family only, and nothing in its source (scripts included) says otherwise', (rawWork.match(/.{0,60}you are invited.{0,20}/gi) || []));
  // Guests are invited to read the source: what is shipped (scripts included) never names who gets which invite
  const audience = /non-work|Friends|\bWork\b|work guests|meeting joke/;
  t.ok(![rawWork, raw].some((x) => audience.test(x)), 'no page names an audience in its source', [rawWork.match(audience)?.[0], raw.match(audience)?.[0]]);
  const curl = await fetch(base + '/' + friend?.code + '?plain', { headers: { 'user-agent': 'curl/8.5.0' } }).then((x) => x.text());
  const ps = /P\.S\. (.+)/.exec(curl)?.[1];
  t.ok(curl.includes('  Happy to share some special news') && curl.includes('married! 💍\n\n  With the blessings') && !curl.includes('P1 bridge') && [0, 1, 3, 4, 5, 6, 7, 8, 9].map((i) => Q.lines.j[i]).includes(ps) && curl.split('\n').filter((l) => /married|blessings|chapter|special day/.test(l)).every((l) => l.length <= 78), 'curl gives the Friends paragraph in two parts, wrapped within 78 columns, and an allowed P.S.', curl.slice(0, 900));
  for (const g of [friend, oldTab, importTwo]) if (g) await host.del('/api/host/guests/' + g.code);

  // The guest page and the preview tags
  r = await anon.get('/' + priya.code);
  t.ok(r.status === 200 && r.data.includes('<title>Priya, you’re invited · Kaif &amp; Jabeen</title>'), 'page title names the guest');
  t.ok(/og:image" content="[^"]+\/og\.jpg"/.test(r.data), 'until a preview is drawn, the generic image is used');
  t.ok(r.headers.get('referrer-policy') === 'no-referrer' && /frame-ancestors 'none'/.test(r.headers.get('content-security-policy') || ''), 'no-referrer and a CSP on the page');
  t.ok(r.headers.get('x-robots-tag') === 'noindex, nofollow', 'pages ask not to be indexed');
  t.ok(!r.data.includes('Ayesha'), 'the page holds no other guest');
  r = await fetch(base + '/' + priya.code, { method: 'HEAD' });
  t.ok(r.status === 200 && r.headers.get('content-type').startsWith('text/html'), 'HEAD gets the page headers too (some preview robots use it)', r.status);
  r = await anon.get('/' + priya.code.slice(0, -6) + 'zzzzzz');
  t.ok(r.status === 404, 'a code not on the list is a 404', r.status);

  // Replies from the page
  r = await anon.put('/api/rsvp/' + priya.code, { coming: 'yes', seats: 2, veg: 1, message: 'Mubarak' });
  t.ok(r.status === 200 && r.data.rsvp.nonveg === 1 && r.data.rsvp.changes === 0, 'a reply saves with the plate split', r.data);
  r = await anon.put('/api/rsvp/' + priya.code, { coming: 'no', message: 'Travelling, sorry' });
  t.ok(r.data.rsvp?.coming === 'no' && r.data.rsvp.seats === 0 && r.data.rsvp.changes === 1, 'changing the answer replaces it and counts the change', r.data);
  for (const [body, error, label] of [
    [{ coming: 'yes', seats: 0, veg: 0 }, 'seats_out_of_range', 'zero seats'],
    [{ coming: 'yes', seats: 5, veg: 0 }, 'seats_out_of_range', 'five seats'],
    [{ coming: 'yes', seats: 2, veg: 3 }, 'veg_out_of_range', 'more veg than seats'],
    [{ coming: 'yes', seats: 2 }, 'veg_out_of_range', 'no veg count'],
    [{ coming: 'maybe' }, 'coming_required', 'no yes or no'],
    [{ coming: 'no', message: 'x'.repeat(141) }, 'message_too_long', 'a 141-character message'],
  ]) { r = await anon.put('/api/rsvp/' + priya.code, body); t.ok(r.status === 400 && r.data.error === error, 'refused: ' + label, r.data); }
  for (const raw of ['null', '[1]', '7']) {
    r = await anon.put('/api/rsvp/' + priya.code, raw, { 'content-type': 'application/json' });
    t.ok(r.status === 400 && r.data.error === 'bad_json', `a body of ${raw} is refused, not a server error`, r.status);
  }
  // Security headers and HTTPS (the audit's transport and script-injection findings)
  r = await anon.get('/' + priya.code);
  const csp = r.headers.get('content-security-policy') || '';
  t.ok(/script-src[^;]*'sha256-/.test(csp) && !/script-src[^;]*unsafe-inline/.test(csp), 'the CSP allows only the pages’ own scripts by hash, never inline script', csp);
  t.ok(r.headers.get('strict-transport-security') === 'max-age=31536000', 'browsers are told to use HTTPS only', r.headers.get('strict-transport-security'));
  // Locally every request arrives as http on the real domain; an outside visitor's address (set by Cloudflare) gets the redirect, a loopback developer does not.
  r = await fetch(base + '/host', { redirect: 'manual', headers: { 'cf-connecting-ip': '203.0.113.5' } });
  t.ok(r.status === 301 && new URL(r.headers.get('location'), base).pathname === '/host', 'a visitor on plain HTTP is redirected to HTTPS', r.status + ' ' + r.headers.get('location'));
  t.ok((await fetch(base + '/host', { redirect: 'manual' })).status === 200, 'local development on http keeps working');
  // Rate limits: one link saves at most 5 replies a minute, and page loads count at most one visit a minute
  const [limited] = (await host.post('/api/host/guests', { entries: [{ name: 'Rate Limit Guest', from: 'j' }] })).data.added;
  const saves = [];
  for (let i = 0; i < 6; i++) saves.push((await anon.put('/api/rsvp/' + limited.code, { coming: i % 2 ? 'yes' : 'no', seats: 1, veg: 1 })).status);
  t.ok(saves.slice(0, 5).every((s) => s === 200) && saves[5] === 429, 'a sixth save in a minute from one link is refused (429)', saves.join(','));
  for (let i = 0; i < 3; i++) await fetch(base + '/' + limited.code, { headers: { 'user-agent': 'Mozilla/5.0' } });
  await new Promise((res) => setTimeout(res, 300));
  const opened = (await host.get('/api/host/state')).data.guests.find((g) => g.code === limited.code);
  t.ok(opened.opens === 1, 'three quick page loads count as one visit, so loads cannot flood the database', opened.opens);
  await host.del('/api/host/guests/' + limited.code);

  r = await anon.put('/api/rsvp/k-nobody-abcdef', { coming: 'no' });
  t.ok(r.status === 404, 'a reply for a code not on the list is refused');

  // No open links: only a guest's own code opens an invite or takes a reply
  t.ok((await anon.post('/api/rsvp/open', { name: 'Rahul Mehta', from: 'j', coming: 'yes', seats: 4, veg: 4 })).status === 404, 'there is no open-link reply endpoint');
  t.ok((await anon.put('/api/rsvp/o-aaaaaaaaaaaaaaaa', { coming: 'no' })).status === 404, 'an open-link style id is refused');
  for (const path of ['/k', '/j', '/jabeen', '/invite.ics', '/' + priya.code + 'x']) {
    r = await anon.get(path);
    t.ok(r.status === 404 && r.data.includes('Invite not found') && !r.data.includes('Priya') && !r.data.includes('<section class="q-term"'), `${path} is “Invite not found”, plain, with no terminal`, r.status);
  }
  r = await fetch(base + '/', { redirect: 'manual' });
  t.ok(r.status === 302 && r.headers.get('location').endsWith('/host'), 'the home page redirects to /host', r.headers.get('location'));

  // curl
  r = await fetch(base + '/' + priyaJ.code + '?plain', { headers: { 'user-agent': 'curl/8.5.0' } });
  let body = await r.text();
  t.ok(r.headers.get('content-type').startsWith('text/plain') && body.includes('Hey Priya,') && body.includes('— Jabeen'), 'curl gets the invite as text, in the sender’s voice');
  t.ok(/[\/\\|+x-]{6,}/.test(body) && !body.includes('\x1b['), 'with an ASCII lattice, and no colour codes when ?plain');
  r = await fetch(base + '/' + priyaJ.code + '/rsvp', { method: 'POST', headers: { 'user-agent': 'curl/8.5.0', 'content-type': 'application/x-www-form-urlencoded' }, body: 'coming=yes&seats=2&veg=2&message=See+you' });
  body = await r.text();
  t.ok(r.status === 200 && /^\[main [0-9a-f]{7}\] rsvp: qubool hai, 2 seats \(2 veg, 0 non-veg\)/.test(body), 'curl can RSVP and gets a commit-style receipt', body);
  r = await fetch(base + '/' + priyaJ.code + '/rsvp', { method: 'POST', headers: { 'user-agent': 'curl/8.5.0', 'content-type': 'application/x-www-form-urlencoded' }, body: 'coming=yes&seats=9&veg=0' });
  t.ok(r.status === 400 && (await r.text()).includes('seats must be 1 to 4'), 'curl gets a readable error');

  // Calendar
  r = await anon.get('/' + priya.code + '/invite.ics');
  t.ok(r.headers.get('content-type').startsWith('text/calendar') && r.data.includes('DTSTART;VALUE=DATE:20261226') && r.data.includes('\r\n'), 'the calendar file is an all-day event until a time is set');
  t.ok(r.data.includes('Your invite: ') && r.data.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75), 'it links back to the invite, with lines folded at 75 bytes');

  // Settings
  r = await host.put('/api/host/settings', { event: { date: '2026-12-26', nikah: '10:00', reception: '12:30', lunch: '13:00', venue: 'Sample Hall', maps: 'https://maps.app.goo.gl/9h6yuat4DQtRhneK7' } });
  t.ok(r.status === 200, 'the day can be saved', r.data);
  r = await anon.get('/' + priya.code + '/invite.ics');
  t.ok(r.data.includes('DTSTART:20261226T070000Z') && r.data.includes('DTEND:20261226T100000Z'), 'with a reception time, the calendar event is 12:30 to 3:30 PM IST', r.data.split('\r\n').filter((l) => l.startsWith('DT')));
  // A Friends guest is invited to the nikah too: their page, curl and calendar start at it
  const [early] = (await host.post('/api/host/guests', { entries: [{ name: 'Early Friend', from: 'k', profile: 'friends' }] })).data.added;
  const icsF = String((await anon.get('/' + early.code + '/invite.ics')).data).replace(/\r\n /g, '');
  const curlF = await fetch(base + '/' + early.code + '?plain', { headers: { 'user-agent': 'curl/8.5.0' } }).then((x) => x.text());
  t.ok(icsF.includes('DTSTART:20261226T043000Z') && icsF.includes('DTEND:20261226T100000Z') && icsF.includes('DESCRIPTION:Nikah\\, reception and lunch.') && !/family only/i.test(icsF), 'a Friends guest’s calendar runs from the nikah (10:00) to 3:30 PM IST, and says nothing of family only', icsF.split('\r\n').filter((l) => /^(DT|DESC)/.test(l)));
  t.ok(curlF.includes('Sat 26 Dec 2026 · 10:00 AM') && String((await anon.get('/' + early.code)).data).includes('"starts":"10:00"') && String((await anon.get('/' + priya.code)).data).includes('"starts":"12:30"'), 'Friends start at the nikah in curl and on the page; Work guests at the reception');
  t.ok(String((await anon.get('/' + priya.code + '/invite.ics')).data).replace(/\r\n /g, '').includes('The nikah in the morning is family only.'), 'a Work guest’s calendar still says the nikah is family only');
  await host.del('/api/host/guests/' + early.code);
  t.ok((await host.put('/api/host/settings', { event: { date: '2026-12-26', reception: '25:00' } })).data.error === 'bad_time', 'a bad time is refused');
  t.ok((await host.put('/api/host/settings', { event: { date: '2026-12-26', maps: 'javascript:alert(1)' } })).data.error === 'bad_map_link', 'a map link must be https');
  t.ok((await host.put('/api/host/settings', { event: { date: '2026-02-31' } })).data.error === 'bad_date', 'a day that does not exist (31 February) is refused');
  await host.put('/api/host/settings', { repliesOpen: false });
  r = await anon.put('/api/rsvp/' + priya.code, { coming: 'no' });
  t.ok(r.status === 403 && r.data.error === 'closed', 'with replies closed, a reply is refused');
  await host.put('/api/host/settings', { repliesOpen: true, event: { date: '2026-12-26', maps: 'https://maps.app.goo.gl/9h6yuat4DQtRhneK7' } });

  // Notes, sent, previews, removal
  r = await host.patch('/api/host/guests/' + priya.code, { note: 'You reviewed my worst pull requests without judgment.', sent: true });
  t.ok(r.status === 200, 'a note and the sent tick save');
  t.ok((await anon.get('/' + priya.code)).data.includes('worst pull requests'), 'the note reaches that guest’s page');
  t.ok(!(await anon.get('/' + priyaJ.code)).data.includes('worst pull requests'), 'and no other guest’s');
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  r = await host.put('/api/host/guests/' + priya.code + '/preview', jpeg, { 'content-type': 'image/jpeg' });
  t.ok(r.status === 200, 'a preview image uploads');
  r = await anon.get('/og/' + priya.code + '.jpg');
  t.ok(r.status === 200 && r.data[0] === 0xff && r.data.length === jpeg.length, 'and is served back');
  t.ok((await anon.get('/' + priya.code)).data.includes('/og/' + priya.code + '.jpg?v='), 'the page now points its preview at it');
  t.ok((await host.put('/api/host/guests/' + priya.code + '/preview', new Uint8Array([1, 2, 3]), { 'content-type': 'image/jpeg' })).status === 400, 'something that is not a JPEG is refused');

  r = await host.get('/api/host/state');
  const p = r.data.guests.find((g) => g.code === priya.code);
  t.ok(p && p.sentAt && p.opens >= 1 && p.rsvp?.coming === 'no' && p.previewAt, 'host state shows sent, opened, reply and preview', p);
  t.ok(!('open' in r.data), 'host state has no open-link replies');
  r = await host.get('/api/host/export.csv');
  t.ok(r.headers.get('content-type').startsWith('text/csv') && r.data.includes('Priya Nair,Kaif,no,') && r.data.includes('Priya Nair,Jabeen,yes,2,2,0'), 'the CSV has every guest’s reply', r.data.slice(0, 300));
  await host.post('/api/host/guests', { entries: [{ name: '=HYPERLINK("x")', from: 'j' }] });
  t.ok((await host.get('/api/host/export.csv')).data.includes(`"'=HYPERLINK(""x"")"`), 'a name that looks like a formula is defused in the CSV');
  t.ok((await host.del('/api/host/guests/' + priya.code)).status === 200, 'a guest can be removed');
  t.ok((await anon.get('/api/rsvp/' + priya.code)).status === 404 && (await host.get('/api/host/state')).data.guests.every((g) => g.code !== priya.code), 'and their reply goes with them');

  // Signing out, then the lockout (last, since it locks this address)
  await host.post('/api/host/logout');
  t.ok((await host.get('/api/host/state')).status === 401, 'signing out ends the session');
  for (let i = 0; i < 10; i++) await anon.post('/api/host/login', { passphrase: 'guess ' + i });
  r = await anon.post('/api/host/login', { passphrase: LOGINS.Tester });
  t.ok(r.status === 429 && r.data.error === 'locked', 'after 10 wrong tries, even the right passphrase waits', r.data);
  return t.done();
}
