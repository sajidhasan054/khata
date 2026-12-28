const DHAKA = 6 * 3600_000; // no daylight saving
/** A moment as Dhaka's calendar date and clock time. */
export const dhaka = (d: Date | string | number = new Date()) => {
  const s = new Date(new Date(d).getTime() + DHAKA).toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
};
export const monthOf = (date: string) => date.slice(0, 7);
export const addMonths = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
export const addDays = (date: string, n: number) => new Date(Date.parse(date) + n * 86400_000).toISOString().slice(0, 10);
export const daysIn = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
export const dayGap = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400_000;
export const minuteGap = (a: string, b: string) => {
  const m = (t: string) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  return Math.abs(m(a) - m(b));
};
export const validDate = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
