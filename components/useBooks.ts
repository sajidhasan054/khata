import { useCallback, useEffect, useRef, useState } from 'react';
import { SignedOut, type Api } from '@/lib/api';
import { dhaka } from '@/lib/dates';
import { addEntry, applyChanges } from '@/lib/service';
import type { NewEntry, State } from '@/lib/types';

const BOX = 'khata-outbox';
const readBox = (): NewEntry[] => { try { return JSON.parse(localStorage.getItem(BOX) ?? '[]'); } catch { return []; } };
const writeBox = (b: NewEntry[]) => { try { localStorage.setItem(BOX, JSON.stringify(b)); } catch { /* private mode */ } };

/** Keeps this screen in step with the other person's. Entries made without signal wait on the phone and are sent later. */
export function useBooks(api: Api, onSignedOut: () => void) {
  const [state, setState] = useState<State | null>(null);
  const [waiting, setWaiting] = useState<NewEntry[]>([]);
  const [offline, setOffline] = useState(false);
  const version = useRef(0);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      for (const e of readBox()) {
        await api.add(e);
        writeBox(readBox().filter((x) => x.id !== e.id));
      }
      setWaiting(readBox());
      const next = await api.load(version.current);
      if (next) { version.current = next.version; setState(next); }
      setOffline(false);
    } catch (e) {
      setWaiting(readBox());
      if (e instanceof SignedOut) onSignedOut(); else setOffline(true);
    } finally { busy.current = false; }
  }, [api, onSignedOut]);

  useEffect(() => {
    void refresh();
    const tick = () => { if (document.visibilityState === 'visible') void refresh(); };
    const t = setInterval(tick, 20_000);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); window.removeEventListener('online', tick); };
  }, [refresh]);

  const add = useCallback(async (e: NewEntry) => {
    try { await api.add(e); } catch (err) {
      if (!(err instanceof TypeError)) throw err; // fetch throws TypeError only when there is no connection
      writeBox([...readBox(), e]);
    }
    await refresh();
  }, [api, refresh]);

  const shown = state && waiting.length
    ? waiting.reduce((s, e) => applyChanges(s, addEntry(s, e, s.me, new Date().toISOString())), state) : state;
  return { state: shown, waiting: waiting.length, offline, refresh, add, today: dhaka().date };
}
