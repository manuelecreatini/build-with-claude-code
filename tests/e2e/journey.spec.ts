import { expect, test, type Page } from '@playwright/test';

/** The 3D workbench on the homepage, and everything that must still work without it. */
const root = (page: Page) => page.locator('[data-journey]');
const readPhase = (page: Page, n: number) =>
  page.locator(`#path-${n}`).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));

/** Test browsers draw WebGL on the CPU, which the page refuses on purpose: lift that for the live tests. */
const allowSoftwareWebGL = (page: Page) =>
  page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, attrs?: object) {
      return original.call(this, type as 'webgl2', { ...attrs, failIfMajorPerformanceCaveat: false });
    } as typeof original;
  });

test('the bench runs live and follows the phase being read', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await allowSoftwareWebGL(page);
  await page.goto('/');
  await expect(root(page)).toHaveAttribute('data-scene', 'live', { timeout: 15_000 });
  for (const n of [4, 0]) {
    await readPhase(page, n);
    await expect(page.locator(`#path-${n}`)).toHaveAttribute('data-active', '');
    await expect(page.locator('.bcc-stage__rail a[aria-current="step"]')).toHaveAttribute('href', `#path-${n}`);
  }
  expect(errors).toEqual([]);
});

test('layer names show while the product is a set of slices', async ({ page }) => {
  await allowSoftwareWebGL(page);
  await page.goto('/it/');
  await expect(root(page)).toHaveAttribute('data-scene', 'live', { timeout: 15_000 });
  const label = page.locator('.bcc-stage__label[data-layer="logic"]');
  await expect(label).toBeHidden();
  await readPhase(page, 4);
  await expect(label).toBeVisible();
  await expect(label).toHaveText('Logica');
});

test('pictures take over when WebGL is not available', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/');
  await expect(root(page)).toHaveAttribute('data-scene', 'pictures', { timeout: 15_000 });
  await readPhase(page, 5);
  const img = page.locator('.bcc-stage__view img');
  await expect(img).toHaveAttribute('src', '/scene/f5.webp');
  await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1120);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('the path is a list of nine links with a picture', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.bcc-stage__view img')).toBeVisible();
    await expect(page.locator('.bcc-path__open')).toHaveCount(9);
    await expect(page.locator('.bcc-path__open').first()).toHaveAttribute('href', '/phases/f0-setup/');
  });
});

test('reduced motion keeps the bench but jumps between phases', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await allowSoftwareWebGL(page);
  await page.goto('/');
  await expect(root(page)).toHaveAttribute('data-scene', 'live', { timeout: 15_000 });
  await readPhase(page, 4);
  const label = page.locator('.bcc-stage__label[data-layer="data"]');
  await expect(label).toBeVisible();
  // Nothing animates: the label is already where it will stay.
  const before = await label.getAttribute('style');
  await page.waitForTimeout(400);
  expect(await label.getAttribute('style')).toBe(before);
});

test('three.js is only loaded on the homepage', async ({ page }) => {
  const scripts: string[] = [];
  page.on('request', (r) => r.resourceType() === 'script' && scripts.push(r.url()));
  await page.goto('/phases/f5-build-loop/');
  await page.waitForLoadState('networkidle');
  expect(scripts.filter((s) => /\/bench\./.test(s))).toEqual([]);
  await expect(page.locator('.bcc-phasehead__scene')).toHaveAttribute('src', '/scene/f5.webp');
});
