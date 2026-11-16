import { Mrpas } from "mrpas";
import PF from "pathfinding";
import { Sprite, v8_21_0 } from "pixi.js";
import { EntityName } from "./constants";
import { debugOverlay } from "./debug";
import { Entity } from "./entity";
import { getEntityTexture } from "./ldtk";
import type { Room } from "./room";

const SPEED = 0.3;
const SEARCH_SPEED = 0.2;
const CHASE_SPEED = 0.9;
const VIEW_RADIUS = 30;
const VIEW_ANGLE = Math.PI * 0.2;
const NEAR_RADIUS = 3;
const NEAR_EXPOSURE = 0.85;
const FAR_EXPOSURE = 1e-15;
const MIN_TARGET_P = 1e-4;

const finder = new PF.BiAStarFinder({
  diagonalMovement: PF.DiagonalMovement.OnlyWhenNoObstacles,
});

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
  private path: number[][] = [];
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
    private readonly patrol: { cx: number; cy: number }[],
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
        const dist = Math.hypot(x - fromX, y - fromY) / room.gridSize;
        const score = Math.abs(10 * p - 7 * this.index) / (10 + 5 * dist);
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
      const [cx, cy] = this.path[0];
      const [nx, ny] = this.path[Math.min(2, this.path.length - 1)];
      const [fx, fy] = this.path.at(-1)!;

      if (this.target) {
        const tgx = this.target ? Math.floor(this.target.x / room.gridSize) : 0;
        const tgy = this.target ? Math.floor(this.target.y / room.gridSize) : 0;
        if (this.target.p < MIN_TARGET_P || tgx !== fx || tgy !== fy) {
          this.target = null;
          this.path.length = 0;
          return;
        }
      }

      if (this.target) {
        const tcx = Math.floor(this.target.x / field.cellSize);
        const tcy = Math.floor(this.target.y / field.cellSize);
        if (
          this.los.some(
            ({ x, y, exposure }) => x === tcx && y === tcy && exposure >= 0.95,
          )
        ) {
          return;
        }
      }

      const np = room.getTileCenter(nx, ny);
      const d = deltaAngle(
        this.faceAngle,
        Math.atan2(np.y - this.y, np.x - this.x),
      );
      const t = Math.min(1, Math.abs(d) / (0.15 * Math.PI));
      const look = room.getTileCenter(
        nx * t + cx * (1 - t),
        ny * t + cy * (1 - t),
      );
      this.turnTo(look.x, look.y);
      if (t < 1) {
        this.followPath(room);
      }
      return;
    }

    if (this.target && this.target.p >= MIN_TARGET_P) {
      const s = room.gridSize;
      this.path = finder
        .findPath(
          Math.floor(this.x / s),
          Math.floor(this.y / s),
          Math.floor(this.target.x / s),
          Math.floor(this.target.y / s),
          room.pathfindingGrid.clone(),
        )
        .slice(1);
      return;
    }

    if (this.patrol.length) {
      const s = room.gridSize;
      const { cx, cy } = this.patrol[0];

      this.patrol.push(this.patrol.shift()!);
      this.facing.push(this.facing.shift()!);
      this.pause = 150;

      const x = Math.floor(this.x / s);
      const y = Math.floor(this.y / s);
      if (x === cx && y === cy) return;

      this.path = finder
        .findPath(x, y, cx, cy, room.pathfindingGrid.clone())
        .slice(1);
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
    const scale = room.gridSize / cellSize;
    const radius = VIEW_RADIUS * scale;
    const mrpas = new Mrpas(
      room.cols * scale,
      room.rows * scale,
      (x, y) => !room.isOpaque(Math.floor(x / scale), Math.floor(y / scale)),
    );
    const ox = this.x / cellSize - 0.5;
    const oy = this.y / cellSize - 0.5;
    this.los = [];
    mrpas.compute(Math.floor(ox), Math.floor(oy), radius, (x, y) => {
      const isImmediate = Math.hypot(x - ox, y - oy) <= 2;
      this.los.push({
        x,
        y,
        exposure: getExposure(Math.hypot(x - ox, y - oy) / scale),
        p: field.getProbabilityAt(x * cellSize, y * cellSize),
        fov: isImmediate || this.inVision(x - ox, y - oy, radius),
      });
    });
  }

  private inVision(dx: number, dy: number, radius: number): boolean {
    if (dx * dx + dy * dy >= radius * radius) return false;
    if (dx * Math.cos(this.faceAngle) + dy * Math.sin(this.faceAngle) < 0) {
      return false;
    }
    const offset = 1.5 / Math.sin(VIEW_ANGLE / 2);
    const angle = Math.atan2(
      dy + Math.sin(this.faceAngle) * offset,
      dx + Math.cos(this.faceAngle) * offset,
    );
    return Math.abs(deltaAngle(this.faceAngle, angle)) <= VIEW_ANGLE / 2;
  }

  private followPath(room: Room) {
    while (this.path.length) {
      const n = room.getTileCenter(this.path[0][0], this.path[0][1]);
      if (Math.hypot(n.x - this.x, n.y - this.y) >= 1) break;
      this.path.shift();
    }
    if (!this.path.length) return;

    const n = room.getTileCenter(this.path[0][0], this.path[0][1]);
    this.moveToward(room, n.x, n.y);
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

function getExposure(distance: number): number {
  if (distance <= NEAR_RADIUS) return NEAR_EXPOSURE;
  const t =
    (1 / distance - 1 / VIEW_RADIUS) / (1 / NEAR_RADIUS - 1 / VIEW_RADIUS);
  return FAR_EXPOSURE + (NEAR_EXPOSURE - FAR_EXPOSURE) * t;
}

function deltaAngle(a: number, b: number): number {
  let delta = b - a;
  while (delta < -Math.PI) delta += Math.PI * 2;
  while (delta > Math.PI) delta -= Math.PI * 2;
  return delta;
}
