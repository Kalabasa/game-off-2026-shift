import { Graphics } from "pixi.js";
import { getDirection } from "./input";
import type { Room } from "./room";

export const PLAYER_SIZE = 10;
const SPEED = 80;

export class Player {
  readonly view = new Graphics().rect(0, 0, PLAYER_SIZE, PLAYER_SIZE).fill("#FFFFFF");

  constructor(
    public x: number,
    public y: number,
  ) {}

  update(dt: number, room: Room) {
    const d = getDirection();
    ({ x: this.x, y: this.y } = room.move(this.x, this.y, PLAYER_SIZE, PLAYER_SIZE, d.x * SPEED * dt, d.y * SPEED * dt));
  }
}
