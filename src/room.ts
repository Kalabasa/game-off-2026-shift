import PF from "pathfinding";
import {
  Container,
  Rectangle,
  RenderTexture,
  Sprite,
  Texture,
  type Renderer,
} from "pixi.js";
import {
  EnemyFieldName,
  EntityName,
  Facing,
  ForkliftFieldName,
  LayerName,
  LayoutValue,
  TileTagName,
} from "./constants";
import { Enemy } from "./enemy";
import { Forklift } from "./forklift";
import { getTilesetTexture, project } from "./ldtk";
import { smoothenPath } from "./path";
import type { LayerInstance, Level, TilesetDefinition } from "./LdtkJson";
import type { Player } from "./player";
import { PotentialField } from "./potential";
import { Launchers, type Projectile } from "./launcher";
import type { Dart } from "./dart";
import { Tripwires } from "./tripwire";
import { Particles } from "./particles";
import { Ghosts } from "./ghost";
import { Vision } from "./vision";
import { ContributingTiles } from "./mimic_overlay";

const finder = new PF.BiAStarFinder({
  diagonalMovement: PF.DiagonalMovement.OnlyWhenNoObstacles,
});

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
const lowerHalfTexturesByTileId = new Map<number, Texture>();
const upperHalfTexturesByTileId = new Map<number, Texture>();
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
  if (tag.enumValueId === TileTagName.Tunnel || tag.enumValueId === TileTagName.TunnelExit) {
    for (const tileId of tag.tileIds) {
      const { source, frame } = texturesByTileId.get(tileId)!;
      lowerHalfTexturesByTileId.set(
        tileId,
        new Texture({
          source,
          frame: new Rectangle(frame.x, frame.y + frame.height / 2, frame.width, frame.height / 2),
          orig: new Rectangle(0, 0, frame.width, frame.height),
          trim: new Rectangle(0, frame.height / 2, frame.width, frame.height / 2),
        }),
      );
      upperHalfTexturesByTileId.set(
        tileId,
        new Texture({
          source,
          frame: new Rectangle(frame.x, frame.y, frame.width, frame.height / 2),
          orig: new Rectangle(0, 0, frame.width, frame.height),
          trim: new Rectangle(0, 0, frame.width, frame.height / 2),
        }),
      );
    }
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
  const facingTileId = [...facingTileIds].find((id) =>
    tagNames.every((tagName) => hasTileTag(id, tagName)),
  );
  if (facingTileId == null && facing === Facing.West) {
    return findTileIdWithFacing(tileId, Facing.East);
  }
  return facingTileId ?? tileId;
}

export function findLauncherFiringTileId(launcherTileId: number): number {
  const facing = getTileFacing(launcherTileId);
  return [...tileIdsByTagName.get(TileTagName.LauncherFiring)!].find(
    (id) => getTileFacing(id) === facing,
  )!;
}

export class Room {
  readonly view = new Container();
  readonly tileSize: number;
  readonly enemies: Enemy[] = [];
  private readonly forklifts: Forklift[] = [];
  readonly projectiles: Projectile[] = [];
  private readonly darts: Dart[] = [];
  readonly field: PotentialField;
  private readonly tripwires: Tripwires;
  private readonly launchers: Launchers;
  readonly particles = new Particles();
  private readonly ghosts = new Ghosts();
  private readonly cols: number;
  private readonly rows: number;
  private readonly pathfindingGrid: PF.Grid;
  private readonly facings: Facing[][];
  private readonly tileIds: number[][];
  private readonly originalTileIds: Set<number>;
  private readonly layoutValues: number[];
  private readonly visionMask: RenderTexture;
  private readonly drawnUnderObjectsMask: RenderTexture;
  private readonly floorMask: Container;
  private readonly wallView: Container;
  readonly vision: Vision;
  private readonly contributingTiles: ContributingTiles;
  private readonly spriteView = new Container({ sortableChildren: true });
  private readonly furnitureSprites: Sprite[];
  private readonly tunnelLengths: { sprites: Sprite[]; revealedFrames: number | null }[] = [];
  private readonly tunnelLowerHalfSprites: Sprite[] = [];
  private readonly drawnUnderObjectsSprites: Sprite[];

  constructor(
    readonly level: Level,
    readonly player: Player,
  ) {
    const layers = level.layerInstances ?? [];
    const grid = layers.find((l) => l.__identifier === LayerName.Layout)!;
    const furniture = layers.find((l) => l.__identifier === LayerName.Furniture)!;
    this.tileSize = grid.__gridSize;
    this.cols = grid.__cWid;
    this.rows = grid.__cHei;
    this.facings = Array.from({ length: this.cols * this.rows }, () => []);
    this.tileIds = Array.from({ length: this.cols * this.rows }, () => []);
    this.layoutValues = grid.intGridCsv;
    for (const t of furniture.gridTiles) {
      const i = this.getTileIndex(t.px[0], t.px[1])!;
      this.facings[i].push(flipFacing(facingsByTileId.get(t.t) ?? Facing.East, t.f));
      this.tileIds[i].push(t.t);
    }
    this.originalTileIds = new Set(this.tileIds.flat());
    this.visionMask = RenderTexture.create({
      width: level.pxWid,
      height: level.pxHei,
    });
    this.drawnUnderObjectsMask = RenderTexture.create({
      width: level.pxWid,
      height: level.pxHei,
    });
    this.vision = new Vision(this, this.visionMask, this.drawnUnderObjectsMask);
    this.contributingTiles = new ContributingTiles(this.visionMask);
    this.floorMask = this.drawTiles(
      grid,
      grid.autoLayerTiles.filter((t) => hasTileTag(t.t, TileTagName.DrawnUnderObjects)),
    );
    this.wallView = drawWalls(grid);
    this.pathfindingGrid = this.createPathfindingGrid();

    for (const layer of layers) {
      for (const e of layer.entityInstances) {
        if (e.__identifier === EntityName.Forklift) {
          const tileCenter = this.getTileCenter(e.px[0], e.px[1]);
          const { cx: tx, cy: ty } = e.fieldInstances.find(
            (f) => f.__identifier === ForkliftFieldName.Dropoff,
          )!.__value as { cx: number; cy: number };
          this.forklifts.push(
            new Forklift(
              tileCenter.x,
              tileCenter.y,
              this.tileSize,
              this.tileSize,
              this.getCenterByTile(tx, ty),
            ),
          );
          continue;
        }
        if (e.__identifier !== EntityName.Enemy) continue;
        const center = { x: e.px[0], y: e.px[1] };

        const patrol = (
          e.fieldInstances.find(
            (f) => f.__identifier === EnemyFieldName.Patrol,
          )!.__value as { cx: number; cy: number }[]
        ).map(({ cx: tx, cy: ty }) => this.getCenterByTile(tx, ty));

        let facing = (
          e.fieldInstances.find(
            (f) => f.__identifier === EnemyFieldName.Facing,
          )!.__value as { cx: number; cy: number }[]
        ).map(({ cx: tx, cy: ty }) => this.getCenterByTile(tx, ty));

        const hasPatrol = patrol.length > 0;

        patrol.push(center);

        if (hasPatrol) {
          facing = facing.slice(1).concat(facing.slice(0, 1));
        }

        this.enemies.push(
          new Enemy(
            center.x,
            center.y,
            e.width,
            e.height,
            facing,
            patrol,
          ),
        );
      }
    }
    this.field = new PotentialField(this);
    this.furnitureSprites = [...this.drawTiles(furniture).children];
    this.tripwires = new Tripwires(
      this.furnitureSprites.filter(
        (sprite) => this.isTopFurnitureSprite(sprite) && this.isTripwire(sprite.x, sprite.y),
      ),
    );
    this.launchers = new Launchers(
      this.furnitureSprites.filter(
        (sprite) =>
          this.isTopFurnitureSprite(sprite) && this.hasTag(sprite.x, sprite.y, TileTagName.Launcher),
      ),
    );

    this.drawnUnderObjectsSprites = this.furnitureSprites.filter(
      (sprite) =>
        this.isTopFurnitureSprite(sprite) &&
        this.hasTag(sprite.x, sprite.y, TileTagName.DrawnUnderObjects),
    );

    const tunnelSprites = this.furnitureSprites.filter(
      (sprite) => this.isTopFurnitureSprite(sprite) && this.isTunnel(sprite.x, sprite.y),
    );
    for (const sprite of tunnelSprites) {
      if (this.tunnelLengths.some(({ sprites }) => sprites.includes(sprite))) continue;
      const sprites = [sprite];
      for (const tunnelSprite of sprites) {
        sprites.push(
          ...tunnelSprites.filter(
            (other) =>
              !sprites.includes(other) &&
              Math.abs(other.x - tunnelSprite.x) + Math.abs(other.y - tunnelSprite.y) === this.tileSize,
          ),
        );
      }
      this.tunnelLengths.push({ sprites, revealedFrames: null });
    }
    for (const sprite of tunnelSprites) {
      if (this.getFacingAt(sprite.x, sprite.y) !== Facing.South) continue;
      const tileId = this.getTileIdAt(sprite.x, sprite.y);
      const lowerHalfSprite = new Sprite(lowerHalfTexturesByTileId.get(tileId)!);
      lowerHalfSprite.anchor.set(0.5);
      lowerHalfSprite.position.copyFrom(sprite.position);
      lowerHalfSprite.scale.copyFrom(sprite.scale);
      this.tunnelLowerHalfSprites.push(lowerHalfSprite);
      sprite.texture = upperHalfTexturesByTileId.get(tileId)!;
    }

    this.spriteView.addChild(
      ...this.furnitureSprites,
      ...this.tunnelLowerHalfSprites,
      player.view,
      ...this.enemies.map((e) => e.view),
      ...this.forklifts.map((forklift) => forklift.view),
    );
    this.view.addChild(
      this.drawTiles(
        grid,
        grid.autoLayerTiles.filter(
          (t) => !isWall(grid, t.px[0] / this.tileSize, t.px[1] / this.tileSize),
        ),
      ),
      this.wallView,
      this.spriteView,
      this.vision.view,
      this.contributingTiles.view,
      ...this.enemies.map((e) => e.aimLineView),
      this.particles.view,
      this.ghosts.view,
      ...this.enemies.map((e) => e.alertIcon.view),
    );
  }

  update() {
    for (const enemy of this.enemies) enemy.update(this);
    for (const forklift of this.forklifts) forklift.update(this);
    this.launchers.update(this);
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].update(this)) {
        this.projectiles[i].view.destroy();
        this.projectiles.splice(i, 1);
      }
    }
    for (let i = this.darts.length - 1; i >= 0; i--) {
      if (this.darts[i].update()) {
        this.darts[i].view.destroy();
        this.darts.splice(i, 1);
      }
    }
    this.field.update(this.enemies, this.player);
    this.tripwires.update(this, this.player);
    this.particles.update();

    const playerTileCenter = this.getTileCenter(this.player.x, this.player.y);
    for (const tunnelLength of this.tunnelLengths) {
      if (tunnelLength.revealedFrames != null) {
        tunnelLength.revealedFrames++;
      } else if (
        tunnelLength.sprites.some(
          (sprite) => sprite.x === playerTileCenter.x && sprite.y === playerTileCenter.y,
        )
      ) {
        tunnelLength.revealedFrames = 0;
      }
    }
  }

  render() {
    for (const enemy of this.enemies) enemy.render(this);
    for (const forklift of this.forklifts) forklift.render();
    this.ghosts.render(this);
    this.vision.render(this);
    this.contributingTiles.render(this);
    this.tripwires.render();
    this.particles.render();
    for (const dart of this.darts) dart.render();
    for (const projectile of this.projectiles) projectile.render();
    this.launchers.render(this);

    for (const sprite of this.spriteView.children) sprite.zIndex = sprite.y;

    for (const sprite of this.tunnelLowerHalfSprites) sprite.zIndex = -Infinity;
    for (const sprite of this.drawnUnderObjectsSprites) sprite.zIndex = -Infinity;
    for (const { sprites, revealedFrames } of this.tunnelLengths) {
      const progress = Math.min((revealedFrames ?? 0) / 60, 1);
      for (const sprite of sprites) sprite.alpha = Math.floor(progress * 3) / 3;
    }
  }

  renderVisionMask(renderer: Renderer) {
    renderer.render({ container: this.floorMask, target: this.visionMask });
    renderer.render({
      container: this.wallView,
      target: this.visionMask,
      clear: false,
    });

    const exemptViews = [
      ...this.enemies.map((enemy) => enemy.view),
      ...this.darts.map((dart) => dart.view),
      ...(this.player.alive ? [] : [this.player.view]),
      ...this.furnitureSprites.filter(
        (sprite) => this.isTopFurnitureSprite(sprite) && this.isTripwire(sprite.x, sprite.y),
      ),
    ];
    for (const view of exemptViews) view.blendMode = "erase";
    renderer.render({
      container: this.spriteView,
      target: this.visionMask,
      clear: false,
    });
    for (const view of exemptViews) view.blendMode = "normal";

    const drawnUnderObjectsViews: Container[] = [
      ...this.drawnUnderObjectsSprites,
      ...this.tunnelLowerHalfSprites,
    ];
    const erasedViews = [
      this.wallView,
      ...this.spriteView.children.filter((view) => !drawnUnderObjectsViews.includes(view)),
    ];
    for (const view of erasedViews) view.blendMode = "erase";
    renderer.render({ container: this.floorMask, target: this.drawnUnderObjectsMask });
    renderer.render({
      container: this.wallView,
      target: this.drawnUnderObjectsMask,
      clear: false,
    });
    renderer.render({
      container: this.spriteView,
      target: this.drawnUnderObjectsMask,
      clear: false,
    });
    for (const view of erasedViews) view.blendMode = "normal";
  }

  addProjectile(projectile: Projectile) {
    this.projectiles.push(projectile);
    this.spriteView.addChild(projectile.view);
  }

  addDart(dart: Dart) {
    this.darts.push(dart);
    if (dart.isAttached) {
      this.player.view.addChild(dart.view);
    } else {
      this.spriteView.addChild(dart.view);
    }
  }

  destroyAttachedDarts() {
    for (const dart of this.darts) {
      if (dart.isAttached) dart.view.destroy();
    }
  }

  getTileCenter(x: number, y: number) {
    const { tx, ty } = this.getTile(x, y);
    return this.getCenterByTile(tx, ty);
  }

  getTileCenterInFront(x: number, y: number, facing: Facing) {
    const angle = (facing * Math.PI) / 2;
    return this.getTileCenter(
      x + Math.round(Math.cos(angle)) * this.tileSize,
      y + Math.round(Math.sin(angle)) * this.tileSize,
    );
  }

  getTileCentersInRect(left: number, top: number, width: number, height: number) {
    const s = this.tileSize;
    const centers: { x: number; y: number }[] = [];
    for (let ty = Math.floor(top / s); ty <= Math.floor((top + height - 1e-6) / s); ty++) {
      for (let tx = Math.floor(left / s); tx <= Math.floor((left + width - 1e-6) / s); tx++) {
        centers.push(this.getCenterByTile(tx, ty));
      }
    }
    return centers;
  }

  findPath(fromX: number, fromY: number, toX: number, toY: number) {
    const from = this.getTile(fromX, fromY);
    const to = this.getTile(toX, toY);
    if (from.tx === to.tx && from.ty === to.ty) return [];
    const path = finder.findPath(
      from.tx,
      from.ty,
      to.tx,
      to.ty,
      this.pathfindingGrid.clone(),
    );
    if (!path.length) return [];
    return smoothenPath(this.pathfindingGrid, path)
      .slice(1)
      .map(([tx, ty]) => this.getCenterByTile(tx, ty));
  }

  findPathsWithinSteps(x: number, y: number, maxSteps: number) {
    const { nodes, steps, parents } = this.findNodesWithinSteps(x, y, maxSteps);
    const { width, height } = this.pathfindingGrid;
    return nodes.map((end) => {
      const path: { x: number; y: number }[] = [];
      for (let node: PF.Node | undefined = end; node; node = parents.get(node)) {
        path.unshift(this.getCenterByTile(node.x, node.y));
      }
      return {
        path,
        isAtEdge:
          end.x === 0 ||
          end.y === 0 ||
          end.x === width - 1 ||
          end.y === height - 1,
        hasUnreachedNeighbor: this.pathfindingGrid
          .getNeighbors(end, PF.DiagonalMovement.OnlyWhenNoObstacles)
          .some((neighbor) => !steps.has(neighbor)),
      };
    });
  }

  findVehiclePath(
    x: number,
    y: number,
    facing: Facing,
    isTarget: (x: number, y: number, facing: Facing) => boolean,
  ) {
    interface Move {
      x: number;
      y: number;
      facing: Facing;
      corner: { x: number; y: number } | null;
      cost: number;
      parent: Move | null;
      target: { x: number; y: number } | null;
    }
    const open: Move[] = [
      { ...this.getTileCenter(x, y), facing, corner: null, cost: 0, parent: null, target: null },
    ];
    const visited = new Set<string>();
    while (open.length) {
      const move = open.reduce((a, b) => (b.cost < a.cost ? b : a));
      open.splice(open.indexOf(move), 1);
      if (move.target) {
        const path: { x: number; y: number; facing: Facing }[] = [];
        for (let pathMove = move; pathMove.parent; pathMove = pathMove.parent) {
          path.unshift({ x: pathMove.x, y: pathMove.y, facing: pathMove.facing });
          if (pathMove.corner) path.unshift({ ...pathMove.corner, facing: pathMove.parent.facing });
        }
        return { path, target: move.target };
      }

      const key = `${move.x},${move.y},${move.facing}`;
      if (visited.has(key)) continue;
      visited.add(key);

      const forward = this.getTileCenterInFront(move.x, move.y, move.facing);
      const backward = this.getTileCenterInFront(move.x, move.y, getOppositeFacing(move.facing));
      const fork = this.getTileCenterInFront(forward.x, forward.y, move.facing);
      const nextMoves = [
        {
          ...forward,
          facing: move.facing,
          corner: null,
          clearance: [forward],
          cost: 1,
          target: isTarget(fork.x, fork.y, move.facing) ? fork : null,
        },
        { ...backward, facing: move.facing, corner: null, clearance: [backward], cost: 2, target: null },
        ...[getClockwiseFacing(move.facing), getCounterclockwiseFacing(move.facing)].flatMap((sideFacing) => {
          const turnFacing = getOppositeFacing(sideFacing);
          const side = this.getTileCenterInFront(move.x, move.y, sideFacing);
          const forwardEnd = this.getTileCenterInFront(forward.x, forward.y, sideFacing);
          const forkSwing = this.getTileCenterInFront(fork.x, fork.y, sideFacing);
          const backwardEnd = this.getTileCenterInFront(backward.x, backward.y, sideFacing);
          const backwardFork = this.getTileCenterInFront(backward.x, backward.y, turnFacing);
          const backwardForkSwing = this.getTileCenterInFront(move.x, move.y, turnFacing);
          return [
            {
              ...forwardEnd,
              facing: sideFacing,
              corner: forward,
              clearance: [forward, side, forwardEnd, fork, forkSwing],
              cost: 1,
              target: null,
            },
            {
              ...backwardEnd,
              facing: turnFacing,
              corner: backward,
              clearance: [backward, side, backwardEnd, backwardFork, backwardForkSwing],
              cost: 2,
              target: null,
            },
          ];
        }),
      ];
      for (const nextMove of nextMoves) {
        if (visited.has(`${nextMove.x},${nextMove.y},${nextMove.facing}`)) continue;
        if (!nextMove.clearance.every((tileCenter) => this.isWalkable(tileCenter.x, tileCenter.y))) continue;
        open.push({ ...nextMove, cost: move.cost + nextMove.cost, parent: move });
      }
    }
    return null;
  }

  private findNodesWithinSteps(x: number, y: number, maxSteps: number) {
    const { tx, ty } = this.getTile(x, y);
    const start = this.pathfindingGrid.getNodeAt(tx, ty);
    const steps = new Map([[start, 0]]);
    const parents = new Map<PF.Node, PF.Node>();
    const nodes = [start];
    for (const node of nodes) {
      const nodeSteps = steps.get(node)!;
      if (nodeSteps === maxSteps) continue;
      for (const neighbor of this.pathfindingGrid.getNeighbors(
        node,
        PF.DiagonalMovement.OnlyWhenNoObstacles,
      )) {
        if (steps.has(neighbor)) continue;
        steps.set(neighbor, nodeSteps + 1);
        parents.set(neighbor, node);
        nodes.push(neighbor);
      }
    }
    return { nodes, steps, parents };
  }

  getTileIdAt(x: number, y: number): number {
    const i = this.getTileIndex(x, y);
    return i === undefined ? -1 : (this.tileIds[i].at(-1) ?? -1);
  }

  removeTile(x: number, y: number) {
    const i = this.getTileIndex(x, y)!;
    this.tileIds[i].pop();
    this.facings[i].pop();
    const sprite = this.findFurnitureSprite(x, y);
    if (sprite) {
      this.furnitureSprites.splice(this.furnitureSprites.indexOf(sprite), 1);
      sprite.destroy();
    }
    if (this.hasTag(x, y, TileTagName.DrawnUnderObjects)) {
      this.drawnUnderObjectsSprites.push(this.findFurnitureSprite(x, y)!);
    }
    const { tx, ty } = this.getTile(x, y);
    const walkable = this.isWalkable(x, y);
    this.pathfindingGrid.setWalkableAt(tx, ty, walkable);
    this.field.setWalkableAt(x, y, walkable);
  }

  breakGlassInTrajectory(fromX: number, fromY: number, toX: number, toY: number) {
    const brokenGlassTileId = [...tileIdsByTagName.get(TileTagName.BrokenGlass)!][0];
    const dx = toX - fromX;
    const dy = toY - fromY;
    const pixelCount = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
    for (let i = 0; i <= pixelCount; i++) {
      const x = fromX + (dx * i) / pixelCount;
      const y = fromY + (dy * i) / pixelCount;
      if (!this.hasTag(x, y, TileTagName.Glass)) continue;

      const tileIds = this.tileIds[this.getTileIndex(x, y)!];
      tileIds[tileIds.length - 1] = brokenGlassTileId;
      const sprite = this.findFurnitureSprite(x, y)!;
      sprite.texture = getTileTexture(brokenGlassTileId);
      this.drawnUnderObjectsSprites.push(sprite);

      const { tx, ty } = this.getTile(x, y);
      const walkable = this.isWalkable(x, y);
      this.pathfindingGrid.setWalkableAt(tx, ty, walkable);
      this.field.setWalkableAt(x, y, walkable);

      const tileCenter = this.getTileCenter(x, y);
      const dist = Math.hypot(dx, dy);
      this.particles.addShatter(tileCenter.x, tileCenter.y, this.tileSize, dx / dist, dy / dist);
    }
  }

  findFurnitureSprite(x: number, y: number) {
    const center = this.getTileCenter(x, y);
    return this.furnitureSprites
      .filter((sprite) => sprite.x === center.x && sprite.y === center.y)
      .at(-1);
  }

  private isTopFurnitureSprite(sprite: Sprite) {
    return this.findFurnitureSprite(sprite.x, sprite.y) === sprite;
  }

  getFacingAt(x: number, y: number): Facing {
    const i = this.getTileIndex(x, y);
    if (i == null) return Facing.East;
    return this.facings[i].at(-1) ?? Facing.East;
  }

  isTransparent(x: number, y: number): boolean {
    if (this.getTileIdAt(x, y) !== -1) {
      return this.hasTag(x, y, TileTagName.Transparent);
    }
    return this.getLayoutValueAt(x, y) !== LayoutValue.Wall;
  }

  isMimicTarget(x: number, y: number): boolean {
    return this.hasTag(x, y, TileTagName.MimicTarget);
  }

  isTripwire(x: number, y: number): boolean {
    return this.hasTag(x, y, TileTagName.Tripwire);
  }

  isTunnel(x: number, y: number): boolean {
    return this.hasTag(x, y, TileTagName.Tunnel) || this.hasTag(x, y, TileTagName.TunnelExit);
  }

  isWalkable(x: number, y: number): boolean {
    if (this.getTileIndex(x, y) === undefined) return true;
    if (this.getTileIdAt(x, y) !== -1) {
      return this.hasTag(x, y, TileTagName.Walkable);
    }
    return this.getLayoutValueAt(x, y) === LayoutValue.Floor;
  }

  hasTag(x: number, y: number, tagName: TileTagName): boolean {
    return hasTileTag(this.getTileIdAt(x, y), tagName);
  }

  countTilesWithTag(tagName: TileTagName): number {
    return this.tileIds.filter((tileIds) => hasTileTag(tileIds.at(-1) ?? -1, tagName)).length;
  }

  hadTag(tagName: TileTagName): boolean {
    return [...this.originalTileIds].some((tileId) => hasTileTag(tileId, tagName));
  }

  isWall(x: number, y: number): boolean {
    return this.getLayoutValueAt(x, y) === LayoutValue.Wall;
  }

  isFloor(x: number, y: number): boolean {
    return this.getLayoutValueAt(x, y) === LayoutValue.Floor;
  }

  private getLayoutValueAt(x: number, y: number): number {
    const i = this.getTileIndex(x, y);
    return i === undefined ? 0 : this.layoutValues[i];
  }

  private createPathfindingGrid(): PF.Grid {
    const grid = new PF.Grid(this.cols, this.rows);
    for (let ty = 0; ty < this.rows; ty++) {
      for (let tx = 0; tx < this.cols; tx++) {
        const center = this.getCenterByTile(tx, ty);
        grid.setWalkableAt(tx, ty, this.isWalkable(center.x, center.y));
      }
    }
    return grid;
  }

  private getTileIndex(x: number, y: number): number | undefined {
    const { tx, ty } = this.getTile(x, y);
    if (tx < 0 || ty < 0 || tx >= this.cols || ty >= this.rows) return undefined;
    return ty * this.cols + tx;
  }

  private getTile(x: number, y: number) {
    return { tx: Math.floor(x / this.tileSize), ty: Math.floor(y / this.tileSize) };
  }

  private getCenterByTile(tx: number, ty: number) {
    return { x: (tx + 0.5) * this.tileSize, y: (ty + 0.5) * this.tileSize };
  }

  private drawTiles(
    layer: LayerInstance,
    tiles = [...layer.autoLayerTiles, ...layer.gridTiles],
  ) {
    const s = layer.__gridSize;
    const view = new Container<Sprite>();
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
  for (let ty = 0; ty < layer.__cHei; ty++) {
    for (let tx = 0; tx < layer.__cWid; tx++) {
      if (!isWall(layer, tx, ty)) continue;
      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const rect = getTileRect(
            tileset,
            getWallTileId(
              isWall(layer, tx + sx, ty),
              isWall(layer, tx, ty + sy),
              isWall(layer, tx + sx, ty + sy),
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
            (tx + 0.5) * s + (sx * s) / 4,
            (ty + 0.5) * s + (sy * s) / 4,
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
    if (isDiagonalWall) return 41;
    return sy < 0 ? 34 : 50;
  }
  if (isHorizontalWall) return sy < 0 ? 33 : 49;
  if (isVerticalWall) return 40;
  return sy < 0 ? 32 : 48;
}

function isWall(layer: LayerInstance, tx: number, ty: number) {
  if (tx < 0 || ty < 0 || tx >= layer.__cWid || ty >= layer.__cHei) return true;
  return layer.intGridCsv[ty * layer.__cWid + tx] === LayoutValue.Wall;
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
    return getOppositeFacing(facing);
  }
  return facing;
}

function getOppositeFacing(facing: Facing): Facing {
  return (facing + 2) % 4;
}

function getClockwiseFacing(facing: Facing): Facing {
  return (facing + 1) % 4;
}

function getCounterclockwiseFacing(facing: Facing): Facing {
  return (facing + 3) % 4;
}
