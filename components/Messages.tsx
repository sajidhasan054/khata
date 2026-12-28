import { useEffect, useState } from 'react';
import type { Shared } from './App';
import { Copy } from './Setup';

/** What the Android app offers this page. Browsers do not have it. */
interface Phone { connect(key: string): void; stop(): void; settings(): void; status(): string }
interface Status { on: boolean; allowed: boolean; asked: boolean; waiting: number; error: '' | 'key' | 'offline' }
const phone = () => (typeof window === 'undefined' ? undefined : (window as { KhataPhone?: Phone }).KhataPhone);

/** Setup for reading bKash's own SMS: by the Android app, or by an automation someone makes on an iPhone. */
export function Messages({ state, api, run, demo }: Pick<Shared, 'state' | 'api' | 'run'> & { demo?: boolean }) {
  const [key, setKey] = useState('');
  const [status, setStatus] = useState<Status | null>(null);
  const [iphone, setIphone] = useState(false);
  useEffect(() => {
    const look = () => { const p = phone(); if (p) setStatus(JSON.parse(p.status()) as Status); };
    look();
    setIphone(/iPhone|iPad/.test(navigator.userAgent));
    window.addEventListener('khata-phone', look);
    return () => window.removeEventListener('khata-phone', look);
  }, []);
  const mine = state.messages.filter((m) => m.source === 'sms' && m.memberId === state.me);
  const unread = mine.filter((m) => m.outcome === 'unread').length;

  return (
    <section>
      <h2>Read my bKash messages</h2>
      <p>bKash sends an SMS for most payments. Your phone can pass each one on as it arrives. Only messages from bKash about a payment are sent, never codes or anyone else’s messages.</p>
      {mine.length > 0 && <p><b>{mine.length} bKash {mine.length === 1 ? 'message' : 'messages'} read.</b>{unread > 0 && ` ${unread} not understood.`}</p>}
      {demo ? <p>This part works once the app is online.</p> : status ? (
        status.on && status.allowed ? (
          <>
            <p role="status"><b>On.</b> {status.error === 'key' ? 'This phone’s connection was stopped. Turn it off and on again.' : status.waiting ? `${status.waiting} waiting to be sent. The phone keeps trying by itself.` : 'New bKash messages are added by themselves.'}</p>
            <button className="btn" onClick={() => run(async () => { phone()!.stop(); await api.phoneStop(); }, 'Turned off')}>Turn off</button>
          </>
        ) : status.on && status.asked ? (
          <>
            <p role="alert"><b>Android has not allowed it yet.</b> It holds back SMS from apps that are not from the Play Store until you say so:</p>
            <ol>
              <li>Press the button below. It opens Khata’s page in your phone’s settings.</li>
              <li>Tap the three dots at the top right, then <b>Allow restricted settings</b>.</li>
              <li>On the same page tap <b>Permissions</b>, then <b>SMS</b>, then <b>Allow</b>, and come back here.</li>
            </ol>
            <button className="btn main" onClick={() => phone()!.settings()}>Open settings</button>
          </>
        ) : <button className="btn main" onClick={() => run(async () => phone()!.connect(await api.phoneKey()))}>Turn on</button>
      ) : (
        <>
          <p><b>On Android,</b> open this page inside the Khata app and turn it on there.</p>
          <details open={iphone}>
            <summary>On an iPhone</summary>
            {!key ? <><p>Apple lets no app read SMS, but its own Shortcuts app can pass them on. It takes about five minutes, once.</p><button className="btn main" onClick={() => run(async () => setKey(await api.phoneKey()))}>Show me the steps</button></> : (
              <ol>
                <li>Open <b>Shortcuts</b>, then <b>Automation</b>, then <b>+</b>, and choose <b>Message</b>.</li>
                <li>Under <b>Message Contains</b> type <b>TrxID</b>. Choose <b>Run Immediately</b>, then Next, then <b>New Blank Automation</b>.</li>
                <li>Add the action <b>Get Contents of URL</b> and paste this address.<br /><Copy text={`${location.origin}/api/ingest`} label="Copy the address" /></li>
                <li>Open the action’s arrow. Set Method to <b>POST</b>. Under Headers add one called <b>Authorization</b> and paste this as its text. It is a private key, so do not share it.<br /><Copy text={`Bearer ${key}`} label="Copy the key" /></li>
                <li>Leave Request Body on <b>JSON</b>. Add a <b>Text</b> field called <b>text</b>, and for its value choose the variable <b>Shortcut Input</b>. Press Done.</li>
              </ol>
            )}
          </details>
        </>
      )}
      <p className="hint">Some payments send no SMS. Once a month, add your bKash statement under Add to pick those up. Nothing is counted twice.</p>
    </section>
  );
}
