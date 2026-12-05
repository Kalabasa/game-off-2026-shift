import type { Enemy } from "./enemy";
import { PLAYER } from "./colors";
import type { Creature } from "./creature";
import { TileTagName } from "./constants";
import { debugOverlay, isDebugMode } from "./debug";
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
  isTripwire: boolean;
  exposure: number;
  value: number;
  error: number;
  scheduled: { time: number; delta: number }[];
}

export class PotentialField {
  readonly cellSize: number;
  private readonly cells: Cell[][];
  // fake cell to represent out of room bounds probabilities
  private readonly outside: Cell = {
    walkable: true,
    isStair: false,
    isTripwire: false,
    exposure: 0,
    value: 0,
    error: 0,
    scheduled: [],
  };
  private readonly propagateInterval: number;
  private time = 0;
  private lastRecognizedTime = 0;

  constructor(room: Room) {
    this.cellSize = room.tileSize / FIELD_SCALE;
    this.cells = Array.from(
      { length: room.level.pxHei / this.cellSize },
      (_, cy) =>
        Array.from({ length: room.level.pxWid / this.cellSize }, (_, cx) => {
          const { x, y } = this.getCellPos(cx, cy);
          return {
            walkable: room.isWalkable(x, y),
            isStair:
              room.hasTag(x, y, TileTagName.StairUp) ||
              room.hasTag(x, y, TileTagName.StairDown),
            isTripwire: room.isTripwire(x, y),
            exposure: 0,
            value: 0,
            error: 0,
            scheduled: [],
          };
        }),
    );
    this.propagateInterval = Math.round(this.cellSize / PLAYER_SPEED);
  }

  setWalkableAt(x: number, y: number, walkable: boolean) {
    const tileSize = this.cellSize * FIELD_SCALE;
    const tx = Math.floor(x / tileSize);
    const ty = Math.floor(y / tileSize);
    for (let cy = ty * FIELD_SCALE; cy < (ty + 1) * FIELD_SCALE; cy++) {
      for (let cx = tx * FIELD_SCALE; cx < (tx + 1) * FIELD_SCALE; cx++) {
        const cell = this.cells[cy]?.[cx];
        if (cell) cell.walkable = walkable;
      }
    }
  }

  getProbabilityAt(x: number, y: number): number {
    return this.getCellAt(x, y)?.value ?? 0;
  }

  getExposureAt(x: number, y: number): number {
    return this.getCellAt(x, y)?.exposure ?? 0;
  }

  getMaxProbabilityInTile(x: number, y: number): number {
    const tileSize = this.cellSize * FIELD_SCALE;
    const tx = Math.floor(x / tileSize);
    const ty = Math.floor(y / tileSize);
    let maxP = 0;
    for (let cy = ty * FIELD_SCALE; cy < (ty + 1) * FIELD_SCALE; cy++) {
      for (let cx = tx * FIELD_SCALE; cx < (tx + 1) * FIELD_SCALE; cx++) {
        maxP = Math.max(maxP, this.cells[cy]?.[cx]?.value ?? 0);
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
      const c = this.getCellPos(cx, cy);
      callback(cell.value, c.x, c.y);
    });
  }

  add(x: number, y: number, value: number) {
    const cell = this.getCellAt(x, y);
    if (!cell) return;
    cell.value += value;
    cell.error = 0;
  }

  addOutside(value: number) {
    this.outside.value += value;
  }

  update(room: Room, enemies: Enemy[], player: Player) {
    this.forEachCell((cell) => (cell.exposure = 0));
    for (const enemy of enemies) {
      for (const { x, y, exposure } of enemy.getFov()) {
        const cell = this.getCellAt(x, y);
        if (!cell) continue;
        cell.exposure = Math.min(cell.exposure + exposure, 1);
      }
    }

    this.time++;

    const recognizedCreatures = new Set<Creature>(
      enemies.flatMap((enemy) =>
        enemy
          .getDetectedCreatures()
          .filter((creature) => enemy.isCreatureRecognized(room, creature)),
      ),
    );
    if (!player.alive) recognizedCreatures.add(player);
    if (recognizedCreatures.size) {
      this.collapse([...recognizedCreatures]);
      return;
    }

    this.applyScheduledDeltas();
    if (
      (this.time - this.lastRecognizedTime - 1) % this.propagateInterval ===
      0
    ) {
      this.propagate(enemies);
    }
    this.applyExposure();

    const detectedCreatures = new Set(
      enemies
        .filter((enemy) => enemy.isDetectingCreature())
        .flatMap((enemy) => enemy.getDetectedCreatures()),
    );
    for (const creature of detectedCreatures) {
      this.add(creature.x, creature.y, 1.0);
    }
  }

  clearAt(x: number, y: number) {
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    for (const [cellDx, cellDy] of MOVES) {
      const cell = this.cells[cy + cellDy]?.[cx + cellDx];
      if (!cell) continue;
      cell.value = 0;
      cell.error = 0;
      cell.scheduled = [];
    }
  }

  collapse(positions: { x: number; y: number }[]) {
    for (const cell of this.getAllCells()) {
      cell.value = 0;
      cell.error = 0;
      cell.scheduled = [];
    }
    for (const { x, y } of positions) {
      const cx = Math.floor(x / this.cellSize);
      const cy = Math.floor(y / this.cellSize);
      const cell = this.cells[cy]?.[cx];
      if (!cell) continue;
      const cells = cell.isTripwire
        ? [cell]
        : MOVES.filter(
            ([cellDx, cellDy]) =>
              (!cellDx && !cellDy) ||
              this.cells[cy + cellDy]?.[cx + cellDx]?.walkable,
          ).map(([cellDx, cellDy]) => this.cells[cy + cellDy][cx + cellDx]);
      for (const cell of cells)
        cell.value += 1 / cells.length / positions.length;
    }
    this.lastRecognizedTime = this.time;
  }

  render() {
    if (!isDebugMode()) return;
    this.forEachProbability((p, x, y) => {
      const fraction = Math.max(0.05, 1 + Math.log10(p) / 6);
      debugOverlay.arc(
        x,
        y,
        this.cellSize / 2 - 1,
        -Math.PI / 2,
        -Math.PI / 2 + fraction * 2 * Math.PI,
        { color: PLAYER },
      );
    });
  }

  private applyScheduledDeltas() {
    for (const cell of this.getAllCells()) {
      for (const s of cell.scheduled) {
        if (s.time > this.time) continue;
        cell.value += s.delta;
        if (s.delta > 0) {
          const framesSincePropagate =
            (s.time - this.lastRecognizedTime - 1) % this.propagateInterval;
          const wait = framesSincePropagate
            ? this.propagateInterval - framesSincePropagate
            : 0;
          cell.error += s.delta * wait;
        }
      }
      cell.scheduled = cell.scheduled.filter((s) => s.time > this.time);
    }
  }

  private propagate(enemies: Enemy[]) {
    this.forEachCell((cell, cx, cy) => {
      const remaining =
        cell.value +
        cell.scheduled.reduce((sum, s) => sum + Math.min(s.delta, 0), 0);
      const error = cell.error;
      cell.error = 0;
      if (remaining <= 0) return;
      const wait = error / remaining;
      const center = this.getCellPos(cx, cy);
      const moves = MOVES.filter(([cellDx, cellDy]) =>
        this.canMove(cx, cy, cellDx, cellDy),
      ).map(([cellDx, cellDy, cellDist]) => {
        const isIntoTripwire =
          (cellDx || cellDy) &&
          this.cells[cy + cellDy]?.[cx + cellDx]?.isTripwire;
        return {
          cellDx,
          cellDy,
          cellDist,
          weight:
            getMoveWeight(
              cellDx,
              cellDy,
              center,
              enemies,
              this.cellSize * FIELD_SCALE,
            ) * (isIntoTripwire ? 1e-10 : 1),
        };
      });
      const totalWeight = moves.reduce((sum, m) => sum + m.weight, 0);
      for (const { cellDx, cellDy, cellDist, weight } of moves) {
        const share = (remaining * weight) / totalWeight;
        const time =
          this.time +
          Math.max(0, Math.round(cellDist * this.propagateInterval - wait));
        cell.scheduled.push({ time, delta: -share });
        const next = this.cells[cy + cellDy]?.[cx + cellDx];
        (next && !next.isStair ? next : this.outside).scheduled.push({
          time,
          delta: share,
        });
      }
    });
  }

  private canMove(
    cx: number,
    cy: number,
    cellDx: number,
    cellDy: number,
  ): boolean {
    const next = this.cells[cy + cellDy]?.[cx + cellDx];
    if (!next) return !(cellDx && cellDy);
    if (!next.walkable || next.exposure !== 0) return false;
    if (!cellDx || !cellDy) return true;
    return (
      this.cells[cy][cx + cellDx].walkable &&
      this.cells[cy + cellDy][cx].walkable
    );
  }

  private applyExposure() {
    let sum = 0;
    for (const cell of this.getAllCells()) {
      cell.value *= 1 - cell.exposure;
      cell.error *= 1 - cell.exposure;
      for (const s of cell.scheduled) s.delta *= 1 - cell.exposure;
      sum +=
        cell.value + cell.scheduled.reduce((total, s) => total + s.delta, 0);
    }
    if (sum === 0) return;
    for (const cell of this.getAllCells()) {
      cell.value /= sum;
      cell.error /= sum;
      for (const s of cell.scheduled) s.delta /= sum;
    }
  }

  private getCellAt(x: number, y: number): Cell | undefined {
    return this.cells[Math.floor(y / this.cellSize)]?.[
      Math.floor(x / this.cellSize)
    ];
  }

  private getCellPos(cx: number, cy: number) {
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
  tileSize: number,
): number {
  if (!cellDx && !cellDy) return 1;
  let weight = 1;
  for (const enemy of enemies) {
    const ex = enemy.x - c.x;
    const ey = enemy.y - c.y;
    const dist = Math.hypot(ex, ey);
    if (!dist) continue;
    const cos =
      (cellDx * ex + cellDy * ey) / (Math.hypot(cellDx, cellDy) * dist);
    const falloff = Math.max(0, 1 - dist / (6 * tileSize));
    weight *= 1 - 0.9996 * Math.max(cos, 0) * falloff;
    weight *= 1 + 4 * Math.max(-cos, 0) * falloff;
  }
  return weight;
}
