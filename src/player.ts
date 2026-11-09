import { Graphics } from "pixi.js";
import { Entity } from "./entity";
import { getDirection } from "./input";
import type { Room } from "./room";

export const PLAYER_SIZE = 10;
export const PLAYER_SPEED = 1.3;

export class Player extends Entity {
  readonly view = new Graphics().rect(-PLAYER_SIZE / 2, -PLAYER_SIZE / 2, PLAYER_SIZE, PLAYER_SIZE).fill("#FFFFFF");

  constructor(x: number, y: number) {
    super(x, y, PLAYER_SIZE, PLAYER_SIZE);
  }

  update(room: Room) {
    const d = getDirection();
    this.move(room, d.x * PLAYER_SPEED, d.y * PLAYER_SPEED);
  }

  render() {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
  }
}
