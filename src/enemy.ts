import { Mrpas } from "mrpas";
import PF from "pathfinding";
import { Graphics } from "pixi.js";
import { Entity } from "./entity";
import type { PotentialField } from "./potential";
import type { Room } from "./room";

const SPEED = 0.7;
const SEARCH_SPEED = 0.3;
const CHASE_SPEED = 1.1;
const VIEW_RADIUS = 30;
const VIEW_ANGLE = Math.PI * 0.2;
const NEAR_RADIUS = 3;
const NEAR_EXPOSURE = 0.85;
const FAR_EXPOSURE = 1e-15;

const finder = new PF.BiAStarFinder({
  diagonalMovement: PF.DiagonalMovement.OnlyWhenNoObstacles,
});
const grids = new WeakMap<Room, PF.Grid>();

export class Enemy extends Entity {
  readonly view: Graphics;
  fov: { x: number; y: number; exposure: number; p: number }[] = [];
  private path: number[][] = [];
  private pause = 0;
  private target = { p: 0, x: 0, y: 0 };

  constructor(
    x: number,
    y: number,
    width: number,
    height: number,
    private readonly index: number,
    private facing: number,
  ) {
    super(x, y, width, height);
    this.view = new Graphics()
      .rect(-width / 2, -height / 2, width, height)
      .fill("#D04040");
  }

  update(room: Room, field: PotentialField) {
    this.fov = [];
    this.renderExposures(room, field.cellSize, (x, y, exposure) =>
      this.fov.push({
        x,
        y,
        exposure,
        p: field.getProbabilityAt(x * field.cellSize, y * field.cellSize),
      }),
    );
    if (this.target) {
      this.target.p = field.getProbabilityAt(this.target.x, this.target.y);
    }

    if (this.pause > 0) {
      this.pause--;
      return;
    }

    const target = field.getSeenTarget();
    if (target) {
      this.facing +=
        getAngleDelta(
          this.facing,
          Math.atan2(target.y - this.y, target.x - this.x),
        ) * 0.071;
      this.path.length = 0;
      return;
    }

    if (this.path.length) {
      if (this.target.p <= 1e-15) {
        this.path.length = 0;
        return;
      }
      if (
        this.fov.find(({ x, y }) => x === this.target.x && y === this.target.y)
      ) {
        return;
      }
      const [nx, ny] = this.path[0];
      const [fx, fy] = this.path[Math.min(2, this.path.length - 1)];
      const look = room.getTileCenter(fx * 0.2 + nx * 0.8, fy * 0.2 + ny * 0.8);
      const d = getAngleDelta(
        this.facing,
        Math.atan2(look.y - this.y, look.x - this.x),
      );
      this.facing += Math.sign(d) * Math.min(0.05, Math.abs(d) * 0.21);
      this.followPath(room);
      return;
    }

    let highScore = 0;
    field.forEachProbability((p, x, y) => {
      const dist = Math.hypot(x - this.x, y - this.y) / room.gridSize;
      const score = (200 * p) / (10 + 40 * this.index + dist);
      if (score > highScore) {
        highScore = score;
        this.target = { p, x, y };
      }
    });
    if (highScore === 0) return;

    if (this.target.p >= 0.01) {
      const s = room.gridSize;
      this.path = finder
        .findPath(
          Math.floor(this.x / s),
          Math.floor(this.y / s),
          Math.floor(this.target.x / s),
          Math.floor(this.target.y / s),
          getGrid(room).clone(),
        )
        .slice(1);
    }
  }

  render() {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
  }

  renderExposures(
    room: Room,
    cellSize: number,
    callback: (x: number, y: number, exposure: number) => void,
  ) {
    const scale = room.gridSize / cellSize;
    const radius = VIEW_RADIUS * scale;
    const fov = new Mrpas(
      room.cols * scale,
      room.rows * scale,
      (x, y) => !room.isWall(Math.floor(x / scale), Math.floor(y / scale)),
    );
    const ox = Math.floor(this.x / cellSize);
    const oy = Math.floor(this.y / cellSize);
    const nx = Math.round(this.x / cellSize) - 1;
    const ny = Math.round(this.y / cellSize) - 1;
    fov.compute(ox, oy, radius, (x, y) => {
      const isNearest = x - nx >= 0 && x - nx <= 1 && y - ny >= 0 && y - ny <= 1;
      if (isNearest || this.canSee(x - ox, y - oy, radius)) {
        callback(x, y, getExposure(Math.hypot(x - ox, y - oy) / scale));
      }
    });
  }

  private canSee(dx: number, dy: number, radius: number): boolean {
    if (dx * dx + dy * dy >= radius * radius) return false;
    if (dx * Math.cos(this.facing) + dy * Math.sin(this.facing) < 0) return false;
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
    const fovProbability = this.fov.reduce((sum, { p }) => sum + p, 0);
    const t =
      Math.max(
        Math.min(this.target.p * 4, 0.8 - 1000 * fovProbability, 1),
        0,
      ) ** 0.5;
    const speed =
      this.target.p === 0
        ? SPEED
        : SEARCH_SPEED + (CHASE_SPEED - SEARCH_SPEED) * t;
    const step = Math.min(speed, len);
    this.move(room, (dx / len) * step, (dy / len) * step);
  }
}

function getGrid(room: Room): PF.Grid {
  let grid = grids.get(room);
  if (!grid) {
    grid = new PF.Grid(room.cols, room.rows);
    for (let y = 0; y < room.rows; y++) {
      for (let x = 0; x < room.cols; x++)
        grid.setWalkableAt(x, y, !room.isImpassable(x, y));
    }
    grids.set(room, grid);
  }
  return grid;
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
