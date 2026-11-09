import { Container, Graphics } from "pixi.js";
import { Enemy } from "./enemy";
import { project } from "./ldtk";
import type { LayerInstance, Level } from "./LdtkJson";

const WALL = 1;

const colors = new Map<number, string>();
for (const def of project.defs.layers) {
  for (const v of def.intGridValues) colors.set(v.value, v.color);
}

export class Room {
  readonly view = new Container();
  readonly gridSize: number;
  readonly enemies: Enemy[] = [];
  private grid: LayerInstance;

  constructor(readonly level: Level) {
    const layers = level.layerInstances ?? [];
    this.grid = layers.find((l) => l.__type === "IntGrid")!;
    this.gridSize = this.grid.__gridSize;
    const s = this.gridSize;

    const tiles = new Graphics();
    this.grid.intGridCsv.forEach((value, i) => {
      const color = colors.get(value);
      if (color) tiles.rect((i % this.grid.__cWid) * s, Math.floor(i / this.grid.__cWid) * s, s, s).fill(color);
    });
    this.view.addChild(tiles);

    for (const layer of layers) {
      for (const e of layer.entityInstances) {
        if (e.__identifier !== "Enemy") continue;
        const enemy = new Enemy(e.px[0] - e.__pivot[0] * e.width, e.px[1] - e.__pivot[1] * e.height, e.width, e.height);
        this.enemies.push(enemy);
        this.view.addChild(enemy.view);
      }
    }
  }

  getTileAt(cx: number, cy: number): number {
    if (cx < 0 || cy < 0 || cx >= this.grid.__cWid || cy >= this.grid.__cHei) return 0;
    return this.grid.intGridCsv[cy * this.grid.__cWid + cx];
  }

  isSolid(x: number, y: number, w: number, h: number): boolean {
    const s = this.gridSize;
    for (let cy = Math.floor(y / s); cy <= Math.floor((y + h - 1e-6) / s); cy++) {
      for (let cx = Math.floor(x / s); cx <= Math.floor((x + w - 1e-6) / s); cx++) {
        if (this.getTileAt(cx, cy) === WALL) return true;
      }
    }
    return false;
  }

  move(x: number, y: number, w: number, h: number, dx: number, dy: number) {
    const s = this.gridSize;

    const nx = x + dx;
    if (!this.isSolid(nx, y, w, h)) x = nx;
    else if (dx > 0) x = Math.floor((nx + w) / s) * s - w;
    else if (dx < 0) x = Math.ceil(nx / s) * s;

    const ny = y + dy;
    if (!this.isSolid(x, ny, w, h)) y = ny;
    else if (dy > 0) y = Math.floor((ny + h) / s) * s - h;
    else if (dy < 0) y = Math.ceil(ny / s) * s;

    return { x, y };
  }
}
