// Draws the app icon: a red cloth ledger with a stitched spine. Run once: node demo/icons.mjs
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.PW ?? import.meta.url)('playwright');
const b = await chromium.launch();
for (const [f, n] of [['icon-192', 192], ['icon-512', 512], ['apple-icon', 180]]) {
  const p = await b.newPage({ viewport: { width: n, height: n } });
  await p.setContent(`<body style="margin:0"><svg width="${n}" height="${n}" viewBox="0 0 100 100"><rect width="100" height="100" fill="#9e1b32"/><path d="M22 30c10-4 20-3 28 3 8-6 18-7 28-3v42c-10-4-20-3-28 3-8-6-18-7-28-3z" fill="#fff"/><path d="M50 33v42" stroke="#9e1b32" stroke-width="3"/><path d="M29 42c5-1.500 10-1 14 1M29 51c5-1.500 10-1 14 1M57 43c4-2 9-2.500 14-1M57 52c4-2 9-2.500 14-1M57 61c4-2 9-2.500 14-1" stroke="#9e1b32" stroke-width="3" fill="none" stroke-linecap="round"/></svg></body>`);
  await p.screenshot({ path: `public/${f}.png` });
}
await b.close();
