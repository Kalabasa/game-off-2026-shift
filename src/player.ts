import { Container, Graphics, Sprite } from "pixi.js";
import { Tile } from "./constants";
import { Entity } from "./entity";
import { consumeDirectionPress, consumePress, getDirection } from "./input";
import { getTileTexture, type Room } from "./room";

export const PLAYER_SIZE = 10;
export const PLAYER_SPEED = 1.3;

export class Player extends Entity {
  readonly view = new Container();
  private readonly body = new Graphics().rect(-PLAYER_SIZE / 2, -PLAYER_SIZE / 2, PLAYER_SIZE, PLAYER_SIZE).fill("#FFFFFF");
  private readonly mimicSprite = new Sprite({ anchor: 0.5 });

  constructor(x: number, y: number) {
    super(x, y, PLAYER_SIZE, PLAYER_SIZE);
    this.view.addChild(this.body, this.mimicSprite);
  }

  private rememberedProp: Tile | undefined;
  private mimickedProp: Tile | undefined;

  update(room: Room) {
    const directionPressed = consumeDirectionPress();
    if (consumePress("mimic")) {
      this.pressMimic(room);
    } else if (directionPressed && this.isMimicking()) {
      this.stopMimic();
    }
    if (this.isMimicking()) return;
    const d = getDirection();
    this.move(room, d.x * PLAYER_SPEED, d.y * PLAYER_SPEED);
  }

  render() {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    this.body.visible = this.mimickedProp === undefined;
    this.mimicSprite.visible = this.mimickedProp !== undefined;
    if (this.mimickedProp !== undefined) this.mimicSprite.texture = getTileTexture(this.mimickedProp)!;
  }

  isMimicking() {
    return this.mimickedProp !== undefined;
  }

  getRememberedProp() {
    return this.rememberedProp;
  }

  private pressMimic(room: Room) {
    if (this.isMimicking()) {
      this.stopMimic();
    } else if (this.rememberedProp !== undefined) {
      this.mimickedProp = this.rememberedProp;
      this.rememberedProp = undefined;
      const center = room.getTileCenter(
        Math.floor(this.x / room.gridSize),
        Math.floor(this.y / room.gridSize),
      );
      this.x = center.x;
      this.y = center.y;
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
    this.mimickedProp = undefined;
  }
}
