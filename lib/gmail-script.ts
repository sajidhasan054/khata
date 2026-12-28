import { BANKS, INVESTING, NEVER, SHOPS } from './senders';

/** The importer each person pastes into Google Apps Script. It runs in their own Gmail and sends only matching mail. */
export const gmailScript = (url: string, key: string) => `// Khata importer. Runs inside your own Gmail account.
// It reads only mail from the senders listed here and sends it to your app. Spam and everyone else are left alone.
const URL = '${url}/api/ingest';
const KEY = '${key}';

const BANKS = '${BANKS.flatMap((b) => b.domains).join(' OR ')}';
const SHOPS = '${SHOPS.join(' OR ')}';
const DOMAINS = (BANKS + ' OR ' + SHOPS + ' OR ${INVESTING.join(' OR ')}').split(' OR ');
const NEVER = ['${NEVER.join("', '")}'];
// Codes, sign-in notices and offers from the same senders.
const NOT = ' -in:spam -in:trash -in:chats -category:promotions ' + NEVER.map((a) => '-from:' + a).join(' ');
const SEARCHES = [
  // Card alerts, transfers, salary and receipts.
  { find: 'from:(' + BANKS + ' OR ' + SHOPS + ') -subject:login -subject:OTP -subject:statement', days: 90 },
  // Deposits and farms last for years, so look further back for the email that opened them.
  { find: '(from:(' + BANKS + ') subject:(DPS OR FDR OR deposit)) OR from:ifarmer.asia', days: 1100 },
  { find: 'from:edgeamc.app', days: 40 },
  // Share and fund statements come as a file.
  { find: 'from:(vipbamc.com OR citybrokerageltd.com OR idlcslcs@idlc.com) has:attachment filename:pdf', days: 10, file: true },
];

function setup() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(15).create();
  sync();
}

// Some senders send a whole web page as text. Keep the words only.
function words(s) {
  if (/<(html|body|table|div)/i.test(s)) s = s.replace(/<(style|script)[\\s\\S]*?<\\/\\1>/gi, ' ').replace(/<[^>]*>/g, '\\n');
  return s.replace(/[ \\t]+/g, ' ').replace(/\\s*\\n\\s*/g, '\\n').slice(0, 20000);
}

// The real address, not the name in front of it.
function known(from) {
  const address = (/<([^<>]*)>\\s*$/.exec(from) || ['', from])[1].trim().toLowerCase();
  const host = address.split('@').pop();
  return NEVER.indexOf(address) < 0 && DOMAINS.some((d) => host === d || host.endsWith('.' + d));
}

function send(messages) {
  const r = UrlFetchApp.fetch(URL, { method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + KEY }, payload: JSON.stringify({ messages: messages }), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('The app answered ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
}

function sync() {
  const props = PropertiesService.getUserProperties();
  const started = Date.now();
  const last = Number(props.getProperty('last-2'));
  const sent = JSON.parse(props.getProperty('files') || '[]'); // statements already sent, so a file goes once
  SEARCHES.forEach((search) => {
    // Look back an extra day. The app ignores anything it has already seen.
    const from = (last || started - search.days * 86400000) - 86400000;
    let batch = [], size = 0;
    const flush = () => { if (batch.length) send(batch); batch = []; size = 0; };
    for (let start = 0; ; start += 50) {
      const threads = GmailApp.search('(' + search.find + ')' + NOT + ' after:' + Math.floor(from / 1000), start, 50);
      if (!threads.length) break;
      GmailApp.getMessagesForThreads(threads).forEach((list) => list.forEach((m) => {
        if (m.getDate().getTime() < from || m.isInTrash() || !known(m.getFrom())) return;
        const plain = m.getPlainBody() || '';
        const item = { externalId: m.getId(), sender: m.getFrom(), subject: m.getSubject(), body: words(plain.length < 200 ? m.getBody() : plain), receivedAt: m.getDate().toISOString() };
        if (search.file) {
          if (sent.indexOf(item.externalId) >= 0) return;
          const file = m.getAttachments().filter((a) => /^portfolio.*\\.pdf$/i.test(a.getName()) && a.getSize() < 700000)[0];
          if (!file) return;
          item.file = Utilities.base64Encode(file.getBytes());
          sent.push(item.externalId);
        }
        const more = item.body.length * 2 + (item.file || '').length;
        if (batch.length >= 50 || size + more > 1000000) flush();
        batch.push(item);
        size += more;
      }));
    }
    flush();
  });
  props.setProperty('files', JSON.stringify(sent.slice(-200)));
  props.setProperty('last-2', String(started));
}
`;
