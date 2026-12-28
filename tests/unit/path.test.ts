import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOOP, PATH } from '~/data/path';
import { PHASES, PHASE_SLUGS } from '~/data/tools';

/** The homepage repeats facts from the phase pages: these tests fail when the two disagree. */
const LABELS = { en: { gate: 'Gate', time: 'Typical time' }, it: { gate: 'Gate', time: 'Tempo tipico' } };
const page = (locale: 'en' | 'it', slug: string) =>
  readFileSync(`src/content/docs/${locale === 'it' ? 'it/' : ''}${slug}.mdx`, 'utf8');
const row = (text: string, label: string) =>
  text.split('\n').find((l) => l.startsWith(`| **${label}** |`))!.split('|')[2];

for (const locale of ['en', 'it'] as const) {
  describe(`homepage path (${locale})`, () => {
    it('has one entry and one picture per phase', () => {
      expect(PATH[locale]).toHaveLength(PHASES.length);
      PHASES.forEach((_, n) => expect(existsSync(`public/scene/f${n}.webp`)).toBe(true));
      expect(existsSync('public/scene/goal.webp')).toBe(true);
    });

    PHASES.forEach((phase, n) => {
      it(`${phase} matches the gates and the times on its page`, () => {
        const text = page(locale, PHASE_SLUGS[phase]);
        const gates = [...row(text, LABELS[locale].gate).matchAll(/as="gate" n=\{(\d)\}/g)].map((m) => `G${m[1]}`);
        expect(PATH[locale][n].gate).toBe(gates.length ? gates.join(' + ') : null);
        const numbers = (s: string) => s.match(/\d+(?:–\d+)?/g) ?? [];
        expect(numbers(PATH[locale][n].time)).toEqual(numbers(row(text, LABELS[locale].time)));
      });
    });

    it('puts the loop gates on the steps whose titles name them', () => {
      LOOP[locale].forEach((step, i) => {
        const title = page(locale, `phases/f5/step-${i + 1}`).match(/^title: "(.*)"/m)![1];
        expect(title.match(/G\d/)?.[0]).toBe(step.gate ? `G${step.gate}` : undefined);
      });
    });
  });
}

it('assigns the loop steps to the same actors in both locales', () => {
  expect(LOOP.it.map((s) => [s.as, s.gate])).toEqual(LOOP.en.map((s) => [s.as, s.gate]));
});
