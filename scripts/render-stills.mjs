/**
 * Renders the workbench scene (src/scene/bench.ts) to transparent WebP files, one per phase plus
 * `goal` for the homepage hero: public/scene/{goal,f0…f8}.webp.
 * They are the fallback when WebGL is unavailable, and the pictures on phase pages and social cards.
 *
 *   npm run render:stills                     all of them
 *   npm run render:stills -- --out /tmp/x f5  only some, somewhere else
 *
 * Needs a Chromium that Playwright can start; set CHROMIUM_PATH to use a specific one.
 */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { build } from 'vite';

const SIZE = { w: 1120, h: 920 };
const args = process.argv.slice(2);
const at = args.indexOf('--out');
const out = resolve(at >= 0 ? args.splice(at, 2)[1] : 'public/scene');
const NAMES = ['goal', ...Array.from({ length: 9 }, (_, i) => `f${i}`)];
const names = args.length ? NAMES.filter((n) => args.includes(n)) : NAMES;

const bundle = await build({
  configFile: false,
  logLevel: 'error',
  build: { write: false, lib: { entry: 'src/scene/bench.ts', formats: ['iife'], name: 'BenchScene' } },
});
const code = (Array.isArray(bundle) ? bundle[0] : bundle).output[0].code;

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: SIZE.w, height: SIZE.h } });
page.on('pageerror', (e) => {
  throw e;
});
await page.setContent('<canvas></canvas>');
await page.addScriptTag({ content: code });
await page.evaluate(({ w, h }) => {
  const canvas = document.querySelector('canvas');
  // Twice the size, scaled down by sharp: smoother edges than antialiasing alone.
  window.bench = window.BenchScene.createBench(canvas, { still: true, pixelRatio: 2 });
  window.bench.resize(w, h);
}, SIZE);

mkdirSync(out, { recursive: true });
for (const name of names) {
  const url = await page.evaluate((stage) => {
    window.bench.setStage(stage);
    return document.querySelector('canvas').toDataURL('image/png');
  }, NAMES.indexOf(name) - 1);
  const file = join(out, `${name}.webp`);
  const info = await sharp(Buffer.from(url.split(',')[1], 'base64'))
    .resize(SIZE.w, SIZE.h)
    .webp({ quality: 84, alphaQuality: 90 })
    .toFile(file);
  console.log(`${file}  ${(info.size / 1024).toFixed(0)} KB`);
}
await browser.close();
