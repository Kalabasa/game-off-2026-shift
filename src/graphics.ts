import type { FillInput, Graphics } from "pixi.js";

export function drawCircle(
  graphics: Graphics,
  x: number,
  y: number,
  radius: number,
  style: FillInput,
) {
  let dx = Math.round(radius);
  let dy = 0;
  let error = 1 - dx;
  while (dy <= dx) {
    for (const [px, py] of [
      [dx, dy],
      [dy, dx],
      [-dy, dx],
      [-dx, dy],
      [-dx, -dy],
      [-dy, -dx],
      [dy, -dx],
      [dx, -dy],
    ]) {
      graphics.rect(x + px, y + py, 1, 1);
    }

    dy++;
    if (error < 0) {
      error += 2 * dy + 1;
    } else {
      dx--;
      error += 2 * (dy - dx) + 1;
    }
  }
  graphics.fill(style);
}
