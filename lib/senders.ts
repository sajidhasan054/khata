/** The only senders whose email is ever read. Anything else, spam and look-alike addresses included, is left out. */
interface Bank { key: string; name: string; domains: string[] }
const bank = (key: string, name: string, ...domains: string[]): Bank => ({ key, name, domains });

export const BANKS: Bank[] = [
  bank('brac', 'BRAC Bank', 'bracbank.com'), bank('mtb', 'MTB', 'mutualtrustbank.com'), bank('sc', 'Standard Chartered', 'sc.com'),
  bank('city', 'City Bank', 'citybankplc.com', 'thecitybank.com'), // one bank, two addresses
  bank('ebl', 'EBL', 'ebl.com.bd', 'ebl-bd.com'), bank('dbbl', 'Dutch-Bangla Bank', 'dutchbanglabank.com'), bank('prime', 'Prime Bank', 'primebank.com.bd'),
  bank('islami', 'Islami Bank', 'islamibankbd.com'), bank('dhaka', 'Dhaka Bank', 'dhakabankltd.com'), bank('asia', 'Bank Asia', 'bankasia-bd.com'), bank('ucb', 'UCB', 'ucb.com.bd'),
  bank('bkash', 'bKash', 'bkash.com'), bank('nagad', 'Nagad', 'nagad.com.bd'), bank('upay', 'Upay', 'upaybd.com'),
];
export const SHOPS = ['sslcommerz.com', 'uber.com', 'pathao.com', 'foodpanda.com.bd', 'foodibd.com', 'daraz.com.bd', 'othoba.com', 'pickaboo.com', 'chaldal.com', 'shwapno.com', 'aarong.com',
  'desco.gov.bd', 'desco.org.bd', 'dpdc.gov.bd', 'dpdc.org.bd', 'dwasa.org.bd', 'titasgas.org.bd', 'grameenphone.com', 'robi.com.bd', 'banglalink.net'];
export const INVESTING = ['edgeamc.app', 'vipbamc.com', 'citybrokerageltd.com', 'idlc.com', 'ifarmer.asia'];
/** Codes and offers from senders that are otherwise trusted. */
export const NEVER = ['uber@uber.com', 'card@mutualtrustbank.com', 'communication@mutualtrustbank.com', 'promotions@citybankplc.com', 'citytouchpromotion@thecitybank.com', '3dsecure@thecitybank.com'];

/** The real address. The name in front of it can say anything, so it is never looked at. */
export const addressOf = (sender: string) => (sender.match(/<([^<>]*)>\s*$/)?.[1] ?? sender).trim().toLowerCase();
const within = (sender: string, domains: string[]) => {
  const host = addressOf(sender).match(/^[^\s@]+@([a-z0-9.-]+)$/)?.[1] ?? '';
  return domains.some((d) => host === d || host.endsWith(`.${d}`));
};
export const bankOf = (sender: string) => BANKS.find((b) => within(sender, b.domains)) ?? null;
export const isInvesting = (sender: string) => within(sender, INVESTING);
/** `.example` can never belong to anyone. The demo and the tests send from it. */
export const trusted = (sender: string) => !NEVER.includes(addressOf(sender)) && (!!bankOf(sender) || within(sender, SHOPS) || isInvesting(sender) || /\.example$/.test(addressOf(sender)));
