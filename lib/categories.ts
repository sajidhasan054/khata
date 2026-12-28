import type { Account, Category } from './types';

const e = (id: string, name: string): Category => ({ id, name, kind: 'expense' });
const i = (id: string, name: string): Category => ({ id, name, kind: 'income' });

export const DEFAULT_CATEGORIES: Category[] = [
  e('eating', 'Eating out'), e('groceries', 'Groceries'), e('transport', 'Transport'), e('staff', 'Household staff'),
  e('home', 'Rent and home'), e('utilities', 'Bills and utilities'), e('phone', 'Mobile and internet'),
  e('health', 'Health'), e('shopping', 'Shopping'), e('gold', 'Gold and jewellery'), e('education', 'Education'), e('family', 'Family support'),
  e('fun', 'Fun and travel'), e('giving', 'Gifts and giving'), e('fees', 'Bank fees and tax'), e('other', 'Other'),
  i('salary', 'Salary'), i('business', 'Business'), i('dividend', 'Dividends'), i('rent-in', 'Rent received'), i('interest', 'Interest and profit'), i('income-other', 'Other income'),
];

export const DEFAULT_ACCOUNTS: Account[] = [
  { id: 'cash', name: 'Cash', kind: 'cash', last4: null, memberId: null },
];

/** First guess at a category from the shop's name. A person's own past choice for the same shop wins. */
const HINTS: [RegExp, string][] = [
  [/desco|dpdc|wasa|titas|palli bidyut|electric|\bgas\b|water bill/i, 'utilities'],
  [/grameenphone|\bgp\b|robi|banglalink|airtel|teletalk|recharge|internet|broadband|link3|amber it/i, 'phone'],
  [/foodpanda|foodi|restaurant|cafe|coffee|kfc|pizza|burger|kitchen|bakery|kacchi|mc ?donald|steak ?house|\bbrew|sha?wa?rma|\bbowl\b|\bwok\b|\bsweets?\b|mistanna|mishti|ice crea|\bfoods?\b|\bchaap\b|italian|mexican|\bgrill|biriyani|biryani/i, 'eating'],
  [/shwapno|chaldal|meena bazar|agora|unimart|grocer|super ?shop|super ?(?:market|store)|bazar/i, 'groceries'],
  [/uber|pathao|obhai|metro ?rail|petrol|fuel|filling|cng|parking|toll/i, 'transport'],
  [/hospital|pharma|clinic|diagnostic|doctor|medic|lazz|dental|physio|wellness|laborator|\bdrug\b/i, 'health'],
  [/school|college|university|tuition|coursera|udemy/i, 'education'],
  [/netflix|spotify|youtube|cineplex|airlines|biman|hotel|resort|booking/i, 'fun'],
  [/\bjewe|\bgold(?:en)?\b/i, 'gold'],
  [/daraz|\bmr\.? ?d\.? ?i\.? ?y\b|aarong|apex|bata|yellow|amazon|fashion|garment/i, 'shopping'],
  [/openai|chatgpt|anthropic|microsoft|adobe/i, 'other'],
  [/\brent\b|service charge/i, 'home'],
  [/excise|annual fee|\bvat\b|sms (?:fee|charge)|maintenance (?:fee|charge)/i, 'fees'],
];

export const guessCategory = (text: string): string | null => HINTS.find(([re]) => re.test(text))?.[1] ?? null;

/** Other words people look for, so that "rickshaw" finds Transport. */
const WORDS: Record<string, string> = {
  eating: 'food restaurant lunch dinner breakfast snack coffee tea', groceries: 'food market bazar fish meat vegetables rice milk', transport: 'rickshaw bus cng taxi train fuel petrol uber pathao driver',
  staff: 'maid bua cook driver guard salary wages', home: 'house flat furniture repair', utilities: 'electricity gas water', phone: 'recharge data wifi broadband',
  health: 'doctor medicine pharmacy hospital test', shopping: 'clothes shoes gadget daraz', gold: 'ornaments necklace ring diamond silver', education: 'school college books course tuition', family: 'parents mother father brother sister',
  fun: 'movie hotel trip holiday netflix', giving: 'donation charity zakat eid birthday wedding', fees: 'vat charge interest', other: 'misc',
  salary: 'pay wages bonus', business: 'client freelance sales', interest: 'profit bank fdr dps savings', dividend: 'share stock fund return investment',
};
export const LOAN_WORDS = 'loan lend lent borrow repay repayment owe dhar';
export const INVEST_WORDS = 'investments stock share market dse brokerage mutual fund fdr dps deposit savings certificate sanchayapatra bond gold';

/** Whether a category's name, or a word people use for it, starts with what was typed. */
export const finds = (typed: string, name: string, id?: string) => {
  const words = `${name} ${(id && WORDS[id]) || ''}`.toLowerCase().split(/[^a-z0-9\u0980-\u09ff]+/);
  return typed.toLowerCase().split(/\s+/).filter(Boolean).every((q) => words.some((w) => w.startsWith(q) || (q.length > 3 && q === `${w}s`)));
};
