import { Graphics } from "pixi.js";
import { Entity } from "./entity";
import { consumePress, getDirection } from "./input";
import { PROP_COLOR, type Room } from "./room";

export const PLAYER_SIZE = 10;
export const PLAYER_SPEED = 1.3;

export class Player extends Entity {
  readonly view = new Graphics().rect(-PLAYER_SIZE / 2, -PLAYER_SIZE / 2, PLAYER_SIZE, PLAYER_SIZE).fill("#FFFFFF");

  constructor(x: number, y: number) {
    super(x, y, PLAYER_SIZE, PLAYER_SIZE);
  }

  disguised = false;

  update(room: Room) {
    if (consumePress("disguise")) this.disguised = !this.disguised;
    if (this.disguised) return;
    const d = getDirection();
    this.move(room, d.x * PLAYER_SPEED, d.y * PLAYER_SPEED);
  }

  render() {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    this.view.tint = this.disguised ? PROP_COLOR : "#FFFFFF";
  }
}
