import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../components/App';
import type { Api } from '../lib/api';
import { applyChanges, addAccount, addEntry, addInvest, edit, editAccount, editInvest, ingest, resolve, type Changes } from '../lib/service';
import { walletIn } from '../lib/parse';
import { newId } from '../lib/format';
import type { State } from '../lib/types';
import { sample } from './sample';

type Hot = { data?: { state?: State }; snapshot?: (f: () => unknown) => void };
const hot = (window as { claude?: { hot?: Hot } }).claude?.hot;
let s: State = hot?.data?.state ?? sample();
hot?.snapshot?.(() => ({ state: s }));

const put = (c: Changes) => { s = { ...applyChanges(s, c), version: s.version + 1 }; };
const now = () => new Date().toISOString();
const api: Api = {
  load: async (v) => (v === s.version ? null : s),
  add: async (e) => put(addEntry(s, e, s.me, now())),
  edit: async (id, p) => put(edit(s, id, p)),
  resolve: async (id, a) => put(resolve(s, id, a)),
  addInvestment: async (id, f) => put(addInvest(s, id, f, now())),
  editInvestment: async (id, p) => put(editInvest(s, id, p, now())),
  readStatement: async () => { throw new Error('This part works once the app is online.'); },
  addStatement: async () => {},
  paste: async (body) => put(ingest(s, { externalId: `p:${body}`, source: 'sms', sender: walletIn(body), subject: '', body, receivedAt: now() }, s.me, newId, now())),
  addCategory: async (name, kind) => { s = { ...s, version: s.version + 1, categories: [...s.categories, { id: newId(), name, kind }] }; },
  addAccount: async (id, name, kind) => put(addAccount(id, name, kind, s.me)),
  editAccount: async (id, p) => put(editAccount(s, id, p)),
  gmailKey: async () => '', phoneKey: async () => '', phoneStop: async () => {}, invite: async () => '', signOut: async () => {},
};
function Demo() { const [out] = useState(() => () => {}); return <App api={api} onSignedOut={out} demo />; }
createRoot(document.getElementById('root')!).render(<Demo />);
