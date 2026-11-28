export const MIN = 60_000;
export const BAR = 5 * MIN;

export const floorTo = (t: number, step: number) => Math.floor(t / step) * step;
