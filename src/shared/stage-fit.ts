// Stage fit (phase 2 Requirement 2, PRD01 D74): the store is designed at 1920x1080 (16:9) and scaled to the
// largest size that fits the window; the leftover space is empty bars. Pure, so it is property tested.
export const STAGE_WIDTH = 1920;
export const STAGE_HEIGHT = 1080;

export function stageScale(windowWidth: number, windowHeight: number): number {
  if (!(windowWidth > 0) || !(windowHeight > 0)) return 1;
  return Math.min(windowWidth / STAGE_WIDTH, windowHeight / STAGE_HEIGHT);
}
