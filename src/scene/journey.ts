/**
 * Drives the homepage workbench: whichever phase is being read decides the stage.
 * three.js (its own chunk) is fetched only once the page is idle. When it cannot run (no
 * graphics card, data saver, a lost context) the pre-rendered pictures in public/scene/ take over, so the story
 * works the same way without it. `data-scene` on the root says which one is showing.
 */
import type { Bench, Stage } from './bench';

const still = (stage: number) => `/scene/${stage < 0 ? 'goal' : `f${stage}`}.webp`;

export function startJourney(root: HTMLElement) {
  const view = root.querySelector<HTMLElement>('.bcc-stage__view')!;
  const canvas = view.querySelector('canvas')!;
  const img = view.querySelector('img')!;
  const labels = new Map([...view.querySelectorAll<HTMLElement>('[data-layer]')].map((l) => [l.dataset.layer!, l]));
  const steps = [...root.querySelectorAll<HTMLElement>('[data-stage]')];
  const rail = [...root.querySelectorAll<HTMLAnchorElement>('.bcc-stage__rail a')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let stage: Stage = -1;
  let bench: Bench | undefined;
  let pictures = false; // true once the pictures have to do the work

  const show = (next: Stage) => {
    if (next === stage) return;
    stage = next;
    steps.forEach((s) => s.toggleAttribute('data-active', Number(s.dataset.stage) === stage));
    rail.forEach((a, i) => (i === stage ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
    if (bench) bench.setStage(stage);
    else if (pictures) img.src = still(stage);
  };

  // The step crossing a line a little below the middle of the screen is the one being read.
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) show(Number((e.target as HTMLElement).dataset.stage) as Stage);
    },
    { rootMargin: '-58% 0px -42% 0px' },
  );
  steps.forEach((s) => io.observe(s));

  const usePictures = () => {
    bench?.dispose();
    bench = undefined;
    pictures = true;
    root.dataset.scene = 'pictures';
    labels.forEach((l) => (l.hidden = true));
    img.src = still(stage);
  };

  const start = async () => {
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saveData) return usePictures();
    try {
      const { createBench } = await import('./bench');
      bench = createBench(canvas, {
        still: reduced.matches,
        requireGpu: true,
        onLabels: (at) =>
          labels.forEach((el, layer) => {
            el.hidden = !at;
            if (at) {
              const { x, y } = at[layer as keyof typeof at];
              el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateY(-50%)`;
            }
          }),
      });
    } catch {
      return usePictures();
    }
    canvas.addEventListener('webglcontextlost', usePictures, { once: true });
    new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      if (width && height) bench?.resize(width, height);
    }).observe(view);
    bench.resize(view.clientWidth, view.clientHeight);
    bench.setStage(stage);
    root.dataset.scene = 'live';
    if (matchMedia('(hover: hover)').matches)
      root.addEventListener('pointermove', (e) =>
        bench?.point((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1),
      );
  };

  const idle = window.requestIdleCallback ?? ((f: () => void) => setTimeout(f, 200));
  const whenLoaded = () => idle(() => void start());
  if (document.readyState === 'complete') whenLoaded();
  else addEventListener('load', whenLoaded, { once: true });
}
