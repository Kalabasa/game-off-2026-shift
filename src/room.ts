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
import type { Projectile } from "./projectile";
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
  if (!(tag.enumValueId in Tile)) continue;
  const tile = Tile[tag.enumValueId as keyof typeof Tile];
  for (const tileId of tag.tileIds) {
    tilesByTileId.set(tileId, tile);
    texturesByTileId.set(
      tileId,
      getTilesetTexture(getTileRect(tileset, tileId)),
    );
  }
}

export function getTileTexture(tile: Tile, facing?: Facing) {
  const tileIds = [...(tileIdsByTagName.get(Tile[tile]) ?? [])];
  const tileId =
    tileIds.find((id) => facingsByTileId.get(id) === facing) ?? tileIds[0];
  return texturesByTileId.get(tileId);
}

export class Room {
  readonly view = new Container();
  readonly gridSize: number;
  readonly cols: number;
  readonly rows: number;
  readonly enemies: Enemy[] = [];
  readonly projectiles: Projectile[] = [];
  readonly field: PotentialField;
  readonly pathfindingGrid: PF.Grid;
  private readonly tiles: Tile[];
  private readonly facings: Facing[];
  private readonly tileIds: number[];
  private readonly vision = new Graphics();
  private readonly projectileView = new Graphics();
  private readonly tripwireFloorSprites = new Map<number, Sprite>();
  private disabledTripwires = new Set<number>();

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
      this.facings[t.d[0]] = flipFacing(
        facingsByTileId.get(t.t) ?? Facing.East,
        t.f,
      );
      this.tileIds[t.d[0]] = t.t;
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

    this.view.addChild(
      this.drawTiles(grid),
      this.field.overlay,
      this.vision,
      ...this.enemies.map((e) => e.view),
      this.projectileView,
    );
  }

  update() {
    this.disabledTripwires = this.findDisabledTripwires();
    for (const enemy of this.enemies) enemy.update(this);
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].update(this)) this.projectiles.splice(i, 1);
    }
    this.field.update(this.enemies, this.player, this);
  }

  render() {
    for (const enemy of this.enemies) enemy.render();
    this.field.draw();
    drawVision(this.vision, this);
    for (const [i, sprite] of this.tripwireFloorSprites) {
      sprite.visible = this.disabledTripwires.has(i);
    }
    this.projectileView.clear();
    for (const p of this.projectiles) {
      this.projectileView
        .rect(Math.round(p.x) - 1, Math.round(p.y) - 1, 2, 2)
        .fill("#FFFFFF");
    }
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

  isTripwire(cx: number, cy: number): boolean {
    return (
      this.hasTag(cx, cy, TileTagName.Tripwire) &&
      !this.disabledTripwires.has(cy * this.cols + cx)
    );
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

  private findDisabledTripwires() {
    const disabled = new Set<number>();
    if (this.player.getMimicTarget()?.tile !== Tile.Suit) return disabled;
    const s = this.gridSize;
    const tx = Math.floor(this.player.x / s);
    const ty = Math.floor(this.player.y / s);
    const queue: [number, number][] = [];
    for (let cy = ty - 1; cy <= ty + 1; cy++) {
      for (let cx = tx - 1; cx <= tx + 1; cx++) {
        const center = this.getTileCenter(cx, cy);
        if (Math.hypot(center.x - this.player.x, center.y - this.player.y) <= s) {
          queue.push([cx, cy]);
        }
      }
    }
    while (queue.length) {
      const [cx, cy] = queue.pop()!;
      const i = cy * this.cols + cx;
      if (disabled.has(i) || !this.hasTag(cx, cy, TileTagName.Tripwire)) continue;
      disabled.add(i);
      queue.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
    return disabled;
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
      if (tileIdsByTagName.get(TileTagName.Tripwire)?.has(t.t)) {
        const floor = new Sprite(getTileTexture(Tile.Floor));
        floor.anchor.set(0.5);
        floor.position.copyFrom(sprite.position);
        floor.setSize(s, s);
        floor.visible = false;
        view.addChild(floor);
        this.tripwireFloorSprites.set(t.d[0], floor);
      }
    }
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

function flipFacing(facing: Facing, flip: number): Facing {
  const isHorizontal = facing === Facing.East || facing === Facing.West;
  if ((isHorizontal && flip & 1) || (!isHorizontal && flip & 2)) {
    return (facing + 2) % 4;
  }
  return facing;
}
