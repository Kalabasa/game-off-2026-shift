import { Mrpas } from "mrpas";
import PF from "pathfinding";
import { Graphics } from "pixi.js";
import { debugOverlay } from "./debug";
import { Entity } from "./entity";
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
  readonly view: Graphics;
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

  constructor(
    x: number,
    y: number,
    width: number,
    height: number,
    private readonly index: number,
    private facing: number,
    private readonly patrol: { cx: number; cy: number }[],
  ) {
    super(x, y, width, height);
    this.view = new Graphics()
      .rect(-width / 2, -height / 2, width, height)
      .fill("#D04040");
  }

  update(room: Room) {
    const field = room.field;
    this.renderLineOfSights(room);
    if (this.target) {
      this.target.p = field.getProbabilityAt(this.target.x, this.target.y);
    }

    if (this.pause > 0) {
      this.pause--;
      return;
    }

    const lastTarget = this.target;
    if (this.target && this.target.p < MIN_TARGET_P) {
      console.log("idle");
      this.target = null;
    }

    if (!this.target) {
      const fromX = lastTarget ? lastTarget.x : this.x;
      const fromY = lastTarget ? lastTarget.y : this.y;
      console.log("find");
      let highScore = 0;
      field.forEachProbability((p, x, y) => {
        if (p < MIN_TARGET_P) return;
        const dist = Math.hypot(x - fromX, y - fromY) / room.gridSize;
        const score = (100 * p) / (10 + 40 * this.index + dist);
        if (score >= highScore) {
          highScore = score;
          this.target = { p, x, y };
        }
      });
    }

    if (this.path.length) {
      console.log("path");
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

      const look = room.getTileCenter(nx * 0.2 + cx * 0.8, ny * 0.2 + cy * 0.8);
      const d = getAngleDelta(
        this.facing,
        Math.atan2(look.y - this.y, look.x - this.x),
      );
      this.facing += Math.sign(d) * Math.min(0.05, Math.abs(d) * 0.21);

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

      this.followPath(room);
      return;
    }

    if (this.target && this.target.p >= MIN_TARGET_P) {
      console.log("hunt");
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
      console.log("patrol");
      const s = room.gridSize;
      const { cx, cy } = this.patrol[0];
      this.patrol.push(this.patrol.shift()!);
      this.pause = 150;
      this.path = finder
        .findPath(
          Math.floor(this.x / s),
          Math.floor(this.y / s),
          cx,
          cy,
          room.pathfindingGrid.clone(),
        )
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

  private renderLineOfSights(room: Room) {
    const field = room.field;
    const cellSize = field.cellSize;
    const scale = room.gridSize / cellSize;
    const radius = VIEW_RADIUS * scale;
    const mrpas = new Mrpas(
      room.cols * scale,
      room.rows * scale,
      (x, y) => !room.isWall(Math.floor(x / scale), Math.floor(y / scale)),
    );
    const ox = Math.floor(this.x / cellSize);
    const oy = Math.floor(this.y / cellSize);
    const nx = Math.round(this.x / cellSize) - 1;
    const ny = Math.round(this.y / cellSize) - 1;
    this.los = [];
    mrpas.compute(ox, oy, radius, (x, y) => {
      const isImmediate =
        x - nx >= 0 && x - nx <= 1 && y - ny >= 0 && y - ny <= 1;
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
    if (dx * Math.cos(this.facing) + dy * Math.sin(this.facing) < 0)
      return false;
    const offset = 1 / Math.sin(VIEW_ANGLE / 2);
    const angle = Math.atan2(
      dy + Math.sin(this.facing) * offset,
      dx + Math.cos(this.facing) * offset,
    );
    return Math.abs(getAngleDelta(this.facing, angle)) <= VIEW_ANGLE / 2;
  }

  private followPath(room: Room) {
    while (this.path.length) {
      const n = room.getTileCenter(this.path[0][0], this.path[0][1]);
      if (Math.hypot(n.x - this.x, n.y - this.y) >= 1) break;
      this.path.shift();
    }
    if (!this.path.length) return;

    const n = room.getTileCenter(this.path[0][0], this.path[0][1]);
    const d = getAngleDelta(
      this.facing,
      Math.atan2(n.y - this.y, n.x - this.x),
    );
    if (Math.abs(d) < 0.5 * Math.PI) this.moveToward(room, n.x, n.y);
  }

  private moveToward(room: Room, targetX: number, targetY: number) {
    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const fovProbability = this.los.reduce(
      (sum, { p, fov }) => (fov ? sum + p : sum),
      0,
    );
    const t =
      Math.min(
        Math.max(
          (this.target ? this.target.p * 3 : Infinity) - 100 * fovProbability,
          0,
        ),
        1,
      ) ** 0.25;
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
    (1 / distance ** 2 - 1 / VIEW_RADIUS ** 2) /
    (1 / NEAR_RADIUS ** 2 - 1 / VIEW_RADIUS ** 2);
  return FAR_EXPOSURE + (NEAR_EXPOSURE - FAR_EXPOSURE) * t;
}

function getAngleDelta(a: number, b: number): number {
  let delta = b - a;
  while (delta < -Math.PI) delta += Math.PI * 2;
  while (delta > Math.PI) delta -= Math.PI * 2;
  return delta;
}
