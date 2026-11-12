import type { Facing } from "./constants";
import type { Room } from "./room";

export class Projectile {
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
    const nx = this.x + this.dx;
    const ny = this.y + this.dy;
    if (
      !room.isWalkable(
        Math.floor(nx / room.gridSize),
        Math.floor(ny / room.gridSize),
      )
    ) {
      room.field.addValue(this.x, this.y, 0.05);
      return true;
    }
    this.x = nx;
    this.y = ny;
    return false;
  }
}
