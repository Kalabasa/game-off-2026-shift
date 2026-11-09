import type { Graphics } from "pixi.js";
import type { PotentialField } from "./potential";

export function drawVision(g: Graphics, field: PotentialField) {
  g.clear();
  field.forEachVisibleCell((x, y, size) => g.rect(x, y, size, size).fill({ color: "#FFE060", alpha: 0.3 }));
}
