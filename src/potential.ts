import { Graphics } from "pixi.js";
import type { Enemy } from "./enemy";
import { PLAYER_SPEED, type Player } from "./player";
import type { Room } from "./room";

const FIELD_SCALE = 2;
// [dx, dy, distance]
const MOVES = [
  [0, 0, 0],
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
  walkable: boolean;
  exposure: number;
  value: number;
  scheduled: { time: number; delta: number }[];
}

export class PotentialField {
  readonly overlay = new Graphics();
  readonly cellSize: number;
  private readonly cells: Cell[][];
  // fake cell to represent out of room bounds probabilities
  private readonly outside: Cell = {
    walkable: true,
    exposure: 0,
    value: 0,
    scheduled: [],
  };
  private readonly propgtInterval: number;
  private seenTarget: { x: number; y: number } | null = null;
  private time = 0;
  private lastSeenTime = 0;
  private tripwireActive = false;

  constructor(room: Room) {
    this.cellSize = room.gridSize / FIELD_SCALE;
    this.cells = Array.from({ length: room.rows * FIELD_SCALE }, (_, y) =>
      Array.from({ length: room.cols * FIELD_SCALE }, (_, x) => ({
        walkable: room.isWalkable(
          Math.floor(x / FIELD_SCALE),
          Math.floor(y / FIELD_SCALE),
        ),
        exposure: 0,
        value: 0,
        scheduled: [],
      })),
    );
    this.propgtInterval = Math.round(this.cellSize / PLAYER_SPEED);
  }

  getSeenTarget() {
    return (
      this.seenTarget &&
      this.getCellCenter(this.seenTarget.x, this.seenTarget.y)
    );
  }

  getProbabilityAt(px: number, py: number): number {
    return (
      this.cells[Math.floor(py / this.cellSize)]?.[
        Math.floor(px / this.cellSize)
      ]?.value ?? 0
    );
  }

  forEachProbability(callback: (p: number, x: number, y: number) => void) {
    this.forEachCell((cell, x, y) => {
      if (!cell.value) return;
      const c = this.getCellCenter(x, y);
      callback(cell.value, c.x, c.y);
    });
  }

  addValue(px: number, py: number, value: number) {
    this.cells[Math.floor(py / this.cellSize)][
      Math.floor(px / this.cellSize)
    ].value += value;
  }

  update(enemies: Enemy[], player: Player, room: Room) {
    this.forEachCell((cell) => (cell.exposure = 0));
    let seen = null as { x: number; y: number } | null;
    const tx = Math.floor(player.x / this.cellSize);
    const ty = Math.floor(player.y / this.cellSize);
    const detectionRadius = player.getDetectionRadius(room) * room.gridSize;

    for (const enemy of enemies) {
      const visible =
        Math.hypot(enemy.x - player.x, enemy.y - player.y) <= detectionRadius;
      for (const { x, y, exposure } of enemy.getFov()) {
        const cell = this.cells[y][x];
        cell.exposure = Math.min(cell.exposure + exposure, 1);
        if (visible && x === tx && y === ty) seen = { x, y };
      }
    }

    this.seenTarget = seen;
    this.time++;

    const tripwireActive = room.isTripwire(
      Math.floor(player.x / room.gridSize),
      Math.floor(player.y / room.gridSize),
    );
    const activatedTripwire = tripwireActive && !this.tripwireActive;
    this.tripwireActive = tripwireActive;

    if (seen || activatedTripwire) {
      this.collapse(tx, ty);
      this.lastSeenTime = this.time;
      return;
    }

    this.applyScheduledDeltas();
    if ((this.time - this.lastSeenTime - 1) % this.propgtInterval === 0) {
      this.propagate(enemies);
    }
    this.applyExposure();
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

  private collapse(x: number, y: number) {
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

  private propagate(enemies: Enemy[]) {
    this.forEachCell((cell, x, y) => {
      const remaining =
        cell.value +
        cell.scheduled.reduce((sum, s) => sum + Math.min(s.delta, 0), 0);
      if (remaining <= 0) return;
      const center = this.getCellCenter(x, y);
      const moves = MOVES.filter(([dx, dy]) => this.canMove(x, y, dx, dy)).map(
        ([dx, dy, cost]) => ({
          dx,
          dy,
          cost,
          weight: getMoveWeight(dx, dy, center, enemies),
        }),
      );
      const totalWeight = moves.reduce((sum, m) => sum + m.weight, 1);
      for (const { dx, dy, cost, weight } of moves) {
        const share = (remaining * weight) / totalWeight;
        const time = this.time + Math.round(cost * this.propgtInterval);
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
    if (!next.walkable || next.exposure !== 0) return false;
    if (!dx || !dy) return true;
    return this.cells[y][x + dx].walkable && this.cells[y + dy][x].walkable;
  }

  private applyExposure() {
    let sum = 0;
    for (const cell of this.getAllCells()) {
      cell.value *= 1 - cell.exposure;
      for (const s of cell.scheduled) s.delta *= 1 - cell.exposure;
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

  private getAllCells(): Cell[] {
    return [...this.cells.flat(), this.outside];
  }

  private forEachCell(callback: (cell: Cell, x: number, y: number) => void) {
    this.cells.forEach((row, y) =>
      row.forEach((cell, x) => callback(cell, x, y)),
    );
  }
}

function getMoveWeight(
  dx: number,
  dy: number,
  c: { x: number; y: number },
  enemies: Enemy[],
): number {
  if (!dx && !dy) return 1;
  let weight = 1;
  for (const enemy of enemies) {
    const ex = enemy.x - c.x;
    const ey = enemy.y - c.y;
    const dist = Math.hypot(ex, ey) ** 2;
    if (!dist) continue;
    const toward = (dx * ex + dy * ey) / (Math.hypot(dx, dy) * dist);
    weight *= 1 - 0.98 * Math.max(toward, 0);
  }
  return weight;
}
