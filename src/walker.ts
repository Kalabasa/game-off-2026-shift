import type { Sound } from "@pixi/sound";
import type { Spritesheet } from "pixi.js";
import { findLoopedFrameAt, getTagFrames } from "./animation";
import { FPS } from "./constants";
import type { Room } from "./room";
import { playSound } from "./sound";

export abstract class Walker {
  protected abstract readonly dampenFactor: number;
  protected abstract readonly moveFactor: number;
  protected abstract readonly mass: number;
  abstract readonly radius: number;
  private velocity = { x: 0, y: 0 };
  protected isWalking = false;
  private walkDistance = 0;
  private lastWalkFrameIndex = 0;

  constructor(
    public x: number,
    public y: number,
  ) {}

  update(room: Room) {
    this.x += this.velocity.x;
    this.y += this.velocity.y;
    this.resolveWalkerCollisions(room);
    this.resolveWallCollisions(room);

    this.velocity.x *= this.dampenFactor;
    this.velocity.y *= this.dampenFactor;
  }

  onTileChange() {}

  move(dx: number, dy: number) {
    const convergenceRatio =
      (1 - this.dampenFactor + this.dampenFactor * this.moveFactor) /
      this.moveFactor;
    this.velocity.x +=
      (dx * convergenceRatio - this.velocity.x) * this.moveFactor;
    this.velocity.y +=
      (dy * convergenceRatio - this.velocity.y) * this.moveFactor;

    const distance = Math.hypot(dx, dy);
    if (!distance) return;
    this.isWalking = true;
    this.walkDistance += distance;
  }

  addVelocityForDistance(dx: number, dy: number) {
    this.velocity.x += dx * (1 - this.dampenFactor);
    this.velocity.y += dy * (1 - this.dampenFactor);
  }

  protected updateWalk(
    sheet: Spritesheet,
    tagName: string,
    speed: number,
    footstepSounds: Sound[],
  ) {
    const walkFrames = getTagFrames(sheet, tagName);
    const { frame, progress } = findLoopedFrameAt(
      walkFrames,
      ((this.walkDistance / speed) * 1000) / FPS,
    );

    const walkFrameIndex = walkFrames.indexOf(frame);
    if (this.isWalking && walkFrameIndex !== this.lastWalkFrameIndex) {
      playSound(
        footstepSounds[Math.floor(Math.random() * footstepSounds.length)],
      );
    }
    this.lastWalkFrameIndex = walkFrameIndex;
    this.isWalking = false;

    return { texture: frame.texture, progress };
  }

  collides() {
    return true;
  }

  protected canWalk(room: Room, x: number, y: number): boolean {
    return room.getTileIndex(x, y) != null && room.isWalkable(x, y);
  }

  private resolveWalkerCollisions(room: Room) {
    if (!this.collides()) return;

    const walkers: Walker[] = [...room.creatures, ...room.enemies];
    for (const other of walkers) {
      if (other === this || !other.collides()) continue;

      const awayX = this.x - other.x;
      const awayY = this.y - other.y;
      const dist = Math.hypot(awayX, awayY);
      const overlap = this.radius + other.radius - dist;
      if (!dist || overlap <= 0) continue;

      const push = overlap * 0.2 * (other.mass / (this.mass + other.mass));
      this.x += (awayX / dist) * push;
      this.y += (awayY / dist) * push;
    }
  }

  private resolveWallCollisions(room: Room) {
    const s = room.tileSize;
    const tilePositions = room.getTilePositionsInRect(
      this.x - this.radius,
      this.y - this.radius,
      this.radius * 2,
      this.radius * 2,
    );

    const penetrations: { normalX: number; normalY: number; overlap: number }[] =
      [];
    for (const tilePos of tilePositions) {
      if (this.canWalk(room, tilePos.x, tilePos.y)) continue;

      const awayX = this.x - tilePos.x;
      const awayY = this.y - tilePos.y;
      const overlaps = [
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: Math.SQRT1_2, y: Math.SQRT1_2 },
        { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
      ].map((axis) => {
        const dist = awayX * axis.x + awayY * axis.y;
        const tileExtent = (s / 2) * (Math.abs(axis.x) + Math.abs(axis.y));
        const diamondExtent =
          this.radius * Math.max(Math.abs(axis.x), Math.abs(axis.y));
        return {
          normalX: axis.x * Math.sign(dist),
          normalY: axis.y * Math.sign(dist),
          overlap: tileExtent + diamondExtent - Math.abs(dist),
        };
      });
      if (overlaps.some(({ overlap }) => overlap <= 0)) continue;

      const penetration = overlaps.reduce((a, b) =>
        b.overlap < a.overlap ? b : a,
      );
      const sameNormal = penetrations.find(
        ({ normalX, normalY }) =>
          normalX === penetration.normalX && normalY === penetration.normalY,
      );
      if (!sameNormal) {
        penetrations.push(penetration);
      } else if (penetration.overlap > sameNormal.overlap) {
        sameNormal.overlap = penetration.overlap;
      }
    }
    if (!penetrations.length) return;

    const speed = Math.hypot(this.velocity.x, this.velocity.y);
    for (const { normalX, normalY, overlap } of penetrations) {
      this.x += normalX * overlap;
      this.y += normalY * overlap;

      const intoWall = this.velocity.x * normalX + this.velocity.y * normalY;
      if (intoWall < 0) {
        this.velocity.x -= normalX * intoWall;
        this.velocity.y -= normalY * intoWall;
      }
    }

    const wallSpeed = Math.hypot(this.velocity.x, this.velocity.y);
    if (wallSpeed > 1e-6) {
      this.velocity.x *= speed / wallSpeed;
      this.velocity.y *= speed / wallSpeed;
    }
  }
}
