import { Container, Graphics, Sprite } from "pixi.js";
import { Facing, Tile } from "./constants";
import { debugOverlay } from "./debug";
import { Entity } from "./entity";
import { consumeDirectionPress, consumePress, getDirection, type Direction } from "./input";
import { calcDetectRadius } from "./prop_rules";
import { drawArrow, getTileTexture, type Room } from "./room";

export const PLAYER_SIZE = 10;
export const PLAYER_SPEED = 1.3;

export class Player extends Entity {
  readonly view = new Container();
  private readonly body = new Graphics().rect(-PLAYER_SIZE / 2, -PLAYER_SIZE / 2, PLAYER_SIZE, PLAYER_SIZE).fill("#FFFFFF");
  private readonly mimicSprite = new Sprite({ anchor: 0.5 });
  private readonly mimicArrow = new Graphics();

  constructor(x: number, y: number) {
    super(x, y, PLAYER_SIZE, PLAYER_SIZE);
    this.view.addChild(this.body, this.mimicSprite, this.mimicArrow);
  }

  private rememberedProp: { tile: Tile; facing: Facing } | undefined;
  private mimickedProp: { tile: Tile; facing: Facing } | undefined;

  update(room: Room) {
    const directionPressed = consumeDirectionPress();
    if (consumePress("mimic")) {
      this.pressMimic(room);
    } else if (directionPressed && this.mimickedProp) {
      this.mimickedProp.facing = getFacing(directionPressed);
    }
    if (this.isMimicking()) return;
    const d = getDirection();
    this.move(room, d.x * PLAYER_SPEED, d.y * PLAYER_SPEED);
  }

  render(room: Room) {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    this.body.visible = this.mimickedProp === undefined;
    this.mimicSprite.visible = this.mimickedProp !== undefined;
    this.mimicArrow.clear();
    if (this.mimickedProp !== undefined) {
      this.mimicSprite.texture = getTileTexture(this.mimickedProp.tile)!;
      drawArrow(this.mimicArrow, 0, 0, this.mimickedProp.facing);
      const radius = this.getDetectionRadius(room);
      debugOverlay.circle(this.x, this.y, radius * room.gridSize, {
        label: `detection radius ${radius}`,
        color: radius === 1 ? "#40FF40" : "#FF4040",
      });
    }
  }

  isMimicking() {
    return this.mimickedProp !== undefined;
  }

  getDetectionRadius(room: Room) {
    if (this.mimickedProp === undefined) return Infinity;
    return calcDetectRadius(
      room,
      Math.floor(this.x / room.gridSize),
      Math.floor(this.y / room.gridSize),
      this.mimickedProp.tile,
      this.mimickedProp.facing,
    );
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
          this.rememberedProp = { tile: room.getTileAt(cx, cy), facing: room.getFacingAt(cx, cy) };
          nearestDistance = distance;
        }
      }
    }
  }

  private stopMimic() {
    this.mimickedProp = undefined;
  }
}

function getFacing(direction: Direction): Facing {
  return { right: Facing.East, down: Facing.South, left: Facing.West, up: Facing.North }[direction];
}
