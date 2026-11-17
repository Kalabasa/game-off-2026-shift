import type { Room } from "./room";

export class Entity {
  constructor(
    public x: number,
    public y: number,
    readonly width: number,
    readonly height: number,
  ) {}

  move(room: Room, dx: number, dy: number) {
    let remaining = Math.hypot(dx, dy);
    if (!remaining) return;
    let direction = { x: dx / remaining, y: dy / remaining };

    for (let i = 0; i < 4 && remaining > 0.01; i++) {
      const startX = this.x;
      const startY = this.y;
      this.x += direction.x * remaining;
      this.y += direction.y * remaining;
      this.pushOutOfWalls(room);

      const movedX = this.x - startX;
      const movedY = this.y - startY;
      const moved = Math.hypot(movedX, movedY);
      if (moved > 0.01) {
        remaining -= moved;
        direction = { x: movedX / moved, y: movedY / moved };
        continue;
      }

      const turned = this.turnCorner(room, direction, remaining);
      if (!turned) return;
      remaining -= turned;
    }
  }

  protected canWalk(room: Room, x: number, y: number): boolean {
    return room.isWalkable(x, y);
  }

  private turnCorner(
    room: Room,
    direction: { x: number; y: number },
    distance: number,
  ): number {
    const s = room.tileSize;
    const forward =
      Math.abs(direction.x) >= Math.abs(direction.y)
        ? { x: Math.sign(direction.x), y: 0 }
        : { x: 0, y: Math.sign(direction.y) };
    const side = { x: Math.abs(forward.y), y: Math.abs(forward.x) };

    const tileCenter = room.getTileCenter(this.x, this.y);
    const sideOffset =
      (this.x - tileCenter.x) * side.x + (this.y - tileCenter.y) * side.y;
    const adjacentTileCenter = {
      x: tileCenter.x + side.x * Math.sign(sideOffset) * s,
      y: tileCenter.y + side.y * Math.sign(sideOffset) * s,
    };

    for (const laneCenter of [tileCenter, adjacentTileCenter]) {
      if (!this.canWalk(room, laneCenter.x, laneCenter.y)) continue;
      if (
        !this.canWalk(room, laneCenter.x + forward.x * s, laneCenter.y + forward.y * s)
      ) {
        continue;
      }

      const offsetX = (laneCenter.x - this.x) * side.x;
      const offsetY = (laneCenter.y - this.y) * side.y;
      const offset = Math.hypot(offsetX, offsetY);
      if (!offset) continue;

      const step = Math.min(distance, offset);
      this.x += (offsetX / offset) * step;
      this.y += (offsetY / offset) * step;
      this.pushOutOfWalls(room);
      return step;
    }
    return 0;
  }

  private pushOutOfWalls(room: Room) {
    const s = room.tileSize;
    const radius = Math.min(this.width, this.height) / 2;
    const tileCenters = room.getTileCentersInRect(
      this.x - radius,
      this.y - radius,
      radius * 2,
      radius * 2,
    );

    for (const tileCenter of tileCenters) {
      if (this.canWalk(room, tileCenter.x, tileCenter.y)) continue;

      const closestX = clamp(this.x, tileCenter.x - s / 2, tileCenter.x + s / 2);
      const closestY = clamp(this.y, tileCenter.y - s / 2, tileCenter.y + s / 2);
      const awayX = this.x - closestX;
      const awayY = this.y - closestY;
      const dist = Math.hypot(awayX, awayY);
      if (!dist || dist >= radius) continue;

      this.x = closestX + (awayX / dist) * radius;
      this.y = closestY + (awayY / dist) * radius;
    }
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
