/**
 * Shops and services that email their own receipts. A receipt and a card alert are paired on the brand,
 * so both have to be recognised: the receipt by who sent it, the alert by the name the bank prints.
 */
export interface Brand { key: string; name: string; re: RegExp; category: string }
const b = (key: string, name: string, re: RegExp, category: string): Brand => ({ key, name, re, category });

export const BRANDS: Brand[] = [
  b('pathao', 'Pathao Food', /pathao\s*food/i, 'eating'), // before plain Pathao: same company, so the same key
  b('pathao', 'Pathao', /pathao/i, 'transport'),
  b('uber', 'Uber', /\buber\b/i, 'transport'),
  b('obhai', 'Obhai', /\bobhai\b/i, 'transport'),
  b('foodpanda', 'Foodpanda', /food\s*panda/i, 'eating'),
  b('foodi', 'Foodi', /\bfoodi(?:e)?\b/i, 'eating'),
  b('daraz', 'Daraz', /\bdara[zj]\b/i, 'shopping'),
  b('othoba', 'Othoba', /\bothoba\b/i, 'shopping'), b('pickaboo', 'Pickaboo', /pickaboo/i, 'shopping'),
  b('chaldal', 'Chaldal', /chal\s*dal/i, 'groceries'),
  b('shwapno', 'Shwapno', /shwapno|swapno/i, 'groceries'),
  b('aarong', 'Aarong', /\baarong\b/i, 'shopping'),
  b('desco', 'DESCO', /\bdesco\b/i, 'utilities'), b('dpdc', 'DPDC', /\bdpdc\b/i, 'utilities'),
  b('wasa', 'WASA', /\bwasa\b/i, 'utilities'), b('titas', 'Titas Gas', /\btitas\b/i, 'utilities'),
  b('gp', 'Grameenphone', /grameenphone|\bGP\b/, 'phone'), b('robi', 'Robi', /\brobi\b/i, 'phone'), b('banglalink', 'Banglalink', /banglalink/i, 'phone'),
  b('netflix', 'Netflix', /netflix/i, 'fun'), b('spotify', 'Spotify', /spotify/i, 'fun'), b('google', 'Google', /\bgoogle\b/i, 'other'), b('apple', 'Apple', /\bapple\b/i, 'other'),
];
export const brandOf = (text: string) => BRANDS.find((x) => x.re.test(text)) ?? null;

/** Names a bank prints when a shop takes the money through someone else. They say nothing about which shop. */
export const GATEWAY = /ssl\s*commerz|sslcz|aamar\s*pay|shurjo\s*pay|port\s*wallet|\bportpos\b|2checkout/i;
