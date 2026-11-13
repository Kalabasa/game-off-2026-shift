import PF from "pathfinding";
import { Container, Graphics, Sprite, type Texture } from "pixi.js";
import {
  EnemyFieldName,
  EntityName,
  Facing,
  LayerName,
  LayoutValue,
  TileTagName,
} from "./constants";
import { Enemy } from "./enemy";
import { getTilesetTexture, project } from "./ldtk";
import type { LayerInstance, Level, TilesetDefinition } from "./LdtkJson";
import type { Player } from "./player";
import { PotentialField } from "./potential";
import type { Projectile } from "./projectile";
import { Tripwires } from "./tripwire";
import { drawVision } from "./vision";

const tilesDef = project.defs.layers.find(
  (l) => l.identifier === LayerName.Furniture,
)!;
const tileset = project.defs.tilesets.find(
  (t) => t.uid === tilesDef.tilesetDefUid,
)!;
const facingsByTileId = new Map<number, Facing>();
const tileIdsByTagName = new Map(
  tileset.enumTags.map((tag) => [tag.enumValueId, new Set(tag.tileIds)]),
);
const texturesByTileId = new Map<number, Texture>();
for (const tag of tileset.enumTags) {
  if (tag.enumValueId.startsWith(TileTagName.Facing)) {
    const facing =
      Facing[
        tag.enumValueId.slice(TileTagName.Facing.length) as keyof typeof Facing
      ];
    for (const tileId of tag.tileIds) facingsByTileId.set(tileId, facing);
    continue;
  }
  for (const tileId of tag.tileIds) {
    texturesByTileId.set(
      tileId,
      getTilesetTexture(getTileRect(tileset, tileId)),
    );
  }
}

export function getTileTexture(tileId: number) {
  return texturesByTileId.get(tileId)!;
}

export function hasTileTag(tileId: number, tagName: string): boolean {
  return tileIdsByTagName.get(tagName)?.has(tileId) ?? false;
}

export function findMimicTargetWithTag(tagName: string): number {
  return [...tileIdsByTagName.get(tagName)!].find((id) => hasTileTag(id, TileTagName.MimicTarget))!;
}

export function getTileFacing(tileId: number): Facing {
  return facingsByTileId.get(tileId) ?? Facing.East;
}

export function findTileIdWithFacing(tileId: number, facing: Facing): number {
  const tagNames = tileset.enumTags
    .filter(
      (tag) =>
        !tag.enumValueId.startsWith(TileTagName.Facing) &&
        tag.tileIds.includes(tileId),
    )
    .map((tag) => tag.enumValueId);
  const facingTileIds =
    tileIdsByTagName.get(TileTagName.Facing + Facing[facing]) ?? [];
  return (
    [...facingTileIds].find((id) =>
      tagNames.every((tagName) => hasTileTag(id, tagName)),
    ) ?? tileId
  );
}

export class Room {
  readonly view = new Container();
  readonly gridSize: number;
  readonly cols: number;
  readonly rows: number;
  readonly enemies: Enemy[] = [];
  readonly projectiles: Projectile[] = [];
  readonly field: PotentialField;
  readonly tripwires: Tripwires;
  readonly pathfindingGrid: PF.Grid;
  private readonly facings: Facing[];
  private readonly tileIds: number[];
  private readonly layoutValues: number[];
  private readonly vision = new Graphics();
  private readonly projectileView = new Graphics();
  private readonly furnitureView: Container;

  constructor(
    readonly level: Level,
    private readonly player: Player,
  ) {
    const layers = level.layerInstances ?? [];
    const grid = layers.find((l) => l.__identifier === LayerName.Layout)!;
    const furniture = layers.find((l) => l.__identifier === LayerName.Furniture)!;
    this.gridSize = grid.__gridSize;
    this.cols = grid.__cWid;
    this.rows = grid.__cHei;
    this.facings = new Array(this.cols * this.rows).fill(Facing.East);
    this.tileIds = new Array(this.cols * this.rows).fill(-1);
    this.layoutValues = grid.intGridCsv;
    for (const t of furniture.gridTiles) {
      const i = (t.px[1] / this.gridSize) * this.cols + t.px[0] / this.gridSize;
      this.facings[i] = flipFacing(facingsByTileId.get(t.t) ?? Facing.East, t.f);
      this.tileIds[i] = t.t;
    }
    this.pathfindingGrid = this.createPathfindingGrid();

    for (const layer of layers) {
      for (const e of layer.entityInstances) {
        if (e.__identifier !== EntityName.Enemy) continue;
        const center = this.getTileCenter(e.__grid[0], e.__grid[1]);

        const patrol = (
          e.fieldInstances.find(
            (f) => f.__identifier === EnemyFieldName.Patrol,
          )!.__value as { cx: number; cy: number }[]
        ).concat();

        let facingPoints = (
          e.fieldInstances.find(
            (f) => f.__identifier === EnemyFieldName.Facing,
          )!.__value as { cx: number; cy: number }[]
        ).concat();

        const hasPatrol = patrol.length > 0;

        patrol.push({ cx: e.__grid[0], cy: e.__grid[1] });

        if (!facingPoints.length) {
          facingPoints = hasPatrol
            ? [...patrol]
            : [{ cx: (this.cols - 1) / 2, cy: (this.rows - 1) / 2 }];
        }

        if (hasPatrol) {
          facingPoints = facingPoints
            .slice(-1)
            .concat(facingPoints.slice(0, -1));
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
            patrol,
          ),
        );
      }
    }
    this.field = new PotentialField(this);
    this.furnitureView = this.drawTiles(furniture);
    this.tripwires = new Tripwires(this);

    this.view.addChild(
      this.drawTiles(
        grid,
        grid.autoLayerTiles.filter(
          (t) => !isWall(grid, t.px[0] / this.gridSize, t.px[1] / this.gridSize),
        ),
      ),
      drawWalls(grid),
      this.furnitureView,
      this.field.overlay,
      this.vision,
      ...this.enemies.map((e) => e.view),
      this.projectileView,
    );
  }

  update() {
    for (const enemy of this.enemies) enemy.update(this);
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].update(this)) this.projectiles.splice(i, 1);
    }
    this.field.update(this.enemies, this.player, this);
    this.tripwires.update(this, this.player);
  }

  render() {
    for (const enemy of this.enemies) enemy.render();
    this.field.draw();
    drawVision(this.vision, this);
    this.tripwires.render();
    this.projectileView.clear();
    for (const p of this.projectiles) {
      this.projectileView
        .rect(Math.round(p.x) - 1, Math.round(p.y) - 1, 2, 2)
        .fill("#FFFFFF");
    }
  }

  getTileIdAt(cx: number, cy: number): number {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return -1;
    return this.tileIds[cy * this.cols + cx];
  }

  removeTile(cx: number, cy: number) {
    this.tileIds[cy * this.cols + cx] = -1;
    this.findFurnitureSprite(cx, cy)?.destroy();
    const walkable = this.isWalkable(cx, cy);
    this.pathfindingGrid.setWalkableAt(cx, cy, walkable);
    this.field.setWalkableAt(cx, cy, walkable);
  }

  findFurnitureSprite(cx: number, cy: number) {
    const center = this.getTileCenter(cx, cy);
    return this.furnitureView.children.find(
      (sprite) => sprite.x === center.x && sprite.y === center.y,
    );
  }

  getFacingAt(cx: number, cy: number): Facing {
    return this.facings[cy * this.cols + cx];
  }

  getTileCenter(tx: number, ty: number) {
    return { x: (tx + 0.5) * this.gridSize, y: (ty + 0.5) * this.gridSize };
  }

  isOpaque(cx: number, cy: number): boolean {
    if (this.getTileIdAt(cx, cy) !== -1) {
      return this.hasTag(cx, cy, TileTagName.Opaque);
    }
    return this.getLayoutValueAt(cx, cy) === LayoutValue.Wall;
  }

  isMimicTarget(cx: number, cy: number): boolean {
    return this.hasTag(cx, cy, TileTagName.MimicTarget);
  }

  isTripwire(cx: number, cy: number): boolean {
    return this.hasTag(cx, cy, TileTagName.Tripwire);
  }

  isWalkable(cx: number, cy: number): boolean {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return true;
    if (this.getTileIdAt(cx, cy) !== -1) {
      return this.hasTag(cx, cy, TileTagName.Walkable);
    }
    return this.getLayoutValueAt(cx, cy) === LayoutValue.Floor;
  }

  private getLayoutValueAt(cx: number, cy: number): number {
    if (cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows) return 0;
    return this.layoutValues[cy * this.cols + cx];
  }

  hasTag(cx: number, cy: number, tagName: TileTagName): boolean {
    return hasTileTag(this.getTileIdAt(cx, cy), tagName);
  }

  private createPathfindingGrid(): PF.Grid {
    const grid = new PF.Grid(this.cols, this.rows);
    for (let y = 0; y < this.rows; y++) {
      for (let x = 0; x < this.cols; x++)
        grid.setWalkableAt(x, y, this.isWalkable(x, y));
    }
    return grid;
  }


  private drawTiles(
    layer: LayerInstance,
    tiles = [...layer.autoLayerTiles, ...layer.gridTiles],
  ) {
    const s = layer.__gridSize;
    const view = new Container();
    for (const t of tiles) {
      const sprite = new Sprite(
        getTilesetTexture({
          tilesetUid: layer.__tilesetDefUid!,
          x: t.src[0],
          y: t.src[1],
          w: s,
          h: s,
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
    return view;
  }
}

function drawWalls(layer: LayerInstance) {
  const s = layer.__gridSize;
  const view = new Container();
  for (let cy = 0; cy < layer.__cHei; cy++) {
    for (let cx = 0; cx < layer.__cWid; cx++) {
      if (!isWall(layer, cx, cy)) continue;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const rect = getTileRect(
            tileset,
            getWallTileId(
              isWall(layer, cx + sx, cy),
              isWall(layer, cx, cy + sy),
              isWall(layer, cx + sx, cy + sy),
              sy,
            ),
          );
          const sprite = new Sprite(
            getTilesetTexture({
              ...rect,
              y: sy < 0 ? rect.y : rect.y + s / 2,
              w: s / 2,
              h: s / 2,
            }),
          );
          sprite.anchor.set(0.5);
          sprite.scale.x = -sx;
          sprite.position.set(
            (cx + 0.5) * s + (sx * s) / 4,
            (cy + 0.5) * s + (sy * s) / 4,
          );
          view.addChild(sprite);
        }
      }
    }
  }
  return view;
}

function getWallTileId(
  isHorizontalWall: boolean,
  isVerticalWall: boolean,
  isDiagonalWall: boolean,
  sy: number,
) {
  if (isHorizontalWall && isVerticalWall) {
    if (isDiagonalWall) return 20;
    return sy < 0 ? 5 : 37;
  }
  if (isHorizontalWall) return sy < 0 ? 4 : 36;
  if (isVerticalWall) return 19;
  return sy < 0 ? 3 : 35;
}

function isWall(layer: LayerInstance, cx: number, cy: number) {
  if (cx < 0 || cy < 0 || cx >= layer.__cWid || cy >= layer.__cHei) return true;
  return layer.intGridCsv[cy * layer.__cWid + cx] === LayoutValue.Wall;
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

function flipFacing(facing: Facing, flip: number): Facing {
  const isHorizontal = facing === Facing.East || facing === Facing.West;
  if ((isHorizontal && flip & 1) || (!isHorizontal && flip & 2)) {
    return (facing + 2) % 4;
  }
  return facing;
}
