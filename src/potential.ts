import type { Enemy } from "./enemy";
import { TileTagName } from "./constants";
import { PLAYER_SPEED, type Player } from "./player";
import type { Room } from "./room";

const FIELD_SCALE = 2;
// [cellDx, cellDy, cellDist]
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
  isStair: boolean;
  exposure: number;
  value: number;
  scheduled: { time: number; delta: number }[];
}

export class PotentialField {
  readonly cellSize: number;
  private readonly cells: Cell[][];
  // fake cell to represent out of room bounds probabilities
  private readonly outside: Cell = {
    walkable: true,
    isStair: false,
    exposure: 0,
    value: 0,
    scheduled: [],
  };
  private readonly propgtInterval: number;
  private seenTarget: { x: number; y: number } | null = null;
  private time = 0;
  private lastSeenTime = 0;

  constructor(room: Room) {
    this.cellSize = room.tileSize / FIELD_SCALE;
    this.cells = Array.from({ length: room.level.pxHei / this.cellSize }, (_, cy) =>
      Array.from({ length: room.level.pxWid / this.cellSize }, (_, cx) => {
        const { x, y } = this.getCellCenter(cx, cy);
        return {
          walkable: room.isWalkable(x, y),
          isStair:
            room.hasTag(x, y, TileTagName.StairUp) ||
            room.hasTag(x, y, TileTagName.StairDown),
          exposure: 0,
          value: 0,
          scheduled: [],
        };
      }),
    );
    this.propgtInterval = Math.round(this.cellSize / PLAYER_SPEED);
  }

  setWalkableAt(x: number, y: number, walkable: boolean) {
    const tileSize = this.cellSize * FIELD_SCALE;
    const tx = Math.floor(x / tileSize);
    const ty = Math.floor(y / tileSize);
    for (let cy = ty * FIELD_SCALE; cy < (ty + 1) * FIELD_SCALE; cy++) {
      for (let cx = tx * FIELD_SCALE; cx < (tx + 1) * FIELD_SCALE; cx++) {
        this.cells[cy][cx].walkable = walkable;
      }
    }
  }

  getSeenTarget() {
    return this.seenTarget;
  }

  getProbabilityAt(x: number, y: number): number {
    return this.getCellAt(x, y)?.value ?? 0;
  }

  getMaxProbabilityInTile(x: number, y: number): number {
    const tileSize = this.cellSize * FIELD_SCALE;
    const tx = Math.floor(x / tileSize);
    const ty = Math.floor(y / tileSize);
    let maxP = 0;
    for (let cy = ty * FIELD_SCALE; cy < (ty + 1) * FIELD_SCALE; cy++) {
      for (let cx = tx * FIELD_SCALE; cx < (tx + 1) * FIELD_SCALE; cx++) {
        maxP = Math.max(maxP, this.cells[cy][cx].value);
      }
    }
    return maxP;
  }

  getMaxProbability(): number {
    let maxP = 0;
    this.forEachCell((cell) => {
      const p =
        cell.value + cell.scheduled.reduce((sum, s) => sum + s.delta, 0);
      maxP = Math.max(maxP, p);
    });
    return maxP;
  }

  forEachProbability(callback: (p: number, x: number, y: number) => void) {
    this.forEachCell((cell, cx, cy) => {
      if (!cell.value) return;
      const c = this.getCellCenter(cx, cy);
      callback(cell.value, c.x, c.y);
    });
  }

  add(x: number, y: number, value: number) {
    this.getCellAt(x, y)!.value += value;
  }

  update(enemies: Enemy[], player: Player, room: Room) {
    this.forEachCell((cell) => (cell.exposure = 0));
    let seen = null as { x: number; y: number } | null;
    const playerCell = this.getCellAt(player.x, player.y);
    const detectionRadius = player.getDetectionTileRadius(room) * room.tileSize;

    for (const enemy of enemies) {
      const visible =
        Math.hypot(enemy.x - player.x, enemy.y - player.y) <= detectionRadius;
      for (const { x, y, exposure } of enemy.getFov()) {
        const cell = this.getCellAt(x, y)!;
        cell.exposure = Math.min(cell.exposure + exposure, 1);
        if (visible && cell === playerCell) seen = { x, y };
      }
    }

    this.seenTarget = seen;
    this.time++;

    if (seen) {
      this.collapse(player.x, player.y);
      return;
    }

    this.applyScheduledDeltas();
    if ((this.time - this.lastSeenTime - 1) % this.propgtInterval === 0) {
      this.propagate(enemies);
    }
    this.applyExposure();
  }

  collapse(x: number, y: number) {
    for (const cell of this.getAllCells()) {
      cell.value = 0;
      cell.scheduled = [];
    }
    this.getCellAt(x, y)!.value = 1;
    this.lastSeenTime = this.time;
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
    this.forEachCell((cell, cx, cy) => {
      const remaining =
        cell.value +
        cell.scheduled.reduce((sum, s) => sum + Math.min(s.delta, 0), 0);
      if (remaining <= 0) return;
      const center = this.getCellCenter(cx, cy);
      const moves = MOVES.filter(([cellDx, cellDy]) => this.canMove(cx, cy, cellDx, cellDy)).map(
        ([cellDx, cellDy, cellDist]) => ({
          cellDx,
          cellDy,
          cellDist,
          weight: getMoveWeight(cellDx, cellDy, center, enemies),
        }),
      );
      const totalWeight = moves.reduce((sum, m) => sum + m.weight, 1);
      for (const { cellDx, cellDy, cellDist, weight } of moves) {
        const share = (remaining * weight) / totalWeight;
        const time = this.time + Math.round(cellDist * this.propgtInterval);
        cell.scheduled.push({ time, delta: -share });
        const next = this.cells[cy + cellDy]?.[cx + cellDx];
        (next && !next.isStair ? next : this.outside).scheduled.push({
          time,
          delta: share,
        });
      }
    });
  }

  private canMove(cx: number, cy: number, cellDx: number, cellDy: number): boolean {
    const next = this.cells[cy + cellDy]?.[cx + cellDx];
    if (!next) return !(cellDx && cellDy);
    if (!next.walkable || next.exposure !== 0) return false;
    if (!cellDx || !cellDy) return true;
    return this.cells[cy][cx + cellDx].walkable && this.cells[cy + cellDy][cx].walkable;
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

  private getCellAt(x: number, y: number): Cell | undefined {
    return this.cells[Math.floor(y / this.cellSize)]?.[Math.floor(x / this.cellSize)];
  }

  private getCellCenter(cx: number, cy: number) {
    return { x: (cx + 0.5) * this.cellSize, y: (cy + 0.5) * this.cellSize };
  }

  private getAllCells(): Cell[] {
    return [...this.cells.flat(), this.outside];
  }

  private forEachCell(callback: (cell: Cell, cx: number, cy: number) => void) {
    this.cells.forEach((row, cy) =>
      row.forEach((cell, cx) => callback(cell, cx, cy)),
    );
  }
}

function getMoveWeight(
  cellDx: number,
  cellDy: number,
  c: { x: number; y: number },
  enemies: Enemy[],
): number {
  if (!cellDx && !cellDy) return 1;
  let weight = 1;
  for (const enemy of enemies) {
    const ex = enemy.x - c.x;
    const ey = enemy.y - c.y;
    const dist = Math.hypot(ex, ey) ** 2;
    if (!dist) continue;
    const toward = (cellDx * ex + cellDy * ey) / (Math.hypot(cellDx, cellDy) * dist);
    weight *= 1 - 0.98 * Math.max(toward, 0);
  }
  return weight;
}
