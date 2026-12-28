'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Api } from '@/lib/api';
import { unexplained } from '@/lib/ledger';
import { monthOf } from '@/lib/dates';
import type { Txn, TxnType } from '@/lib/types';
import { AddForm } from './AddForm';
import { Check, needsLook } from './Check';
import { EditDialog } from './EditDialog';
import { Entries } from './Entries';
import { Home } from './Home';
import { Invest } from './Invest';
import { Setup } from './Setup';
import { useBooks } from './useBooks';

const TABS = [['home', 'Overview'], ['entries', 'Entries'], ['add', 'Add'], ['invest', 'Invested'], ['check', 'To check'], ['setup', 'Setup']] as const;
type Tab = (typeof TABS)[number][0];
export interface EntryFilter { categoryId?: string; month?: string; statement?: boolean }

const ICON: Record<Tab, string> = {
  home: 'M4 5c3-1 5.500-1 8 1 2.500-2 5-2 8-1v13c-3-1-5.500-1-8 1-2.500-2-5-2-8-1zM12 6v13',
  entries: 'M5 6h14M5 12h14M5 18h9',
  add: 'M12 5v14M5 12h14',
  invest: 'M4 19h16M6 15l4-5 4 3 5-7M15 6h4v4',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  setup: 'M5 7h8m4 0h2M5 17h2m4 0h8M15 4.500v5M9 14.500v5',
};

export function App({ api, onSignedOut, demo }: { api: Api; onSignedOut: () => void; demo?: boolean }) {
  const { state, waiting, offline, refresh, add, today } = useBooks(api, onSignedOut);
  const [tab, setTab] = useState<Tab>('home');
  const [month, setMonth] = useState(monthOf(today));
  const [who, setWho] = useState<string | null>(null);
  const [filter, setFilter] = useState<EntryFilter>({});
  const [editing, setEditing] = useState<{ txn: Txn; as?: TxnType } | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);

  useEffect(() => {
    const read = () => { const h = location.hash.slice(1); setTab(TABS.some(([k]) => k === h) ? (h as Tab) : 'home'); };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 7000); return () => clearTimeout(t); }, [toast]);

  const go = useCallback((t: Tab, f: EntryFilter = {}) => { setFilter(f); setTab(t); location.hash = t; window.scrollTo(0, 0); }, []);
  const cash = useMemo(() => (state ? unexplained(state.txns, state.accounts) : new Map<string, number>()), [state]);

  /** Runs a change, refreshes, and says what happened either way. */
  const run = useCallback(async (work: () => Promise<unknown>, done?: string, undo?: () => Promise<unknown>) => {
    try {
      await work();
      await refresh();
      if (done) setToast({ text: done, undo: undo && (() => void run(undo, 'Put back')) });
      return true;
    } catch (e) {
      setToast({ text: e instanceof TypeError ? 'No connection. This change needs the internet.' : (e as Error).message });
      return false;
    }
  }, [refresh]);

  if (!state) return <main className="loading"><p>{offline ? 'No connection. Your books will open when you are back online.' : 'Opening your books'}</p></main>;
  const checks = needsLook(state).length;
  const shared = { state, api, run, today };

  return (
    <div className="app">
      <nav className="cloth" aria-label="Main">
        <p className="brand"><span lang="bn">খাতা</span> Khata</p>
        <ul>
          {TABS.map(([k, name]) => (
            <li key={k} className={k}>
              <a href={`#${k}`} aria-current={tab === k ? 'page' : undefined} onClick={(e) => { e.preventDefault(); go(k); }}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[k]} /></svg>
                <span>{name}</span>
                {k === 'check' && checks > 0 && <b className="count" aria-label={`${checks} waiting`}>{checks}</b>}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <main>
        {demo && <p className="notice">Demo with made-up people and amounts. Changes here stay in this tab.</p>}
        {(offline || waiting > 0) && <p className="notice" role="status">{waiting ? `${waiting} ${waiting === 1 ? 'entry is' : 'entries are'} saved on this phone and will be sent when you are online.` : 'No connection. Showing the last copy.'}</p>}
        {tab === 'home' && <Home {...shared} cash={cash} month={month} setMonth={setMonth} who={who} setWho={setWho} go={go} />}
        {tab === 'add' && <AddForm {...shared} statement={filter.statement} add={add} setToast={setToast} />}
        {tab === 'entries' && <Entries {...shared} filter={filter} onEdit={(txn) => setEditing({ txn })} cash={cash} />}
        {tab === 'invest' && <Invest {...shared} />}
        {tab === 'check' && <Check {...shared} onEdit={(txn, as) => setEditing({ txn, as })} />}
        {tab === 'setup' && <Setup {...shared} demo={demo} onSignedOut={onSignedOut} />}
      </main>
      {editing && <EditDialog key={editing.txn.id} {...editing} {...shared} close={() => setEditing(null)} />}
      <div className="toast" role="status" data-show={!!toast}>{toast && <><span>{toast.text}</span>{toast.undo && <button onClick={toast.undo}>Undo</button>}</>}</div>
    </div>
  );
}
export type Shared = { state: import('@/lib/types').State; api: Api; run: (w: () => Promise<unknown>, done?: string, undo?: () => Promise<unknown>) => Promise<boolean>; today: string };
