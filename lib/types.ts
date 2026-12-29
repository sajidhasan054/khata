/** Money is always a whole number of poisha (1/100 taka), so sums never drift. */
export type TxnType =
  | 'expense'
  | 'refund' // money back: lowers spending in its category
  | 'income'
  | 'cash_withdrawal' // bank -> shared cash in hand, not spending
  | 'card_payment' // paying the card bill: the purchases were already counted
  | 'transfer' // between the household's own accounts
  | 'investment' // put into shares, a fund or a deposit: still ours, so not spending
  | 'loan_out' // money to a person: lent, or a loan of ours paid back. Not spending
  | 'loan_in'; // money from a person: a loan paid back, or borrowed. Not income

export type Status =
  | 'counted'
  | 'review' // held out of every total until a person decides
  | 'ignored';

export type Source = 'manual' | 'email' | 'sms' | 'statement';
export type AccountKind = 'bank' | 'card' | 'wallet' | 'cash';

export interface Member { id: string; name: string }
export interface Account { id: string; name: string; kind: AccountKind; last4: string | null; memberId: string | null; /** Which bank it is at, so two banks' accounts with the same ending stay apart. */ bank?: string | null }
export interface Category { id: string; name: string; kind: 'expense' | 'income' }

export interface Txn {
  id: string;
  date: string; // YYYY-MM-DD, Dhaka
  time: string | null; // HH:MM
  amount: number;
  type: TxnType;
  categoryId: string | null;
  accountId: string | null;
  memberId: string;
  merchant: string;
  note: string;
  ref: string | null;
  source: Source;
  status: Status;
  /** Why it is in review. */
  reason: 'duplicate' | 'transfer' | 'currency' | 'unsure' | null;
  /** The entry it looks like. */
  matchId: string | null;
  /** What we have seen for it. A payment can have one alert and one receipt; a second of either is another payment. */
  bank: boolean;
  receipt: boolean;
  brand: string | null;
  /** Whose mailboxes reported it. Both do for a supplementary card. */
  seenBy: string[];
  /** When the first email about it arrived. */
  arrived: string | null;
  createdAt: string;
  /** On a card bill payment: the last digits of the card it paid. */
  card?: string | null;
  /** The row of a card statement this entry stands for, so that a statement added twice counts once. */
  line?: string;
  /** What the bank or shop said, for each detail a person has since changed. Later mail is compared with this, and never undoes the change. */
  was?: Partial<Pick<Txn, Editable>>;
  /** A person removed it. The next statement must not bring it back. */
  gone?: boolean;
}
export type Editable = 'date' | 'amount' | 'type' | 'categoryId' | 'accountId' | 'memberId' | 'merchant' | 'note' | 'card';

export interface Message {
  id: string;
  memberId: string;
  externalId: string;
  source: 'email' | 'sms';
  sender: string;
  subject: string;
  snippet: string;
  receivedAt: string;
  outcome: 'added' | 'review' | 'merged' | 'invested' | 'skipped' | 'unread';
  txnId: string | null;
  /** Which version of the reader read it. Mail an older one could not use is read again when it is sent again. */
  reader?: number;
}

export interface State {
  version: number;
  me: string;
  members: Member[];
  accounts: Account[];
  categories: Category[];
  txns: Txn[];
  messages: Message[];
  investments: Investment[];
}

export interface IncomingMessage {
  externalId: string;
  source: 'email' | 'sms';
  sender: string;
  subject: string;
  body: string;
  receivedAt: string; // ISO
  /** The attached statement, as lines of text. */
  statement?: string;
}

export type InvestmentKind = 'fdr' | 'dps' | 'certificate' | 'stocks' | 'fund' | 'bond' | 'gold' | 'farm' | 'other';
export interface Holding { name: string; units: number; cost: number; value: number }

/** What a person can fill in. Empty means nobody has said. */
export interface InvestmentFacts {
  kind: InvestmentKind;
  name: string;
  memberId: string;
  amount: number | null; // put in, in poisha
  monthly: number | null; // paid in every month, in poisha
  rate: number | null; // percent
  rateOver: 'year' | 'total'; // a farm pays its percentage once, over the whole term
  start: string | null;
  months: number | null; // length of one term
  end: string | null;
  autoRenew: boolean | null;
  value: number | null; // worth, as last reported
  hold: number | null; // part the bank has blocked. Still theirs
  last4: string | null;
  note: string;
  units?: number | null;
}

export interface Investment extends InvestmentFacts {
  id: string;
  key: string | null; // how its own emails recognise it
  endAmount: number | null; // what the bank says it will pay at the end
  asOf: string | null; // the day of `value`
  units: number | null;
  holdings: Holding[] | null;
  closed: string | null;
  removed: boolean;
  /** Fields a person typed. Email never changes those. */
  own: string[];
  /** How its emails know it, once a person has changed one of these. */
  was?: Partial<Pick<InvestmentFacts, 'memberId' | 'kind' | 'name' | 'last4'>>;
  source: 'manual' | 'email';
  createdAt: string;
}

export interface NewEntry {
  id: string; // made on the phone, so a retry can never add it twice
  date: string;
  amount: number;
  type: TxnType;
  categoryId: string | null;
  accountId: string | null;
  merchant: string;
  note: string;
}

export type Resolution = 'same' | 'different' | 'transfer' | 'ignore';
