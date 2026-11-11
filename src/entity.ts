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
    if (room.isRectWalkable(nx, top, w, h)) {
      left = nx;
    } else if (dx > 0) {
      left = Math.floor((nx + w) / s) * s - w;
    } else if (dx < 0) {
      left = Math.ceil(nx / s) * s;
    }

    const ny = top + dy;
    if (room.isRectWalkable(left, ny, w, h)) {
      top = ny;
    } else if (dy > 0) {
      top = Math.floor((ny + h) / s) * s - h;
    } else if (dy < 0) {
      top = Math.ceil(ny / s) * s;
    }

    this.x = left + w / 2;
    this.y = top + h / 2;
  }
}
