import PF from "pathfinding";
import { Container, Graphics, type Texture } from "pixi.js";
import { EnemyFieldName, EntityName, Facing, LayerName, Tile, TileGroupName } from "./constants";
import { Enemy } from "./enemy";
import { getTilesetTexture, project } from "./ldtk";
import type { Level } from "./LdtkJson";
import type { Player } from "./player";
import { PotentialField } from "./potential";
import { drawVision } from "./vision";

const colors = new Map<Tile, string>();
const textures = new Map<Tile, Texture>();
const props = new Set<Tile>();
const tilesDef = project.defs.layers.find((l) => l.identifier === LayerName.Tiles)!;
const propGroup = tilesDef.intGridValuesGroups.find((g) => g.identifier === TileGroupName.Prop);
for (const v of tilesDef.intGridValues) {
  colors.set(v.value, v.color);
  if (v.tile) textures.set(v.value, getTilesetTexture(v.tile));
  if (v.groupUid === propGroup?.uid) props.add(v.value);
}

export function getTileColor(tile: Tile) {
  return colors.get(tile)!;
}

export function getTileTexture(tile: Tile) {
  return textures.get(tile);
}

export function drawArrow(g: Graphics, x: number, y: number, facing: Facing) {
  const angle = (facing * Math.PI) / 2;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const getPoint = (forward: number, side: number) => [
    x + forward * cos - side * sin,
    y + forward * sin + side * cos,
  ];
  g.poly([...getPoint(5, 0), ...getPoint(-2, -3), ...getPoint(-2, 3)])
    .fill("#FFFFFF")
    .stroke({ color: "#000000", width: 1 });
}

export class Room {
  readonly view = new Container();
  readonly gridSize: number;
  readonly cols: number;
  readonly rows: number;
  readonly enemies: Enemy[] = [];
  readonly field: PotentialField;
  readonly pathfindingGrid: PF.Grid;
  private readonly tiles: Tile[];
  private readonly facings: number[];
  private readonly vision = new Graphics();

  constructor(
    readonly level: Level,
    private readonly player: Player,
  ) {
    const layers = level.layerInstances ?? [];
    const grid = layers.find((l) => l.__identifier === LayerName.Tiles)!;
    this.gridSize = grid.__gridSize;
    this.cols = grid.__cWid;
    this.rows = grid.__cHei;
    this.tiles = grid.intGridCsv;
    this.facings = layers.find((l) => l.__identifier === LayerName.Facing)!.intGridCsv;
    this.pathfindingGrid = this.createPathfindingGrid();

    for (const layer of layers) {
      for (const e of layer.entityInstances) {
        if (e.__identifier !== EntityName.Enemy) continue;
        const center = this.getTileCenter(e.__grid[0], e.__grid[1]);
        const { cx, cy } = (e.fieldInstances.find(
          (f) => f.__identifier === EnemyFieldName.Facing,
        )!.__value ?? { cx: (this.cols - 1) / 2, cy: (this.rows - 1) / 2 }) as { cx: number; cy: number };
        this.enemies.push(
          new Enemy(
            center.x,
            center.y,
            e.width,
            e.height,
            this.enemies.length,
            Math.atan2(cy - e.__grid[1], cx - e.__grid[0]),
          ),
        );
      }
    }
    this.field = new PotentialField(this);

    this.view.addChild(
      this.drawTiles(),
      this.field.overlay,
      this.vision,
      ...this.enemies.map((e) => e.view),
    );
  }

  update() {
    for (const enemy of this.enemies) enemy.update(this);
    this.field.update(this.enemies, this.player, this);
  }

  render() {
    for (const enemy of this.enemies) enemy.render();
    this.field.draw();
    drawVision(this.vision, this);
  }

  getTileAt(cx: number, cy: number): Tile {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return Tile.Empty;
    return this.tiles[cy * this.cols + cx];
  }

  getFacingAt(cx: number, cy: number): Facing {
    const value = this.facings[cy * this.cols + cx];
    return value === 0 ? Facing.East : value - 1;
  }

  getTileCenter(tx: number, ty: number) {
    return { x: (tx + 0.5) * this.gridSize, y: (ty + 0.5) * this.gridSize };
  }

  isWall(cx: number, cy: number): boolean {
    return this.getTileAt(cx, cy) === Tile.Wall;
  }

  isProp(cx: number, cy: number): boolean {
    return props.has(this.getTileAt(cx, cy));
  }

  isImpassable(cx: number, cy: number): boolean {
    return this.isWall(cx, cy) || this.isProp(cx, cy);
  }

  isSolid(x: number, y: number, w: number, h: number): boolean {
    const s = this.gridSize;
    for (
      let cy = Math.floor(y / s);
      cy <= Math.floor((y + h - 1e-6) / s);
      cy++
    ) {
      for (
        let cx = Math.floor(x / s);
        cx <= Math.floor((x + w - 1e-6) / s);
        cx++
      ) {
        if (this.isImpassable(cx, cy)) return true;
      }
    }
    return false;
  }

  private createPathfindingGrid(): PF.Grid {
    const grid = new PF.Grid(this.cols, this.rows);
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++)
        grid.setWalkableAt(x, y, !this.isImpassable(x, y));
    }
    return grid;
  }

  private drawTiles() {
    const s = this.gridSize;
    const g = new Graphics();
    this.tiles.forEach((value, i) => {
      const x = (i % this.cols) * s;
      const y = Math.floor(i / this.cols) * s;
      const texture = textures.get(value);
      const color = colors.get(value);
      if (texture) {
        g.texture(texture, "#FFFFFF", x, y, s, s);
      } else if (color) {
        g.rect(x, y, s, s).fill(color);
      }
      if (props.has(value)) {
        drawArrow(g, x + s / 2, y + s / 2, this.getFacingAt(i % this.cols, Math.floor(i / this.cols)));
      }
    });
    return g;
  }
}
