import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { BLACK, FLOOR, HIGHLIGHT, PLAYER, PLAYER_DARK, RED, FURNITURE_DARK } from "./colors";
import { LayerName, LayoutValue, LevelFieldName, TileTagName } from "./constants";
import { findLevel, findLevelAt, project } from "./ldtk";
import type { Level } from "./LdtkJson";
import { Preconditions } from "./preconditions";
import { hasTileTag } from "./room";

const MAP_SCALE_X = 7 / 320;
const MAP_SCALE_Y = 5 / 192;

const levels = project.levels.filter((l) => l.worldDepth === 0);
const left = Math.min(...levels.map((l) => l.worldX));
const top = Math.min(...levels.map((l) => l.worldY));
const right = Math.max(...levels.map((l) => l.worldX));
const bottom = Math.max(...levels.map((l) => l.worldY));

const exitLevels = new Set(
  levels.filter(
    (level) =>
      Preconditions.require(
        level.fieldInstances.find((f) => f.__identifier === LevelFieldName.Exit),
      ).__value as boolean,
  ),
);

const specimenLevels = project.levels.filter((level) =>
  Preconditions.require(level.layerInstances).some(
    (layer) =>
      layer.__identifier === LayerName.Furniture &&
      layer.gridTiles.some((t) => hasTileTag(t.t, TileTagName.Specimen)),
  ),
);

const connectedLevelsByLevel = new Map<Level, Set<Level>>();
const levelsWithDepthExit = new Set<Level>();
for (const level of levels) {
  const layers = Preconditions.require(level.layerInstances);
  const grid = Preconditions.require(
    layers.find((l) => l.__identifier === LayerName.Layout),
  );
  const furniture = Preconditions.require(
    layers.find((l) => l.__identifier === LayerName.Furniture),
  );
  const size = grid.__gridSize;

  const tileIds: number[] = [];
  for (const t of furniture.gridTiles) {
    tileIds[(t.px[1] / size) * grid.__cWid + t.px[0] / size] = t.t;
    if (
      hasTileTag(t.t, TileTagName.StairUp) ||
      hasTileTag(t.t, TileTagName.StairDown) ||
      hasTileTag(t.t, TileTagName.HoleDown)
    ) {
      levelsWithDepthExit.add(level);
    }
  }

  const edgeExits: { tx: number; ty: number; tileDx: number; tileDy: number }[] = [];
  for (let tx = 0; tx < grid.__cWid; tx++) {
    edgeExits.push({ tx, ty: 0, tileDx: 0, tileDy: -1 });
    edgeExits.push({ tx, ty: grid.__cHei - 1, tileDx: 0, tileDy: 1 });
  }
  for (let ty = 0; ty < grid.__cHei; ty++) {
    edgeExits.push({ tx: 0, ty, tileDx: -1, tileDy: 0 });
    edgeExits.push({ tx: grid.__cWid - 1, ty, tileDx: 1, tileDy: 0 });
  }

  const connectedLevels = new Set<Level>();
  for (const { tx, ty, tileDx, tileDy } of edgeExits) {
    const i = ty * grid.__cWid + tx;
    const isPassable =
      tileIds[i] != null
        ? hasTileTag(tileIds[i], TileTagName.Walkable) ||
          hasTileTag(tileIds[i], TileTagName.Tunnel) ||
          hasTileTag(tileIds[i], TileTagName.TunnelExit)
        : grid.intGridCsv[i] === LayoutValue.Floor;
    if (!isPassable) continue;

    const next = findLevelAt(
      level.worldX + (tx + 0.5 + tileDx) * size,
      level.worldY + (ty + 0.5 + tileDy) * size,
      level.worldDepth,
    );
    if (next) connectedLevels.add(next);
  }
  connectedLevelsByLevel.set(level, connectedLevels);
}

const connections: [Level, Level][] = [];
for (const [level, connectedLevels] of connectedLevelsByLevel) {
  for (const next of connectedLevels) {
    if (next.uid > level.uid && connectedLevelsByLevel.get(next)?.has(level)) {
      connections.push([level, next]);
    }
  }
}

export type WorldMapSaveData = { exploredLevelUids: number[] };

export class WorldMap {
  readonly view = new Container();
  private readonly graphics = new Graphics();
  private readonly playerSprite = new Sprite({
    texture: Texture.WHITE,
    width: 2,
    height: 2,
  });
  readonly width = (right - left) * MAP_SCALE_X + 6;
  readonly height = (bottom - top) * MAP_SCALE_Y + 4;
  private readonly exploredLevelUids = new Set<number>();
  private currentLevel: Level | undefined;

  constructor(private readonly rescuedSpecimens: ReadonlySet<number>) {
    this.view.addChild(this.graphics, this.playerSprite);
  }

  getSaveData(): WorldMapSaveData {
    return { exploredLevelUids: [...this.exploredLevelUids] };
  }

  restoreSaveData(data: Partial<WorldMapSaveData>) {
    if (!data.exploredLevelUids) return;

    this.exploredLevelUids.clear();
    for (const uid of data.exploredLevelUids) {
      if (findLevel(uid)) this.exploredLevelUids.add(uid);
    }
    this.draw();
  }

  addExploredLevel(level: Level) {
    this.exploredLevelUids.add(level.uid);
    this.draw();
  }

  setCurrentLevel(level: Level) {
    this.currentLevel = level;
    this.draw();
  }

  render() {
    const isPlayerDark = performance.now() % 1000 >= 500;
    this.playerSprite.tint = isPlayerDark ? PLAYER_DARK : PLAYER;
    const mapLevel =
      this.currentLevel &&
      findLevelAt(this.currentLevel.worldX, this.currentLevel.worldY, 0);
    this.playerSprite.visible = !(
      isPlayerDark &&
      mapLevel &&
      (levelsWithDepthExit.has(mapLevel) || exitLevels.has(mapLevel))
    );
  }

  private draw() {
    this.graphics.clear();

    for (const level of levels) {
      if (this.isLevelHidden(level)) continue;
      this.graphics
        .rect(
          (level.worldX - left) * MAP_SCALE_X,
          (level.worldY - top) * MAP_SCALE_Y,
          6,
          4,
        )
        .fill(this.exploredLevelUids.has(level.uid) ? HIGHLIGHT : FURNITURE_DARK)
        .stroke({ width: 1, color: BLACK, alignment: 0 });
    }

    for (const [level, next] of connections) {
      if (this.isLevelHidden(level) && this.isLevelHidden(next)) continue;
      const levelCenter = getMapCenter(level);
      const nextCenter = getMapCenter(next);
      if (levelCenter.y === nextCenter.y) {
        this.graphics.rect(
          Math.min(levelCenter.x, nextCenter.x) + 3,
          levelCenter.y - 1,
          Math.abs(nextCenter.x - levelCenter.x) - 6,
          2,
        );
      } else {
        this.graphics.rect(
          levelCenter.x - 1,
          Math.min(levelCenter.y, nextCenter.y) + 2,
          2,
          Math.abs(nextCenter.y - levelCenter.y) - 4,
        );
      }
      this.graphics.fill(
        this.exploredLevelUids.has(level.uid) ||
          this.exploredLevelUids.has(next.uid)
          ? HIGHLIGHT
          : FURNITURE_DARK,
      );
    }

    for (const level of levelsWithDepthExit) {
      if (this.isLevelHidden(level)) continue;
      const center = getMapCenter(level);
      this.graphics
        .rect(center.x, center.y - 1, 1, 1)
        .rect(center.x - 1, center.y, 2, 1)
        .fill(FLOOR);
    }

    for (const level of exitLevels) {
      if (this.isLevelHidden(level)) continue;
      const center = getMapCenter(level);
      this.graphics.rect(center.x - 1, center.y - 1, 2, 2).fill(RED);
    }

    for (const level of specimenLevels) {
      if (
        this.rescuedSpecimens.has(level.uid) ||
        !this.exploredLevelUids.has(level.uid)
      ) {
        continue;
      }
      const mapLevel = findLevelAt(level.worldX, level.worldY, 0);
      if (!mapLevel || this.isLevelHidden(mapLevel)) continue;
      const center = getMapCenter(mapLevel);
      this.graphics.rect(center.x + 2, center.y + 1, 1, 1).fill(PLAYER);
    }

    if (!this.currentLevel) return;
    const center = getMapCenter(this.currentLevel);
    this.playerSprite.position.set(center.x - 1, center.y - 1);
  }

  private isLevelHidden(level: Level) {
    const isHiddenFromMap = Preconditions.require(
      level.fieldInstances.find(
        (f) => f.__identifier === LevelFieldName.HideFromMap,
      ),
    ).__value as boolean;
    return isHiddenFromMap && !this.exploredLevelUids.has(level.uid);
  }
}

function getMapCenter(level: Level) {
  return {
    x: (level.worldX - left) * MAP_SCALE_X + 3,
    y: (level.worldY - top) * MAP_SCALE_Y + 2,
  };
}
