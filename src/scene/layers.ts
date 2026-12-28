/** The layers every vertical slice cuts through, top to bottom. Kept apart from the scene so that
 *  pages can use the names without importing three.js. */
export const LAYERS = ['interface', 'logic', 'data', 'tests'] as const;
export type Layer = (typeof LAYERS)[number];
