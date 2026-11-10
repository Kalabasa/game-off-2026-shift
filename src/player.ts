import { Graphics } from "pixi.js";
import { Entity } from "./entity";
import { consumeDirectionPress, consumePress, getDirection } from "./input";
import { getTileColor, type Room } from "./room";

export const PLAYER_SIZE = 10;
export const PLAYER_SPEED = 1.3;

export class Player extends Entity {
  readonly view = new Graphics().rect(-PLAYER_SIZE / 2, -PLAYER_SIZE / 2, PLAYER_SIZE, PLAYER_SIZE).fill("#FFFFFF");

  constructor(x: number, y: number) {
    super(x, y, PLAYER_SIZE, PLAYER_SIZE);
  }

  private rememberedProp: number | undefined;
  private mimicking = false;

  update(room: Room) {
    const directionPressed = consumeDirectionPress();
    if (consumePress("mimic")) {
      this.pressMimic(room);
    } else if (directionPressed && this.mimicking) {
      this.stopMimic();
    }
    if (this.mimicking) return;
    const d = getDirection();
    this.move(room, d.x * PLAYER_SPEED, d.y * PLAYER_SPEED);
  }

  render() {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    this.view.tint = this.mimicking ? getTileColor(this.rememberedProp!) : "#FFFFFF";
  }

  isMimicking() {
    return this.mimicking;
  }

  getRememberedProp() {
    return this.rememberedProp;
  }

  private pressMimic(room: Room) {
    if (this.mimicking) {
      this.stopMimic();
    } else if (this.rememberedProp !== undefined) {
      this.mimicking = true;
    } else {
      this.rememberNearestProp(room);
    }
  }

  private rememberNearestProp(room: Room) {
    const s = room.gridSize;
    const tx = Math.floor(this.x / s);
    const ty = Math.floor(this.y / s);
    let nearestDistance = Infinity;
    for (let cy = ty - 1; cy <= ty + 1; cy++) {
      for (let cx = tx - 1; cx <= tx + 1; cx++) {
        if (!room.isProp(cx, cy)) continue;
        const center = room.getTileCenter(cx, cy);
        const distance = Math.hypot(center.x - this.x, center.y - this.y);
        if (distance <= s && distance < nearestDistance) {
          this.rememberedProp = room.getTileAt(cx, cy);
          nearestDistance = distance;
        }
      }
    }
  }

  private stopMimic() {
    this.mimicking = false;
    this.rememberedProp = undefined;
  }
}
