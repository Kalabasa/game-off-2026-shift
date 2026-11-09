import { Graphics } from "pixi.js";
import type { Room } from "./room";

const SPEED = 40;

export class Enemy {
  readonly view: Graphics;

  constructor(
    public x: number,
    public y: number,
    readonly width: number,
    readonly height: number,
  ) {
    this.view = new Graphics().rect(0, 0, width, height).fill("#D04040");
    this.view.position.set(Math.round(x), Math.round(y));
  }

  update(dt: number, room: Room, targetX: number, targetY: number) {
    const dx = targetX - (this.x + this.width / 2);
    const dy = targetY - (this.y + this.height / 2);
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const step = SPEED * dt;
    ({ x: this.x, y: this.y } = room.move(this.x, this.y, this.width, this.height, (dx / len) * step, (dy / len) * step));
    this.view.position.set(Math.round(this.x), Math.round(this.y));
  }
}
