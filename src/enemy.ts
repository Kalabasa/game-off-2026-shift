import { Mrpas } from "mrpas";
import { Sprite } from "pixi.js";
import { EntityName } from "./constants";
import { debugOverlay } from "./debug";
import { Entity } from "./entity";
import { getEntityTexture } from "./ldtk";
import type { Room } from "./room";

const SPEED = 0.3;
const SEARCH_SPEED = 0.2;
const CHASE_SPEED = 0.9;
const VIEW_TILE_RADIUS = 30;
const VIEW_ANGLE = Math.PI * 0.2;
const NEAR_TILE_RADIUS = 3;
const NEAR_EXPOSURE = 0.85;
const FAR_EXPOSURE = 1e-15;
const MIN_TARGET_P = 1e-4;

export class Enemy extends Entity {
  readonly view = new Sprite({
    texture: getEntityTexture(EntityName.Enemy),
    anchor: { x: 0.5, y: 0.75 },
  });
  private los: {
    x: number;
    y: number;
    exposure: number;
    p: number;
    fov: boolean;
  }[] = [];
  private path: { x: number; y: number }[] = [];
  private pause = 0;
  private target: { p: number; x: number; y: number } | null = null;
  private faceAngle: number;
  private faceVelocity = 0;

  constructor(
    x: number,
    y: number,
    width: number,
    height: number,
    private readonly index: number,
    private readonly facing: { x: number; y: number }[],
    private readonly patrol: { x: number; y: number }[],
  ) {
    super(x, y, width, height);
    const initialFacing = facing[1] ?? facing[0];
    this.faceAngle = Math.atan2(initialFacing.y - y, initialFacing.x - x);
  }

  update(room: Room) {
    this.faceAngle += this.faceVelocity;
    this.faceVelocity *= 0.92;

    const field = room.field;
    this.renderLineOfSights(room);
    if (this.target) {
      this.target.p = field.getProbabilityAt(this.target.x, this.target.y);
    }

    const lastTarget = this.target;
    if (this.target && this.target.p < MIN_TARGET_P) {
      this.target = null;
    }

    if (!this.target) {
      const fromX = lastTarget ? lastTarget.x : this.x;
      const fromY = lastTarget ? lastTarget.y : this.y;
      let highScore = 0;
      field.forEachProbability((p, x, y) => {
        if (p < MIN_TARGET_P) return;
        const tileDist = Math.hypot(x - fromX, y - fromY) / room.tileSize;
        const score = Math.abs(10 * p - 7 * this.index) / (10 + 5 * tileDist);
        if (score >= highScore) {
          highScore = score;
          this.target = { p, x, y };
        }
      });
    }

    if (this.pause > 0) {
      this.pause--;
      this.turnTo(this.facing[0].x, this.facing[0].y);
      return;
    }

    if (this.path.length) {
      const current = this.path[0];
      const next = this.path[Math.min(2, this.path.length - 1)];
      const last = this.path.at(-1)!;

      if (this.target) {
        const targetTileCenter = room.getTileCenter(this.target.x, this.target.y);
        if (
          this.target.p < MIN_TARGET_P ||
          targetTileCenter.x !== last.x ||
          targetTileCenter.y !== last.y
        ) {
          this.target = null;
          this.path.length = 0;
          return;
        }
      }

      if (this.target) {
        const { x: targetX, y: targetY } = this.target;
        if (
          this.los.some(
            ({ x, y, exposure }) => x === targetX && y === targetY && exposure >= 0.95,
          )
        ) {
          return;
        }
      }

      const d = deltaAngle(
        this.faceAngle,
        Math.atan2(next.y - this.y, next.x - this.x),
      );
      const t = Math.min(1, Math.abs(d) / (0.15 * Math.PI));
      this.turnTo(
        next.x * t + current.x * (1 - t),
        next.y * t + current.y * (1 - t),
      );
      if (t < 1) {
        this.followPath(room);
      }
      return;
    }

    if (this.target && this.target.p >= MIN_TARGET_P) {
      this.path = room.findPath(this.x, this.y, this.target.x, this.target.y);
      return;
    }

    if (this.patrol.length) {
      const { x, y } = this.patrol[0];

      this.patrol.push(this.patrol.shift()!);
      this.facing.push(this.facing.shift()!);
      this.pause = 300;

      this.path = room.findPath(this.x, this.y, x, y);
    }
  }

  getFov(): { x: number; y: number; exposure: number }[] {
    return this.los
      .filter(({ fov }) => fov)
      .map(({ x, y, exposure }) => ({ x, y, exposure }));
  }

  render() {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    if (this.target) {
      debugOverlay.line(this.x, this.y, this.target.x, this.target.y);
    }
  }

  private turnTo(x: number, y: number) {
    const d = deltaAngle(
      this.faceAngle + this.faceVelocity * 8,
      Math.atan2(y - this.y, x - this.x),
    );
    if (Math.abs(d) >= 0.005) {
      this.faceVelocity += Math.min(0.003, Math.max(-0.003, d));
    }
  }

  private renderLineOfSights(room: Room) {
    const field = room.field;
    const cellSize = field.cellSize;
    const s = room.tileSize;
    const mrpas = new Mrpas(
      room.level.pxWid / cellSize,
      room.level.pxHei / cellSize,
      (cx, cy) => room.isTransparent((cx + 0.5) * cellSize, (cy + 0.5) * cellSize),
    );
    this.los = [];
    mrpas.compute(
      Math.floor(this.x / cellSize - 0.5),
      Math.floor(this.y / cellSize - 0.5),
      (VIEW_TILE_RADIUS * s) / cellSize,
      (cx, cy) => {
        const x = (cx + 0.5) * cellSize;
        const y = (cy + 0.5) * cellSize;
        const tileDx = (x - this.x) / s;
        const tileDy = (y - this.y) / s;
        const tileDist = Math.hypot(tileDx, tileDy);
        this.los.push({
          x,
          y,
          exposure: getExposure(tileDist),
          p: field.getProbabilityAt(x, y),
          fov: tileDist <= 1 || this.inVision(tileDx, tileDy),
        });
      },
    );
  }

  private inVision(tileDx: number, tileDy: number): boolean {
    if (
      tileDx * tileDx + tileDy * tileDy >=
      VIEW_TILE_RADIUS * VIEW_TILE_RADIUS
    ) {
      return false;
    }
    if (
      tileDx * Math.cos(this.faceAngle) + tileDy * Math.sin(this.faceAngle) <
      0
    ) {
      return false;
    }
    const offset = 0.75 / Math.sin(VIEW_ANGLE / 2);
    const angle = Math.atan2(
      tileDy + Math.sin(this.faceAngle) * offset,
      tileDx + Math.cos(this.faceAngle) * offset,
    );
    return Math.abs(deltaAngle(this.faceAngle, angle)) <= VIEW_ANGLE / 2;
  }

  private followPath(room: Room) {
    while (this.path.length) {
      const n = this.path[0];
      if (Math.hypot(n.x - this.x, n.y - this.y) >= 1) break;
      this.path.shift();
    }
    if (!this.path.length) return;

    this.moveToward(room, this.path[0].x, this.path[0].y);
  }

  private moveToward(room: Room, targetX: number, targetY: number) {
    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const t =
      Math.min(Math.max(this.target ? this.target.p * 3 : Infinity, 0), 1) **
      0.25;
    const speed =
      !this.target || this.target.p === 0
        ? SPEED
        : SEARCH_SPEED + (CHASE_SPEED - SEARCH_SPEED) * t;
    const step = Math.min(speed, len);
    this.move(room, (dx / len) * step, (dy / len) * step);
  }
}

function getExposure(tileDist: number): number {
  if (tileDist <= NEAR_TILE_RADIUS) return NEAR_EXPOSURE;
  const t =
    (1 / tileDist - 1 / VIEW_TILE_RADIUS) /
    (1 / NEAR_TILE_RADIUS - 1 / VIEW_TILE_RADIUS);
  return FAR_EXPOSURE + (NEAR_EXPOSURE - FAR_EXPOSURE) * t;
}

function deltaAngle(a: number, b: number): number {
  let delta = b - a;
  while (delta < -Math.PI) delta += Math.PI * 2;
  while (delta > Math.PI) delta -= Math.PI * 2;
  return delta;
}
