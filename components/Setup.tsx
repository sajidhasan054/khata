import { useState } from 'react';
import { HomeWidget } from './HomeWidget';
import { Messages } from './Messages';
import { gmailScript } from '@/lib/gmail-script';
import type { AccountKind } from '@/lib/types';
import type { Shared } from './App';

export function Copy({ text, label }: { text: string; label: string }) {
  const [ok, setOk] = useState(false);
  return <button className="btn main" onClick={() => navigator.clipboard.writeText(text).then(() => setOk(true), () => setOk(false))}>{ok ? 'Copied' : label}</button>;
}

export function Setup({ state, api, run, demo, onSignedOut }: Shared & { demo?: boolean; onSignedOut: () => void }) {
  const [script, setScript] = useState('');
  const [invite, setInvite] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const me = state.members.find((m) => m.id === state.me);
  const mail = state.messages.filter((m) => m.source === 'email' && m.memberId === state.me);
  const n = (o: string) => mail.filter((m) => m.outcome === o).length;

  return (
    <div className="narrow setup">
      <h1>Setup</h1>
      <section>
        <h2>Read my bank emails</h2>
        <p>A small script runs inside your own Gmail and sends only emails from banks, shops and investment companies on its list. Spam, and anyone pretending to be your bank from another address, is left out. This app never gets your Gmail password or the rest of your mail. Each of you sets it up once.</p>
        {mail.length > 0 && <p><b>{mail.length} emails read for {me?.name}.</b> {n('added')} added, {n('merged')} matched to entries you already had, {n('review')} held for you to check, {n('invested')} about investments, {n('skipped')} skipped because they were codes, offers, reminders or failed payments, {n('unread')} not understood.</p>}
        {demo ? <p>This part works once the app is online.</p> : !script ? (
          <button className="btn main" onClick={() => run(async () => setScript(gmailScript(location.origin, await api.gmailKey())))}>{mail.length ? 'Make a new script' : 'Make my script'}</button>
        ) : (
          <ol>
            <li><Copy text={script} label="Copy the script" /> It holds a private key, so do not share it.</li>
            <li>Open <a href="https://script.google.com/create" target="_blank" rel="noreferrer">a new Google script</a> while signed in to your own Gmail.{mail.length > 0 && <> If you already made one, open that one from <a href="https://script.google.com/home" target="_blank" rel="noreferrer">your Google scripts</a> instead and replace everything in it.</>}</li>
            <li>Delete what is there, paste, and save.</li>
            <li>Choose <b>setup</b> next to Run, then press Run. Google asks you to allow it. It warns that the app is not verified because you made it yourself: choose Advanced, then continue.</li>
            <li>Come back here. The first emails arrive within a few minutes, then every 15 minutes.</li>
          </ol>
        )}
      </section>
      <Messages {...{ state, api, run, demo }} />
      <HomeWidget />
      <section>
        <h2>People</h2>
        <p>{state.members.map((m) => m.name).join(' and ')} can open these books. Nobody else can sign up without an invite from one of you.</p>
        {!demo && (invite
          ? <><p>Send this link privately. It works once, for 3 days.</p><p className="code">{invite}</p><Copy text={invite} label="Copy the link" /></>
          : <button className="btn" onClick={() => run(async () => setInvite(`${location.origin}/#join-${await api.invite()}`))}>Invite someone</button>)}
      </section>
      <section>
        <h2>Accounts</h2>
        <p>New ones appear when an email mentions them. Give them names you know, and say who uses each card. When a supplementary card emails both of you, the purchase is counted once, for the person who uses it.</p>
        <ul className="accts">
          {state.accounts.filter((a) => a.kind !== 'cash').map((a) => (
            <li key={a.id}>
              <input aria-label={`Name of ${a.name}`} defaultValue={a.name} maxLength={40} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== a.name) void run(() => api.editAccount(a.id, { name: v }), 'Renamed'); }} />
              <select aria-label={`Kind of ${a.name}`} value={a.kind} onChange={(e) => run(() => api.editAccount(a.id, { kind: e.target.value as AccountKind }), 'Changed')}><option value="bank">Bank</option><option value="card">Credit card</option><option value="wallet">Mobile wallet</option></select>
              <select aria-label={`Who uses ${a.name}`} value={a.memberId ?? ''} onChange={(e) => run(() => api.editAccount(a.id, { memberId: e.target.value }), 'Changed')}>{!a.memberId && <option value="">Used by</option>}{state.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>Add a category</h2>
        <form className="row" onSubmit={async (e) => { e.preventDefault(); if (name.trim() && await run(() => api.addCategory(name.trim(), kind), 'Category added')) setName(''); }}>
          <input id="c-name" aria-label="Category name" placeholder="Pets" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          <select id="c-kind" aria-label="Spending or income" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="expense">Spending</option><option value="income">Income</option></select>
          <button className="btn">Add</button>
        </form>
      </section>
      {!demo && <section><h2>This device</h2><p>On iPhone, open this site in Safari, tap Share, then Add to Home Screen. On Android, use the Chrome menu, then Install app.</p><button className="btn" onClick={() => run(async () => { await api.signOut(); onSignedOut(); })}>Sign out</button></section>}
    </div>
  );
}
