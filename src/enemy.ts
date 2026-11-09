import { Mrpas } from "mrpas";
import PF from "pathfinding";
import { Graphics } from "pixi.js";
import { Entity } from "./entity";
import type { PotentialField } from "./potential";
import type { Room } from "./room";

const SPEED = 0.7;
const SEARCH_SPEED = 0.4;
const CHASE_SPEED = 1.1;
const VIEW_RADIUS = 8;
const VIEW_ANGLE = Math.PI * 0.6;

const finder = new PF.BiAStarFinder({
  diagonalMovement: PF.DiagonalMovement.OnlyWhenNoObstacles,
});
const grids = new WeakMap<Room, PF.Grid>();

export class Enemy extends Entity {
  readonly view: Graphics;
  private facing = 0;
  private path: number[][] = [];
  private pause = 0;
  private dest = { p: 0, x: 0, y: 0 };

  constructor(
    x: number,
    y: number,
    width: number,
    height: number,
    private readonly index: number,
  ) {
    super(x, y, width, height);
    this.view = new Graphics()
      .rect(-width / 2, -height / 2, width, height)
      .fill("#D04040");
  }

  update(room: Room, field: PotentialField) {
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
      if (field.isVisibleAt(this.dest.x, this.dest.y)) {
        this.path.length = 0;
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
        this.dest = { p, x, y };
      }
    });
    if (highScore === 0) return;

    if (this.dest.p >= 0.01) {
      this.findPath(
        room,
        Math.floor(this.dest.x / room.gridSize),
        Math.floor(this.dest.y / room.gridSize),
      );
    }
    if (this.path.length) {
      const [nx, ny] = this.path[Math.min(1, this.path.length - 1)];
      const n = room.getTileCenter(nx, ny);
      const d = getAngleDelta(
        this.facing,
        Math.atan2(n.y - this.y, n.x - this.x),
      );
      this.pause = Math.min(15, Math.ceil(d / Math.PI / (1 + highScore))) * 3;
    }
  }

  render() {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
  }

  look(room: Room, cellSize: number, callback: (x: number, y: number) => void) {
    const scale = room.gridSize / cellSize;
    const radius = VIEW_RADIUS * scale;
    const fov = new Mrpas(
      room.cols * scale,
      room.rows * scale,
      (x, y) => !room.isWall(Math.floor(x / scale), Math.floor(y / scale)),
    );
    const ox = Math.floor(this.x / cellSize);
    const oy = Math.floor(this.y / cellSize);
    fov.compute(ox, oy, radius, (x, y) => {
      if (this.canSee(x - ox, y - oy, radius)) callback(x, y);
    });
  }

  private canSee(dx: number, dy: number, radius: number): boolean {
    if (!dx && !dy) return true;
    if (dx * dx + dy * dy >= radius * radius) return false;
    return (
      Math.abs(getAngleDelta(this.facing, Math.atan2(dy, dx))) <= VIEW_ANGLE / 2
    );
  }

  private findPath(room: Room, tx: number, ty: number) {
    const s = room.gridSize;
    this.path = finder
      .findPath(
        Math.floor(this.x / s),
        Math.floor(this.y / s),
        tx,
        ty,
        getGrid(room).clone(),
      )
      .slice(1);
  }

  private followPath(room: Room) {
    const walkAngle = Math.atan(0.2 * 2 * room.gridSize) + 0.001;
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
    if (Math.abs(d) < walkAngle) this.moveToward(room, n.x, n.y);
  }

  private moveToward(room: Room, targetX: number, targetY: number) {
    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const t =
      Math.min(Math.max((this.dest.p - 0.07) / (0.15 - 0.07), 0), 1) ** 0.5;
    const speed =
      this.dest.p === 0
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

function getAngleDelta(a: number, b: number): number {
  let delta = b - a;
  while (delta < -Math.PI) delta += Math.PI * 2;
  while (delta > Math.PI) delta -= Math.PI * 2;
  return delta;
}
