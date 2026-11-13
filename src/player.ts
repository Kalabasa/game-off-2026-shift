import { Container, Sprite } from "pixi.js";
import { EntityName, Facing, TileTagName } from "./constants";
import { debugOverlay } from "./debug";
import { Entity } from "./entity";
import { getEntityTexture } from "./ldtk";
import { consumeDirectionPress, consumePress, getDirection, type Direction } from "./input";
import { calcDetectRadius, canMove } from "./mimic_rules";
import { Projectile } from "./projectile";
import { findTileIdWithFacing, getTileTexture, hasTileTag, type Room } from "./room";

export const PLAYER_SIZE = 10;
export const PLAYER_SPEED = 1.1;

export class Player extends Entity {
  readonly view = new Container();
  private readonly body = new Sprite({ texture: getEntityTexture(EntityName.Player), anchor: { x: 0.5, y: 0.75 } });
  private readonly mimicSprite = new Sprite({ anchor: 0.5 });

  constructor(x: number, y: number) {
    super(x, y, PLAYER_SIZE, PLAYER_SIZE);
    this.view.addChild(this.body, this.mimicSprite);
  }

  private rememberedMimicTarget: number | undefined;
  private mimicTarget: number | undefined;
  private cooldown = 0;
  private lastMovedFacing = Facing.East;

  update(room: Room) {
    if (this.cooldown > 0) this.cooldown--;
    const directionPressed = consumeDirectionPress();
    if (directionPressed) this.lastMovedFacing = getFacing(directionPressed);
    if (consumePress("mimic")) {
      this.pressMimic(room);
    } else if (directionPressed && this.mimicTarget !== undefined) {
      this.mimicTarget = findTileIdWithFacing(this.mimicTarget, this.lastMovedFacing);
      if (hasTileTag(this.mimicTarget, TileTagName.Launcher) && this.cooldown === 0) {
        room.projectiles.push(new Projectile(this.x, this.y, this.lastMovedFacing));
        this.cooldown = 120;
      }
    }
    if (this.mimicTarget !== undefined && !canMove(this.mimicTarget)) return;
    const d = getDirection();
    this.move(room, d.x * PLAYER_SPEED, d.y * PLAYER_SPEED);
  }

  render(room: Room) {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    this.body.visible = this.mimicTarget === undefined;
    this.mimicSprite.visible = this.mimicTarget !== undefined;
    if (this.mimicTarget !== undefined) {
      this.mimicSprite.texture = getTileTexture(this.mimicTarget);
      const radius = this.getDetectionRadius(room);
      debugOverlay.circle(this.x, this.y, radius * room.gridSize, {
        label: `detection radius ${radius}`,
        color: radius === 1 ? "#40FF40" : "#FF4040",
      });
    }
  }

  isMimicking() {
    return this.mimicTarget !== undefined;
  }

  getMimicTarget() {
    return this.mimicTarget;
  }

  getDetectionRadius(room: Room) {
    if (this.mimicTarget === undefined) return Infinity;
    return calcDetectRadius(
      room,
      Math.floor(this.x / room.gridSize),
      Math.floor(this.y / room.gridSize),
      this.mimicTarget,
    );
  }

  getRememberedMimicTarget() {
    return this.rememberedMimicTarget;
  }

  protected override canWalk(room: Room, cx: number, cy: number): boolean {
    if (this.mimicTarget === undefined || !hasTileTag(this.mimicTarget, TileTagName.Rat)) {
      return super.canWalk(room, cx, cy);
    }
    if (room.hasTag(cx, cy, TileTagName.RatTunnel)) return true;
    if (room.hasTag(cx, cy, TileTagName.RatTunnelExit)) {
      return this.getCellsAt(room, this.x - this.width / 2, this.y - this.height / 2).some(
        (c) => (c.cx === cx && c.cy === cy) || room.hasTag(c.cx, c.cy, TileTagName.RatTunnel),
      );
    }
    return super.canWalk(room, cx, cy);
  }

  private pressMimic(room: Room) {
    if (this.isMimicking()) {
      this.stopMimic();
    } else if (this.rememberedMimicTarget !== undefined) {
      this.mimicTarget = findTileIdWithFacing(this.rememberedMimicTarget, this.lastMovedFacing);
      const center = room.getTileCenter(
        Math.floor(this.x / room.gridSize),
        Math.floor(this.y / room.gridSize),
      );
      this.x = center.x;
      this.y = center.y;
    } else {
      this.rememberNearestMimicTarget(room);
    }
  }

  private rememberNearestMimicTarget(room: Room) {
    const s = room.gridSize;
    const tx = Math.floor(this.x / s);
    const ty = Math.floor(this.y / s);
    let nearestDistance = Infinity;
    for (let cy = ty - 1; cy <= ty + 1; cy++) {
      for (let cx = tx - 1; cx <= tx + 1; cx++) {
        if (!room.isMimicTarget(cx, cy)) continue;
        const center = room.getTileCenter(cx, cy);
        const distance = Math.hypot(center.x - this.x, center.y - this.y);
        if (distance <= s && distance < nearestDistance) {
          this.rememberedMimicTarget = findTileIdWithFacing(room.getTileIdAt(cx, cy), room.getFacingAt(cx, cy));
          nearestDistance = distance;
        }
      }
    }
  }

  private stopMimic() {
    this.mimicTarget = undefined;
  }
}

function getFacing(direction: Direction): Facing {
  return { right: Facing.East, down: Facing.South, left: Facing.West, up: Facing.North }[direction];
}
