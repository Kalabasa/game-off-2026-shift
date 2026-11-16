import type { Graphics } from "pixi.js";
import type { Room } from "./room";

export function drawVision(g: Graphics, room: Room) {
  g.clear();
  const size = room.field.cellSize;
  const seen = new Set<string>();
  for (const enemy of room.enemies) {
    for (const { x, y } of enemy.getFov()) {
      const key = `${x},${y}`;
      if (seen.has(key)) continue;
      seen.add(key);
      g.rect(x - size / 2, y - size / 2, size, size).fill({ color: "#FFE060", alpha: 0.3 });
    }
  }
}
