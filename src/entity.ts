import type { Room } from "./room";

export class Entity {
  constructor(
    public x: number,
    public y: number,
    readonly width: number,
    readonly height: number,
  ) {}

  move(room: Room, dx: number, dy: number) {
    const s = room.gridSize;
    const { width: w, height: h } = this;
    let left = this.x - w / 2;
    let top = this.y - h / 2;

    const nx = left + dx;
    if (this.canWalkAt(room, nx, top)) {
      left = nx;
    } else if (dx > 0) {
      left = Math.floor((nx + w) / s) * s - w;
    } else if (dx < 0) {
      left = Math.ceil(nx / s) * s;
    }

    const ny = top + dy;
    if (this.canWalkAt(room, left, ny)) {
      top = ny;
    } else if (dy > 0) {
      top = Math.floor((ny + h) / s) * s - h;
    } else if (dy < 0) {
      top = Math.ceil(ny / s) * s;
    }

    this.x = left + w / 2;
    this.y = top + h / 2;
  }

  protected canWalk(room: Room, cx: number, cy: number): boolean {
    return room.isWalkable(cx, cy);
  }

  private canWalkAt(room: Room, left: number, top: number): boolean {
    return this.getCellsAt(room, left, top).every((c) => this.canWalk(room, c.cx, c.cy));
  }

  protected getCellsAt(room: Room, left: number, top: number) {
    const s = room.gridSize;
    const { width: w, height: h } = this;
    const cells: { cx: number; cy: number }[] = [];
    for (
      let cy = Math.floor(top / s);
      cy <= Math.floor((top + h - 1e-6) / s);
      cy++
    ) {
      for (
        let cx = Math.floor(left / s);
        cx <= Math.floor((left + w - 1e-6) / s);
        cx++
      ) {
        cells.push({ cx, cy });
      }
    }
    return cells;
  }
}
