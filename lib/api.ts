import type { InvestmentEdit } from './invest';
import type { Edit } from './service';
import type { StatementRow } from './statement';
import type { AccountKind, Category, InvestmentFacts, NewEntry, Resolution, State } from './types';

/** What the screens need from wherever the books are kept. */
export interface Api {
  /** null when nothing changed since `version`. */
  load(version: number): Promise<State | null>;
  add(e: NewEntry): Promise<void>;
  edit(id: string, patch: Edit): Promise<void>;
  resolve(id: string, answer: Resolution): Promise<void>;
  addInvestment(id: string, facts: InvestmentFacts): Promise<void>;
  editInvestment(id: string, patch: InvestmentEdit): Promise<void>;
  /** Reads a card statement and shows what is in it. Nothing is saved. */
  readStatement(file: string, password: string): Promise<StatementRow[]>;
  addStatement(rows: StatementRow[], cardId: string | null): Promise<void>;
  /** Reads a bank SMS or email someone pasted. */
  paste(text: string): Promise<void>;
  addCategory(name: string, kind: Category['kind']): Promise<void>;
  addAccount(id: string, name: string, kind: AccountKind): Promise<void>;
  editAccount(id: string, patch: { name?: string; kind?: AccountKind; memberId?: string }): Promise<void>;
  /** Makes a new key for this person's Gmail importer. The two before it keep working, so a script in use does not stop. */
  gmailKey(): Promise<string>;
  /** Makes a key that lets one phone send its bKash messages. */
  phoneKey(): Promise<string>;
  phoneStop(): Promise<void>;
  invite(): Promise<string>;
  signOut(): Promise<void>;
}

export class SignedOut extends Error {}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/${path}`, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (r.status === 401) throw new SignedOut();
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? 'Something went wrong. Try again.');
  return data as T;
}

export const httpApi: Api = {
  load: async (v) => (await call<{ state: State | null }>(`state?since=${v}`)).state,
  add: (e) => call('add', e),
  edit: (id, patch) => call('edit', { id, patch }),
  resolve: (id, answer) => call('resolve', { id, answer }),
  addInvestment: (id, facts) => call('invest', { id, facts }),
  editInvestment: (id, patch) => call('invest', { id, patch }),
  readStatement: async (file, password) => ((await call('statement', { file, password })) as { rows: StatementRow[] }).rows,
  addStatement: (rows, cardId) => call('statement-add', { rows, cardId }),
  paste: (text) => call('paste', { text }),
  addCategory: (name, kind) => call('category', { name, kind }),
  addAccount: (id, name, kind) => call('account-add', { id, name, kind }),
  editAccount: (id, patch) => call('account', { id, patch }),
  gmailKey: async () => (await call<{ key: string }>('gmail-key', {})).key,
  phoneKey: async () => (await call<{ key: string }>('phone-key', {})).key,
  phoneStop: () => call('phone-stop', {}),
  invite: async () => (await call<{ code: string }>('invite', {})).code,
  signOut: () => call('sign-out', {}),
};
export const auth = {
  status: () => call<{ needsSetup: boolean; signedIn: boolean }>('status'),
  signIn: (email: string, password: string) => call('sign-in', { email, password }),
  join: (o: { name: string; email: string; password: string; code: string }) => call('join', o),
};
