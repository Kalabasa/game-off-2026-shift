import {
  Container,
  Rectangle,
  RenderTexture,
  Sprite,
  Texture,
  type Renderer,
} from "pixi.js";
import { Preconditions } from "./preconditions";
import { GLASS_BREAK_SOUND, playSound } from "./sound";
import {
  CINEMATIC,
  EntityName,
  Facing,
  ForkliftFieldName,
  GuardFieldName,
  LayerName,
  LayoutValue,
  RectRegionFieldName,
  TileTagName,
} from "./constants";
import type { Creature } from "./creature";
import { Decoy } from "./decoy";
import type { Enemy } from "./enemy";
import { Forklift } from "./forklift";
import { Guard } from "./guard";
import { getTilesetTexture, project } from "./ldtk";
import { Pathfinder } from "./path";
import type { LayerInstance, Level, TilesetDefinition } from "./LdtkJson";
import { EggState, type Player } from "./player";
import { PotentialField } from "./potential";
import { Launchers, type Projectile } from "./launcher";
import type { Dart } from "./dart";
import { Tripwires } from "./tripwire";
import { Particles } from "./particles";
import { Ghosts } from "./ghost";
import { Vision } from "./vision";
import { SurfaceFilter } from "./postprocess";
import { DetectionCircle, MimicIndicators } from "./mimic_overlay";
import { InteractableIndicator } from "./interact";
import { Specimens } from "./specimen";
import { Eggs } from "./egg";
import { MechSwitches } from "./switch";

const tilesDef = Preconditions.require(
  project.defs.layers.find((l) => l.identifier === LayerName.Furniture),
);
const tileset = Preconditions.require(
  project.defs.tilesets.find((t) => t.uid === tilesDef.tilesetDefUid),
);
const facingsByTileId = new Map<number, Facing>();
const tileIdsByTagName = new Map(
  tileset.enumTags.map((tag) => [tag.enumValueId, new Set(tag.tileIds)]),
);
const texturesByTileId = new Map<number, Texture>();
const lowerHalfTexturesByTileId = new Map<number, Texture>();
const upperHalfTexturesByTileId = new Map<number, Texture>();
const visionMask = RenderTexture.create({ width: 1, height: 1, dynamic: true });
const drawnUnderObjectsMask = RenderTexture.create({ width: 1, height: 1, dynamic: true });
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
      const { source, frame } = Preconditions.require(texturesByTileId.get(tileId));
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
  return Preconditions.require(texturesByTileId.get(tileId));
}

export function hasTileTag(tileId: number, tagName: string): boolean {
  return tileIdsByTagName.get(tagName)?.has(tileId) ?? false;
}

export function findMimicTargetWithTag(tagName: string): number {
  return Preconditions.require(
    [...Preconditions.require(tileIdsByTagName.get(tagName))].find((id) =>
      hasTileTag(id, TileTagName.MimicTarget),
    ),
  );
}

export function countMimicTargets(): number {
  const mimicTargets = Preconditions.require(tileIdsByTagName.get(TileTagName.MimicTarget));
  return new Set([...mimicTargets].map((id) => findTileIdWithFacing(id, Facing.East))).size;
}

export function countSpecimens(): number {
  return project.levels.filter((level) =>
    Preconditions.require(level.layerInstances).some(
      (layer) =>
        layer.__identifier === LayerName.Furniture &&
        layer.gridTiles.some((t) => hasTileTag(t.t, TileTagName.Specimen)),
    ),
  ).length;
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
  return Preconditions.require(
    [...Preconditions.require(tileIdsByTagName.get(TileTagName.LauncherFiring))].find(
      (id) => getTileFacing(id) === facing,
    ),
  );
}

export class Room {
  readonly view = new Container();
  readonly tileSize: number;
  readonly enemies: Enemy[] = [];
  readonly creatures: Creature[] = [];
  readonly regions: { x: number; y: number; width: number; height: number; name: string }[] = [];
  readonly projectiles: Projectile[] = [];
  private readonly darts: Dart[] = [];
  readonly field: PotentialField;
  private readonly tripwires: Tripwires;
  private readonly launchers: Launchers;
  private readonly specimens: Specimens;
  private readonly eggs: Eggs;
  readonly particles = new Particles();
  private readonly ghosts = new Ghosts();
  private readonly mechSwitches = new MechSwitches();
  private readonly cols: number;
  private readonly rows: number;
  readonly pathfinder = new Pathfinder(this);
  private readonly facings: Facing[][];
  private readonly tileIds: number[][];
  private readonly originalTileIds: Set<number>;
  private readonly layoutValues: number[];
  private readonly floorMask: Container;
  private readonly wallView: Container;
  readonly vision: Vision;
  private readonly detectionCircle: DetectionCircle;
  private readonly interactableIndicator = new InteractableIndicator();
  private readonly mimicIndicators = new MimicIndicators();
  private readonly spriteView = new Container({ sortableChildren: true });
  private readonly furnitureSprites: Sprite[];
  private readonly tunnelLengths: { sprites: Sprite[]; revealedFrames: number | null }[] = [];
  private readonly tunnelLowerHalfSprites: Sprite[] = [];
  private readonly drawnUnderObjectsSprites: Sprite[];
  private readonly surfaceFilters = new Map<Container, SurfaceFilter>();

  constructor(
    readonly level: Level,
    readonly player: Player,
  ) {
    this.creatures.push(player);
    const layers = level.layerInstances ?? [];
    const grid = Preconditions.require(layers.find((l) => l.__identifier === LayerName.Layout));
    const furniture = Preconditions.require(
      layers.find((l) => l.__identifier === LayerName.Furniture),
    );
    this.tileSize = grid.__gridSize;
    this.cols = grid.__cWid;
    this.rows = grid.__cHei;
    this.facings = Array.from({ length: this.cols * this.rows }, () => []);
    this.tileIds = Array.from({ length: this.cols * this.rows }, () => []);
    this.layoutValues = grid.intGridCsv;
    for (const t of furniture.gridTiles) {
      const i = Preconditions.require(this.getTileIndex(t.px[0], t.px[1]));
      this.facings[i].push(flipFacing(facingsByTileId.get(t.t) ?? Facing.East, t.f));
      this.tileIds[i].push(t.t);
    }
    this.originalTileIds = new Set(this.tileIds.flat());
    visionMask.resize(level.pxWid, level.pxHei);
    drawnUnderObjectsMask.resize(level.pxWid, level.pxHei);
    this.vision = new Vision(this, visionMask, drawnUnderObjectsMask);
    this.floorMask = this.drawTiles(
      grid,
      grid.autoLayerTiles.filter((t) => hasTileTag(t.t, TileTagName.DrawnUnderObjects)),
    );
    this.wallView = drawWalls(grid);

    for (const layer of layers) {
      for (const e of layer.entityInstances) {
        if (e.__identifier === EntityName.RectRegion) {
          this.regions.push({
            x: e.px[0],
            y: e.px[1],
            width: e.width,
            height: e.height,
            name: Preconditions.require(
              e.fieldInstances.find(
                (f) => f.__identifier === RectRegionFieldName.Name,
              ),
            ).__value as string,
          });
          continue;
        }
        if (e.__identifier === EntityName.Forklift) {
          const tilePos = this.getTilePos(e.px[0], e.px[1]);
          const { cx: tx, cy: ty } = Preconditions.require(
            e.fieldInstances.find(
              (f) => f.__identifier === ForkliftFieldName.Dropoff,
            ),
          ).__value as { cx: number; cy: number };
          this.enemies.push(
            new Forklift(
              tilePos.x,
              tilePos.y,
              this.getPosByTile(tx, ty),
            ),
          );
          continue;
        }
        if (e.__identifier !== EntityName.Guard) continue;
        const center = { x: e.px[0], y: e.px[1] };

        const patrol = (
          Preconditions.require(
            e.fieldInstances.find(
              (f) => f.__identifier === GuardFieldName.Patrol,
            ),
          ).__value as { cx: number; cy: number }[]
        ).map(({ cx: tx, cy: ty }) => this.getPosByTile(tx, ty));

        let facing = (
          Preconditions.require(
            e.fieldInstances.find(
              (f) => f.__identifier === GuardFieldName.Facing,
            ),
          ).__value as { cx: number; cy: number }[]
        ).map(({ cx: tx, cy: ty }) => this.getPosByTile(tx, ty));

        const hasPatrol = patrol.length > 0;

        patrol.push(center);

        if (hasPatrol) {
          facing = facing.slice(1).concat(facing.slice(0, 1));
        }

        this.enemies.push(
          new Guard(
            center.x,
            center.y,
            facing,
            patrol,
          ),
        );
      }
    }
    this.field = new PotentialField(this);
    this.detectionCircle = new DetectionCircle(this);
    this.furnitureSprites = [...this.drawTiles(furniture).children];
    if (CINEMATIC) {
      for (const sprite of this.furnitureSprites) {
        if (this.isTopFurnitureSprite(sprite) && this.hasTag(sprite.x, sprite.y, TileTagName.Tutorial)) {
          sprite.visible = false;
        }
      }
    }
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
    this.specimens = new Specimens(
      this.furnitureSprites.filter(
        (sprite) =>
          this.isTopFurnitureSprite(sprite) && this.hasTag(sprite.x, sprite.y, TileTagName.Specimen),
      ),
    );
    this.eggs = new Eggs(
      this.furnitureSprites.filter(
        (sprite) =>
          this.isTopFurnitureSprite(sprite) &&
          (this.hasTag(sprite.x, sprite.y, TileTagName.EggMap) ||
            this.hasTag(sprite.x, sprite.y, TileTagName.EggCamo) ||
            this.hasTag(sprite.x, sprite.y, TileTagName.EggDecoy)),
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
      const lowerHalfSprite = new Sprite(
        Preconditions.require(lowerHalfTexturesByTileId.get(tileId)),
      );
      lowerHalfSprite.anchor.set(0.5);
      lowerHalfSprite.position.copyFrom(sprite.position);
      lowerHalfSprite.scale.copyFrom(sprite.scale);
      this.tunnelLowerHalfSprites.push(lowerHalfSprite);
      sprite.texture = Preconditions.require(upperHalfTexturesByTileId.get(tileId));
    }

    for (const [tag, state] of player.getEggs()) {
      if (state !== EggState.Got) continue;
      const eggSprites = this.furnitureSprites.filter((sprite) => this.hasTag(sprite.x, sprite.y, tag));
      for (const sprite of eggSprites) this.removeTile(sprite.x, sprite.y);
    }
    if (player.getRescuedSpecimens().has(level.uid)) {
      const specimenSprites = this.furnitureSprites.filter((sprite) =>
        this.hasTag(sprite.x, sprite.y, TileTagName.Specimen),
      );
      for (const sprite of specimenSprites) this.removeTile(sprite.x, sprite.y);
    }

    this.spriteView.addChild(
      ...this.furnitureSprites,
      ...this.tunnelLowerHalfSprites,
      player.view,
      ...this.enemies.map((e) => e.view),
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
      this.detectionCircle.view,
      this.interactableIndicator.view,
      this.mimicIndicators.view,
      ...this.getGuards().map((guard) => guard.aimLineView),
      this.particles.view,
      this.ghosts.view,
      ...this.getGuards().map((guard) => guard.alertEffect.view),
      this.eggs.view,
      this.specimens.view,
      ...this.enemies.map((enemy) => enemy.glow.view),
      player.glow.view,
    );
  }

  update() {
    for (const creature of this.creatures) {
      if (creature !== this.player) creature.update(this);
    }
    for (const enemy of this.enemies) enemy.update(this);
    this.launchers.update(this);
    this.specimens.update();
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
    this.field.update(this, this.enemies, this.player);
    this.tripwires.update(this, this.player);
    this.mechSwitches.update(this);
    this.mimicIndicators.update(this);
    this.particles.update();

    const playerTilePos = this.getTilePos(this.player.x, this.player.y);
    for (const tunnelLength of this.tunnelLengths) {
      if (tunnelLength.revealedFrames != null) {
        tunnelLength.revealedFrames++;
      } else if (
        tunnelLength.sprites.some(
          (sprite) => sprite.x === playerTilePos.x && sprite.y === playerTilePos.y,
        )
      ) {
        tunnelLength.revealedFrames = 0;
      }
    }
  }

  render() {
    for (const enemy of this.enemies) enemy.render(this);
    this.ghosts.render(this);
    this.vision.render(this);
    this.detectionCircle.render(this);
    this.mimicIndicators.render(this);
    this.interactableIndicator.render(this);
    this.tripwires.render();
    this.particles.render();
    for (const dart of this.darts) dart.render();
    for (const projectile of this.projectiles) projectile.render();
    this.launchers.render(this);
    this.specimens.render();
    this.eggs.render();
    this.field.render();

    for (const sprite of this.spriteView.children) sprite.zIndex = sprite.y;

    for (const sprite of this.tunnelLowerHalfSprites) sprite.zIndex = -Infinity;
    for (const sprite of this.drawnUnderObjectsSprites) sprite.zIndex = -Infinity;
    for (const projectile of this.projectiles) projectile.view.zIndex = Infinity;
    if (!this.player.alive || this.player.isEating()) this.player.view.zIndex = Infinity;
    for (const { sprites, revealedFrames } of this.tunnelLengths) {
      const progress = Math.min((revealedFrames ?? 0) / 60, 1);
      for (const sprite of sprites) sprite.alpha = Math.floor(progress * 3) / 3;
    }
  }

  renderVisionMask(renderer: Renderer) {
    renderer.render({ container: this.floorMask, target: visionMask });
    renderer.render({
      container: this.wallView,
      target: visionMask,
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
      target: visionMask,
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
    renderer.render({ container: this.floorMask, target: drawnUnderObjectsMask });
    renderer.render({
      container: this.wallView,
      target: drawnUnderObjectsMask,
      clear: false,
    });
    renderer.render({
      container: this.spriteView,
      target: drawnUnderObjectsMask,
      clear: false,
    });
    for (const view of erasedViews) view.blendMode = "normal";
  }

  renderSurfaceMask(renderer: Renderer, surfaceMask: RenderTexture) {
    const surfaceViews: Container[] = [
      this.player.view,
      ...this.enemies.map((enemy) => enemy.view),
      ...this.tripwires.getSprites(),
    ];
    const erasedViews = this.spriteView.children.filter((view) => !surfaceViews.includes(view));

    for (const view of surfaceViews) {
      let filter = this.surfaceFilters.get(view);
      if (!filter) {
        filter = new SurfaceFilter();
        this.surfaceFilters.set(view, filter);
      }
      filter.setSurfacePosition(view.x, view.y);
      view.filters = filter;
    }
    for (const view of erasedViews) view.blendMode = "erase";
    renderer.render({ container: this.spriteView, target: surfaceMask });
    for (const view of erasedViews) view.blendMode = "normal";
    for (const view of surfaceViews) view.filters = [];
  }

  addProjectile(projectile: Projectile) {
    this.projectiles.push(projectile);
    this.spriteView.addChild(projectile.view);
  }

  addDart(dart: Dart) {
    this.darts.push(dart);
    if (!dart.isAttached) this.spriteView.addChild(dart.view);
  }

  destroyAttachedDarts() {
    for (const dart of this.darts) {
      if (dart.isAttached) dart.view.destroy();
    }
  }

  getGuards() {
    return this.enemies.filter((enemy) => enemy instanceof Guard);
  }

  hasTripwire() {
    return !this.tripwires.isEmpty();
  }

  isTripwireActive() {
    return this.tripwires.isActive();
  }

  toggleMechSwitch(x: number, y: number) {
    this.mechSwitches.toggle(this, x, y);
  }

  addDecoy(decoy: Decoy) {
    const existingDecoy = this.creatures.find(
      (creature): creature is Decoy => creature instanceof Decoy && creature.alive,
    );
    if (existingDecoy) existingDecoy.die();

    this.creatures.push(decoy);
    this.spriteView.addChild(decoy.view);
  }

  removeCreature(creature: Creature) {
    this.creatures.splice(this.creatures.indexOf(creature), 1);
    creature.view.destroy();
  }

  addGuard(guard: Guard) {
    this.enemies.push(guard);
    this.spriteView.addChild(guard.view);
    this.view.addChildAt(guard.aimLineView, this.view.getChildIndex(this.particles.view));
    this.view.addChild(guard.alertEffect.view);
    this.view.addChild(guard.glow.view);
  }

  removeGuard(guard: Guard) {
    this.enemies.splice(this.enemies.indexOf(guard), 1);
    guard.view.destroy();
    guard.aimLineView.destroy();
    guard.alertEffect.view.destroy();
    guard.glow.view.destroy();
  }

  getTilePos(x: number, y: number) {
    const { tx, ty } = this.getTile(x, y);
    return this.getPosByTile(tx, ty);
  }

  getTilePosInFront(x: number, y: number, facing: Facing) {
    const angle = (facing * Math.PI) / 2;
    return this.getTilePos(
      x + Math.round(Math.cos(angle)) * this.tileSize,
      y + Math.round(Math.sin(angle)) * this.tileSize,
    );
  }

  getTilePositionsInRect(left: number, top: number, width: number, height: number) {
    const s = this.tileSize;
    const positions: { x: number; y: number }[] = [];
    for (let ty = Math.floor(top / s); ty <= Math.floor((top + height - 1e-6) / s); ty++) {
      for (let tx = Math.floor(left / s); tx <= Math.floor((left + width - 1e-6) / s); tx++) {
        positions.push(this.getPosByTile(tx, ty));
      }
    }
    return positions;
  }

  getTileIdAt(x: number, y: number): number {
    const i = this.getTileIndex(x, y);
    return i === undefined ? -1 : (this.tileIds[i].at(-1) ?? -1);
  }

  addTile(x: number, y: number, tileId: number, facing: Facing) {
    const i = this.getTileIndex(x, y);
    if (i == null) return;
    this.tileIds[i].push(tileId);
    this.facings[i].push(facing);
    const sprite = new Sprite(getTileTexture(tileId));
    sprite.anchor.set(0.5);
    sprite.position.copyFrom(this.getTilePos(x, y));
    sprite.setSize(this.tileSize, this.tileSize);
    if (facing === Facing.West) sprite.scale.x = -sprite.scale.x;
    this.furnitureSprites.push(sprite);
    this.spriteView.addChild(sprite);
    if (this.hasTag(x, y, TileTagName.DrawnUnderObjects)) {
      this.drawnUnderObjectsSprites.push(sprite);
    }
    if (this.hasTag(x, y, TileTagName.Specimen)) this.specimens.addSprite(sprite);
    this.field.setWalkableAt(x, y, this.isWalkable(x, y));
    this.notifyTileChange();
  }

  removeTile(x: number, y: number) {
    const i = this.getTileIndex(x, y);
    if (i == null) return;
    this.tileIds[i].pop();
    this.facings[i].pop();
    const sprite = this.findFurnitureSprite(x, y);
    if (sprite) {
      this.furnitureSprites.splice(this.furnitureSprites.indexOf(sprite), 1);
      sprite.destroy();
    }
    const lowerSprite = this.findFurnitureSprite(x, y);
    if (lowerSprite && this.hasTag(x, y, TileTagName.DrawnUnderObjects)) {
      this.drawnUnderObjectsSprites.push(lowerSprite);
    }
    this.field.setWalkableAt(x, y, this.isWalkable(x, y));
    this.notifyTileChange();
  }

  private notifyTileChange() {
    this.vision.buildWalls(this);
    for (const walker of [...this.creatures, ...this.enemies]) walker.onTileChange();
  }

  removeUnwalkableTiles(x: number, y: number) {
    while (!this.isWalkable(x, y) && !this.isTunnel(x, y) && this.getTileIdAt(x, y) !== -1) {
      this.removeTile(x, y);
    }
  }

  breakGlassInTrajectory(fromX: number, fromY: number, toX: number, toY: number) {
    const brokenGlassTileId = [...Preconditions.require(tileIdsByTagName.get(TileTagName.BrokenGlass))][0];
    const dx = toX - fromX;
    const dy = toY - fromY;
    const pixelCount = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
    if (pixelCount === 0) return;
    for (let i = 0; i <= pixelCount; i++) {
      const x = fromX + (dx * i) / pixelCount;
      const y = fromY + (dy * i) / pixelCount;
      if (!this.hasTag(x, y, TileTagName.Glass)) continue;

      const tileIds = this.tileIds[Preconditions.require(this.getTileIndex(x, y))];
      tileIds[tileIds.length - 1] = brokenGlassTileId;
      const sprite = this.findFurnitureSprite(x, y);
      if (sprite) {
        sprite.texture = getTileTexture(brokenGlassTileId);
        this.drawnUnderObjectsSprites.push(sprite);
      }

      this.field.setWalkableAt(x, y, this.isWalkable(x, y));
      this.notifyTileChange();

      const tilePos = this.getTilePos(x, y);
      const dist = Math.hypot(dx, dy);
      this.particles.addGlassShatter(tilePos.x, tilePos.y, this.tileSize, dx / dist, dy / dist);
      playSound(GLASS_BREAK_SOUND);
    }
  }

  findFurnitureSprite(x: number, y: number) {
    const center = this.getTilePos(x, y);
    return this.furnitureSprites
      .filter((sprite) => sprite.x === center.x && sprite.y === center.y)
      .at(-1);
  }

  private isTopFurnitureSprite(sprite: Sprite) {
    return this.findFurnitureSprite(sprite.x, sprite.y) === sprite;
  }

  hasFacingAt(x: number, y: number): boolean {
    return facingsByTileId.has(this.getTileIdAt(x, y));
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

  isEatable(x: number, y: number): boolean {
    return (
      this.isMimicTarget(x, y) ||
      this.hasTag(x, y, TileTagName.EggMap) ||
      this.hasTag(x, y, TileTagName.EggCamo) ||
      this.hasTag(x, y, TileTagName.EggDecoy)
    );
  }

  isInteractable(x: number, y: number): boolean {
    return (
      this.isEatable(x, y) ||
      this.hasTag(x, y, TileTagName.Specimen) ||
      (this.hasTag(x, y, TileTagName.MechSwitch) && !this.mechSwitches.isSpent())
    );
  }

  getRegionNameAt(x: number, y: number): string | null {
    const region = this.regions.find(
      (r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height,
    );
    return region?.name ?? null;
  }

  isTripwire(x: number, y: number): boolean {
    return this.hasTag(x, y, TileTagName.Tripwire);
  }

  isTunnel(x: number, y: number): boolean {
    return this.hasTag(x, y, TileTagName.Tunnel) || this.hasTag(x, y, TileTagName.TunnelExit);
  }

  isWalkable(x: number, y: number): boolean {
    if (this.getTileIndex(x, y) === undefined) return false;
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

  hadTile(predicate: (tileId: number) => boolean): boolean {
    return [...this.originalTileIds].some(predicate);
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

  getTileIndex(x: number, y: number): number | undefined {
    const { tx, ty } = this.getTile(x, y);
    if (tx < 0 || ty < 0 || tx >= this.cols || ty >= this.rows) return undefined;
    return ty * this.cols + tx;
  }

  getTile(x: number, y: number) {
    return { tx: Math.floor(x / this.tileSize), ty: Math.floor(y / this.tileSize) };
  }

  getPosByTile(tx: number, ty: number) {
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
          tilesetUid: Preconditions.require(layer.__tilesetDefUid),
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

export function getOppositeFacing(facing: Facing): Facing {
  return (facing + 2) % 4;
}

export function getClockwiseFacing(facing: Facing): Facing {
  return (facing + 1) % 4;
}

export function getCounterclockwiseFacing(facing: Facing): Facing {
  return (facing + 3) % 4;
}
