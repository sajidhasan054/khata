'use client';
import { useCallback, useEffect, useState } from 'react';
import { auth, httpApi } from '@/lib/api';
import { App } from './App';

export function Gate() {
  const [view, setView] = useState<'loading' | 'in' | 'sign-in' | 'join' | 'first' | 'down'>('loading');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const out = useCallback(() => setView('sign-in'), []);

  useEffect(() => {
    const invite = location.hash.match(/^#join-(.+)/)?.[1];
    auth.status().then((s) => {
      if (s.signedIn) setView('in');
      else if (s.needsSetup) setView('first');
      else if (invite) { setCode(invite); setView('join'); } else setView('sign-in');
    }, () => setView(navigator.onLine ? 'down' : 'in'));
    if ('serviceWorker' in navigator && location.protocol === 'https:') void navigator.serviceWorker.register('/sw.js');
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const g = (k: string) => String(f.get(k) ?? '');
    setBusy(true);
    setError('');
    try {
      if (view === 'sign-in') await auth.signIn(g('email'), g('password'));
      else await auth.join({ name: g('name'), email: g('email'), password: g('password'), code: code || g('code') });
      history.replaceState(null, '', '/');
      setView('in');
    } catch (err) { setError(err instanceof TypeError ? 'No connection. Try again when you are online.' : (err as Error).message); } finally { setBusy(false); }
  }

  if (view === 'in') return <App api={httpApi} onSignedOut={out} />;
  if (view === 'loading') return <main className="loading"><p>Opening your books</p></main>;
  if (view === 'down') return <main className="loading"><p>The app cannot reach its database right now. Try again in a minute.</p></main>;
  const joining = view !== 'sign-in';
  return (
    <main className="gate">
      <div className="cover"><p lang="bn">খাতা</p><p>Khata</p></div>
      <form onSubmit={submit}>
        <h1>{view === 'first' ? 'Set up your books' : joining ? 'Join the family books' : 'Sign in'}</h1>
        {view === 'first' && !code && <label><span>Setup code</span><input name="code" id="code" required autoComplete="off" /></label>}
        {joining && <label><span>Your first name</span><input name="name" id="name" required maxLength={40} autoComplete="given-name" /></label>}
        <label><span>Email</span><input name="email" id="email" type="email" required autoComplete="username" /></label>
        <label><span>Password</span><input name="password" id="password" type="password" required minLength={joining ? 10 : undefined} autoComplete={joining ? 'new-password' : 'current-password'} />{joining && <small>At least 10 characters</small>}</label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn main" disabled={busy}>{joining ? 'Create my login' : 'Sign in'}</button>
      </form>
    </main>
  );
}
