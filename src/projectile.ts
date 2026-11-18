import { Graphics } from "pixi.js";
import type { Facing } from "./constants";
import type { Room } from "./room";

export class Projectile {
  readonly view = new Graphics().rect(-1, -1, 2, 2).fill("#FFFFFF");
  private readonly dx: number;
  private readonly dy: number;

  constructor(
    public x: number,
    public y: number,
    facing: Facing,
  ) {
    const angle = (facing * Math.PI) / 2;
    this.dx = Math.round(Math.cos(angle)) * 2;
    this.dy = Math.round(Math.sin(angle)) * 2;
  }

  update(room: Room): boolean {
    const { pxWid, pxHei } = room.level;
    if (this.x < 0 || this.y < 0 || this.x >= pxWid || this.y >= pxHei) return true;

    const nx = this.x + this.dx;
    const ny = this.y + this.dy;
    if (!room.isWalkable(nx, ny)) {
      room.field.add(this.x, this.y, 0.05);
      return true;
    }
    this.x = nx;
    this.y = ny;
    return false;
  }

  render() {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
  }
}
