// Builds the click-through demo as one page: the real screens over made-up data, with no server.
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const r = await build({ entryPoints: ['demo/main.tsx'], bundle: true, write: false, format: 'iife', jsx: 'automatic', minify: true, define: { 'process.env.NODE_ENV': '"production"' }, alias: { '@': '.' } });
const css = await readFile('app/globals.css', 'utf8');
await mkdir('demo/dist', { recursive: true });
await writeFile('demo/dist/index.html', `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Khata demo</title>
<meta name="claude:search" content="A click-through demo of a household income and spending tracker, laid out as an open red ledger. Shows money in and out by month, a form for adding expenses, entries that may be duplicates, and a month by month chart. All people and amounts are made up. Also called a budget app or expense tracker.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anek+Bangla:wght@100..800&display=swap">
<style>${css}</style></head><body><div id="root"><main class="loading"><p>Opening the demo</p></main></div>
<script>${r.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script></body></html>`);
