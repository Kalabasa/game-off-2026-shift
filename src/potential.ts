import { Graphics } from "pixi.js";
import type { Enemy } from "./enemy";
import { PLAYER_SPEED } from "./player";
import type { Room } from "./room";

const FIELD_SCALE = 2;
// [dx, dy, distance]
const NEIGHBOURS = [
  [0, -1, 1],
  [0, 1, 1],
  [-1, 0, 1],
  [1, 0, 1],
  [-1, -1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [1, 1, Math.SQRT2],
];

interface Cell {
  floor: boolean;
  visible: boolean;
  value: number;
  scheduled: { time: number; delta: number }[];
}

export class PotentialField {
  readonly overlay = new Graphics();
  private readonly cellSize: number;
  private readonly cells: Cell[][];
  private readonly outside: Cell = {
    floor: true,
    visible: false,
    value: 0,
    scheduled: [],
  };
  private readonly spreadTicks: number;
  private seenTarget: { x: number; y: number } | null = null;
  private time = 0;
  private lastSeenTime = 0;

  constructor(private readonly room: Room) {
    this.cellSize = room.gridSize / FIELD_SCALE;
    this.cells = Array.from({ length: room.rows * FIELD_SCALE }, (_, y) =>
      Array.from({ length: room.cols * FIELD_SCALE }, (_, x) => ({
        floor: !room.isImpassable(
          Math.floor(x / FIELD_SCALE),
          Math.floor(y / FIELD_SCALE),
        ),
        visible: false,
        value: 0,
        scheduled: [],
      })),
    );
    this.spreadTicks = Math.round(this.cellSize / PLAYER_SPEED);
  }

  getSeenTarget() {
    return (
      this.seenTarget &&
      this.getCellCenter(this.seenTarget.x, this.seenTarget.y)
    );
  }

  isVisibleAt(px: number, py: number): boolean {
    return (
      this.cells[Math.floor(py / this.cellSize)]?.[
        Math.floor(px / this.cellSize)
      ]?.visible ?? false
    );
  }

  forEachProbability(callback: (p: number, x: number, y: number) => void) {
    this.forEachCell((cell, x, y) => {
      if (!cell.value) return;
      const c = this.getCellCenter(x, y);
      callback(cell.value, c.x, c.y);
    });
  }

  forEachVisibleCell(callback: (x: number, y: number, size: number) => void) {
    this.forEachCell((cell, x, y) => {
      if (cell.visible) {
        callback(x * this.cellSize, y * this.cellSize, this.cellSize);
      }
    });
  }

  update(enemies: Enemy[], targetX: number, targetY: number) {
    this.forEachCell((cell) => (cell.visible = false));
    let seen = null as { x: number; y: number } | null;
    const tx = Math.floor(targetX / this.cellSize);
    const ty = Math.floor(targetY / this.cellSize);

    for (const enemy of enemies) {
      enemy.look(this.room, this.cellSize, (x, y) => {
        this.cells[y][x].visible = true;
        if (x === tx && y === ty) seen = { x, y };
      });
    }

    this.seenTarget = seen;
    this.time++;

    if (seen) {
      this.resetTo(seen.x, seen.y);
      this.lastSeenTime = this.time;
      return;
    }

    this.applyScheduledDeltas();
    if ((this.time - this.lastSeenTime - 1) % this.spreadTicks === 0) {
      this.spread();
    }
    this.clearVisible();
  }

  draw() {
    this.overlay.clear();
    this.forEachCell((cell, x, y) => {
      if (!cell.value) return;
      this.overlay
        .rect(
          x * this.cellSize,
          y * this.cellSize,
          this.cellSize,
          this.cellSize,
        )
        .fill({ color: "#ff0000", alpha: Math.pow(cell.value, 0.25) * 0.8 });
    });
  }

  private resetTo(x: number, y: number) {
    for (const cell of this.getAllCells()) {
      cell.value = 0;
      cell.scheduled = [];
    }
    this.cells[y][x].value = 1;
  }

  private applyScheduledDeltas() {
    for (const cell of this.getAllCells()) {
      for (const s of cell.scheduled) {
        if (s.time <= this.time) cell.value += s.delta;
      }
      cell.scheduled = cell.scheduled.filter((s) => s.time > this.time);
    }
  }

  private spread() {
    this.forEachCell((cell, x, y) => {
      const remaining =
        cell.value +
        cell.scheduled.reduce((sum, s) => sum + Math.min(s.delta, 0), 0);
      if (remaining <= 0) return;
      const moves = NEIGHBOURS.filter(([dx, dy]) => this.canMove(x, y, dx, dy));
      const share = remaining / (moves.length + 1);
      for (const [dx, dy, cost] of moves) {
        const time = this.time + Math.round(cost * this.spreadTicks);
        cell.scheduled.push({ time, delta: -share });
        (this.cells[y + dy]?.[x + dx] ?? this.outside).scheduled.push({
          time,
          delta: share,
        });
      }
    });
  }

  private canMove(x: number, y: number, dx: number, dy: number): boolean {
    const next = this.cells[y + dy]?.[x + dx];
    if (!next) return !(dx && dy);
    if (!next.floor || next.visible) return false;
    return !(dx && dy) || (this.isFloor(x + dx, y) && this.isFloor(x, y + dy));
  }

  private clearVisible() {
    let sum = 0;
    for (const cell of this.getAllCells()) {
      if (cell.visible) {
        cell.value = 0;
        cell.scheduled = [];
      }
      sum +=
        cell.value + cell.scheduled.reduce((total, s) => total + s.delta, 0);
    }
    if (sum === 0) return;
    for (const cell of this.getAllCells()) {
      cell.value /= sum;
      for (const s of cell.scheduled) s.delta /= sum;
    }
  }

  private getCellCenter(x: number, y: number) {
    return { x: (x + 0.5) * this.cellSize, y: (y + 0.5) * this.cellSize };
  }

  private isFloor(x: number, y: number): boolean {
    return this.cells[y]?.[x]?.floor ?? false;
  }

  private getAllCells(): Cell[] {
    return [...this.cells.flat(), this.outside];
  }

  private forEachCell(callback: (cell: Cell, x: number, y: number) => void) {
    this.cells.forEach((row, y) =>
      row.forEach((cell, x) => callback(cell, x, y)),
    );
  }
}
