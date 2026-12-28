/** Runs on the emulator in CI: turns on bKash messages in the app, sends made-up ones, and looks for them in the books. */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const SITE = 'http://localhost:3000';
const ME = { name: 'Tester', email: 'tester@example.com', password: 'a long password 1' };
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1e8, timeout: 60_000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(what, fn, seconds = 90) {
  for (const end = Date.now() + seconds * 1000; ;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v) { console.log('ok:', what); return v; }
    if (Date.now() > end) throw new Error(`Never happened: ${what}`);
    await sleep(2000);
  }
}

const inbox = () => adb('shell', 'content', 'query', '--uri', 'content://sms/inbox', '--projection', 'address:body');
const deliver = (from, text) => { const said = adb('emu', 'sms', 'send', from, text).trim(); if (!/OK/.test(said)) throw new Error(`The emulator said ${said}`); };
/**
 * Delivers one through the emulator's network. That only takes numbers as senders and bKash's is a name, so the name is set
 * in the phone's inbox afterwards. A second, unrelated SMS then gives the app a fresh "a message came" with the name in place.
 * A phone that has just started is not on the network yet and loses the first ones, so those are sent again.
 */
let nudge = 0;
async function sms(from, text) {
  const start = text.slice(0, 20);
  const there = async () => inbox().includes(text);
  for (let i = 0; !(await there()); i++) {
    if (i === 6) throw new Error(`Never reached the inbox: ${text}\n${inbox()}`);
    deliver('16247', text);
    await until('  it reached the inbox', there, 15).catch(() => null);
  }
  adb('shell', `content update --uri content://sms --bind address:s:${from} --where "body like '${start}%'"`);
  await until(`an SMS from ${from} is in the inbox`, () => inbox().includes(`address=${from}, body=${start}`), 10).catch((e) => { throw new Error(`${e.message}\n${inbox()}`); });
  const hello = `Hello ${++nudge}`;
  deliver('16248', hello);
  await until('  another came after it', () => inbox().includes(hello), 30);
}
adb('shell', 'appops', 'set', 'com.android.shell', 'WRITE_SMS', 'allow'); // lets this test rename the sender
const day = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10).split('-').reverse().join('/');
const paid = (sum, to, ref) => `Payment of Tk ${sum} to ${to} is successful. Balance Tk 2,210.42. TrxID ${ref} at ${day} 13:03`;

/** One JavaScript expression in the app's page. */
async function page(expression) {
  const pid = adb('shell', 'pidof', 'app.khata').trim();
  adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`);
  const [tab] = await (await fetch('http://localhost:9333/json')).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const answer = new Promise((ok) => { ws.onmessage = (m) => ok(JSON.parse(m.data)); });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }));
  const late = new Promise((_, no) => setTimeout(no, 15_000, new Error('The page did not answer')).unref());
  const { result } = await Promise.race([answer, late]).finally(() => ws.close());
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}
const click = (text) => page(`(() => { const b = [...document.querySelectorAll('button, a')].find((x) => x.offsetParent && x.textContent.trim() === ${JSON.stringify(text)}); b?.click(); return !!b; })()`);
const shot = (name, kind = 'sms') => writeFileSync(`${kind}-${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }));
function tap(id) {
  adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml');
  const m = adb('shell', 'cat', '/sdcard/ui.xml').match(new RegExp(`resource-id="[^"]*${id}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`));
  if (!m) return false;
  adb('shell', 'input', 'tap', String((+m[1] + +m[3]) / 2), String((+m[2] + +m[4]) / 2));
  return true;
}
let cookie = '';
const post = async (path, body) => {
  const r = await fetch(`${SITE}/api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: SITE, cookie }, body: JSON.stringify(body) });
  cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie;
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
};
const books = async () => (await (await fetch(`${SITE}/api/state?since=0`, { headers: { cookie } })).json()).state;
const has = (sum) => async () => (await books()).txns.some((t) => t.amount === sum * 100 && t.source === 'sms');

// Before the app is there: one real-looking payment, a code, an offer, and somebody else using the same words.
await sms('bKash', paid('480.00', 'ROSE CAFE', 'BLA7K2M9QX'));
await sms('bKash', 'Your bKash verification code is 123456 for TrxID BLA7K2M9QY. Never share it.');
await sms('bKash', 'Enjoy Tk 50 cashback this Friday.');
await sms('ROSE', paid('999.00', 'NOBODY', 'BLA7K2M9QZ'));
await until('the site answers', async () => (await fetch(`${SITE}/api/status`)).ok);
await post('join', { ...ME, code: 'test-code-12345' });

adb('uninstall', 'app.khata');
adb('reverse', 'tcp:3000', 'tcp:3000'); // the phone's localhost is this machine
adb('install', '-r', 'local.apk');
adb('shell', 'am', 'start', '-W', '-n', 'app.khata/.Main');
await until('the app shows the sign-in page', () => page(`!!document.querySelector('input[type=password]')`));
await page(`fetch('/api/sign-in', { method: 'POST', headers: { 'content-type': 'application/json' }, body: ${JSON.stringify(JSON.stringify({ email: ME.email, password: ME.password }))} }).then((r) => { setTimeout(() => location.reload(), 300); return r.ok; })`);
await until('Setup opens', () => click('Setup'));
await until('Turn on is there', () => page(`(() => { const h = [...document.querySelectorAll('h2')].find((x) => /bKash/.test(x.textContent)); h?.scrollIntoView(); return !!h; })()`));
await sleep(1500);
shot('1-setup');
if (!(await click('Turn on'))) throw new Error('No Turn on button');
await until('Android asks', () => { shot('2-asks'); return tap('permission_allow_button'); });
await until('Setup says On, with nothing waiting', () => page(`/On\\. New bKash/.test(document.body.innerText)`));
await sleep(1000);
shot('3-on');
await until('the message from before is in the books', has(480));
adb('shell', 'input', 'keyevent', 'HOME');
await sms('bKash', paid('125.00', 'ROSE BOOKS', 'BLA7K2M9QB'));
await until('a new message arrives with the app in the background', has(125));
adb('shell', 'svc', 'wifi', 'disable'); adb('shell', 'svc', 'data', 'disable');
await sleep(5000);
await sms('bKash', paid('77.00', 'ROSE TEA', 'BLA7K2M9QC'));
await sleep(20_000);
if (await has(77)()) console.log('note: it was sent although the phone was offline');
adb('shell', 'svc', 'wifi', 'enable'); adb('shell', 'svc', 'data', 'enable');
await until('one sent while offline arrives later', has(77), 240);

const s = await books();
const got = s.txns.map((t) => t.amount / 100).sort((a, b) => a - b);
if (JSON.stringify(got) !== '[77,125,480]' || s.messages.length !== 3) throw new Error(`Something else came through: ${JSON.stringify([got, s.messages.length])}`);
console.log('ok: only the three payments were sent, once each');

// The widget: added from Setup, right after an entry, after signing out, and its plus button.
const screen = () => { adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml'); return adb('shell', 'cat', '/sdcard/ui.xml'); };
const press = (test) => {
  const m = screen().match(/<node [^>]*>/g)?.find(test)?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  if (m) adb('shell', 'input', 'tap', String((+m[1] + +m[3]) / 2), String((+m[2] + +m[4]) / 2));
  return !!m;
};
const home = async (what, ...words) => {
  adb('shell', 'input', 'keyevent', 'HOME');
  try { await until(what, () => { const s = screen(); return words.every((w) => s.includes(w)); }, 60); } catch (e) { console.log([...screen().matchAll(/(?:text|content-desc)="([^"]+)"/g)].map((m) => m[1]).join(' | ')); throw e; } finally { shot(what.replace(/\W+/g, '-'), 'widget'); }
};
adb('shell', 'am', 'start', '-W', '-n', 'app.khata/.Main');
await until('Setup offers the widget', () => click('Add the widget'));
await until('the phone asks where to put it', () => { shot('asks', 'widget'); return press((n) => /text="Add (?:to home screen|automatically)"/i.test(n)); });
await sleep(3000);
await home('the widget shows the sums', 'Today, ', '৳682', 'Updated');
await post('add', { id: crypto.randomUUID(), amount: 1_00_000_00, type: 'expense', date: new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10), categoryId: null, accountId: null, merchant: 'ROSE SOFA', note: '' });
adb('shell', 'am', 'start', '-W', '-n', 'app.khata/.Main');
await sleep(3000);
await home('the widget has the new entry', '৳1,00,682');
if (!press((n) => n.includes('content-desc="Add an entry"'))) throw new Error('No plus button');
await until('its plus button opens Add', () => page(`location.hash === '#add'`));
await page(`fetch('/api/sign-out', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then((r) => r.ok)`);
await home('the widget is empty after signing out', 'sign in');
