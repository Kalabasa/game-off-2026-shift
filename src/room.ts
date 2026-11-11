import PF from "pathfinding";
import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import {
  EnemyFieldName,
  EntityName,
  Facing,
  LayerName,
  Tile,
  TileTagName,
} from "./constants";
import { Enemy } from "./enemy";
import { getTilesetTexture, project } from "./ldtk";
import type { LayerInstance, Level, TilesetDefinition } from "./LdtkJson";
import type { Player } from "./player";
import { PotentialField } from "./potential";
import { drawVision } from "./vision";

const tilesDef = project.defs.layers.find(
  (l) => l.identifier === LayerName.Tiles,
)!;
const tileset = project.defs.tilesets.find(
  (t) => t.uid === tilesDef.tilesetDefUid,
)!;
const tilesByTileId = new Map<number, Tile>();
const facingsByTileId = new Map<number, Facing>();
const tileIdsByTagName = new Map(
  tileset.enumTags.map((tag) => [tag.enumValueId, new Set(tag.tileIds)]),
);
const textures = new Map<Tile, Texture>();
for (const tag of tileset.enumTags) {
  if (tag.enumValueId.startsWith(TileTagName.Facing)) {
    const facing =
      Facing[tag.enumValueId.slice(TileTagName.Facing.length) as keyof typeof Facing];
    for (const tileId of tag.tileIds) facingsByTileId.set(tileId, facing);
    continue;
  }
  if (!(tag.enumValueId in Tile)) continue;
  const tile = Tile[tag.enumValueId as keyof typeof Tile];
  for (const tileId of tag.tileIds) tilesByTileId.set(tileId, tile);
  if (tag.tileIds.length > 0)
    textures.set(tile, getTilesetTexture(getTileRect(tileset, tag.tileIds[0])));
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
  private readonly facings: Facing[];
  private readonly tileIds: number[];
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
    this.tiles = new Array(this.cols * this.rows).fill(Tile.Empty);
    this.facings = new Array(this.cols * this.rows).fill(Facing.East);
    this.tileIds = new Array(this.cols * this.rows).fill(-1);
    for (const t of grid.gridTiles) {
      this.tiles[t.d[0]] = tilesByTileId.get(t.t) ?? Tile.Empty;
      this.facings[t.d[0]] = facingsByTileId.get(t.t) ?? Facing.East;
      this.tileIds[t.d[0]] = t.t;
    }
    this.pathfindingGrid = this.createPathfindingGrid();

    for (const layer of layers) {
      for (const e of layer.entityInstances) {
        if (e.__identifier !== EntityName.Enemy) continue;
        const center = this.getTileCenter(e.__grid[0], e.__grid[1]);
        const patrolField = e.fieldInstances.find(
          (f) => f.__identifier === EnemyFieldName.Patrol,
        )!;
        const patrol = patrolField.__value as { cx: number; cy: number }[];
        const facingField = e.fieldInstances.find(
          (f) => f.__identifier === EnemyFieldName.Facing,
        )!;
        const facingPoints = facingField.__value as { cx: number; cy: number }[];
        if (!facingPoints.length) {
          facingPoints.push(
            patrol[0] ?? { cx: (this.cols - 1) / 2, cy: (this.rows - 1) / 2 },
          );
        }
        const facing = facingPoints.map(({ cx, cy }) =>
          this.getTileCenter(cx, cy),
        );
        this.enemies.push(
          new Enemy(
            center.x,
            center.y,
            e.width,
            e.height,
            this.enemies.length,
            facing,
            [...patrol, { cx: e.__grid[0], cy: e.__grid[1] }],
          ),
        );
      }
    }
    this.field = new PotentialField(this);

    this.view.addChild(
      this.drawTiles(grid),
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
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows)
      return Tile.Empty;
    return this.tiles[cy * this.cols + cx];
  }

  getFacingAt(cx: number, cy: number): Facing {
    return this.facings[cy * this.cols + cx];
  }

  getTileCenter(tx: number, ty: number) {
    return { x: (tx + 0.5) * this.gridSize, y: (ty + 0.5) * this.gridSize };
  }

  isOpaque(cx: number, cy: number): boolean {
    return this.hasTag(cx, cy, TileTagName.Opaque);
  }

  isMimicTarget(cx: number, cy: number): boolean {
    return this.hasTag(cx, cy, TileTagName.MimicTarget);
  }

  isWalkable(cx: number, cy: number): boolean {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return true;
    return this.hasTag(cx, cy, TileTagName.Walkable);
  }

  isRectWalkable(x: number, y: number, w: number, h: number): boolean {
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
        if (!this.isWalkable(cx, cy)) return false;
      }
    }
    return true;
  }

  private createPathfindingGrid(): PF.Grid {
    const grid = new PF.Grid(this.cols, this.rows);
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++)
        grid.setWalkableAt(x, y, this.isWalkable(x, y));
    }
    return grid;
  }

  private hasTag(cx: number, cy: number, tagName: TileTagName): boolean {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return false;
    const tileId = this.tileIds[cy * this.cols + cx];
    return tileIdsByTagName.get(tagName)?.has(tileId) ?? false;
  }

  private drawTiles(layer: LayerInstance) {
    const s = this.gridSize;
    const view = new Container();
    for (const t of layer.gridTiles) {
      const sprite = new Sprite(
        getTilesetTexture({
          tilesetUid: tileset.uid,
          x: t.src[0],
          y: t.src[1],
          w: tileset.tileGridSize,
          h: tileset.tileGridSize,
        }),
      );
      sprite.anchor.set(0.5);
      sprite.position.set(t.px[0] + s / 2, t.px[1] + s / 2);
      sprite.setSize(s, s);
      sprite.scale.set(
        t.f & 1 ? -sprite.scale.x : sprite.scale.x,
        t.f & 2 ? -sprite.scale.y : sprite.scale.y,
      );
      sprite.alpha = t.a;
      view.addChild(sprite);
    }
    const arrows = new Graphics();
    this.tileIds.forEach((_, i) => {
      const cx = i % this.cols;
      const cy = Math.floor(i / this.cols);
      if (!this.isMimicTarget(cx, cy)) return;
      drawArrow(
        arrows,
        (cx + 0.5) * s,
        (cy + 0.5) * s,
        this.getFacingAt(cx, cy),
      );
    });
    view.addChild(arrows);
    return view;
  }
}

function getTileRect(tileset: TilesetDefinition, tileId: number) {
  const size = tileset.tileGridSize;
  return {
    tilesetUid: tileset.uid,
    x: tileset.padding + (tileId % tileset.__cWid) * (size + tileset.spacing),
    y:
      tileset.padding +
      Math.floor(tileId / tileset.__cWid) * (size + tileset.spacing),
    w: size,
    h: size,
  };
}
