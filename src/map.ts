import { Graphics } from "pixi.js";
import { BLACK, DARK_RED, FLOOR, PLAYER, PLAYER_DARK, RED, VISION_LIGHT } from "./colors";
import { LayerName, LayoutValue, TileTagName } from "./constants";
import { findLevelAt, project } from "./ldtk";
import type { Level } from "./LdtkJson";
import { hasTileTag } from "./room";

const MAP_SCALE_X = 6 / 320;
const MAP_SCALE_Y = 4 / 192;

const levels = project.levels.filter((l) => l.worldDepth === 0);
const left = Math.min(...levels.map((l) => l.worldX));
const top = Math.min(...levels.map((l) => l.worldY));
const right = Math.max(...levels.map((l) => l.worldX));
const bottom = Math.max(...levels.map((l) => l.worldY));

const connections: [Level, Level][] = [];
const levelsWithDepthExit = new Set<Level>();
for (const level of levels) {
  const layers = level.layerInstances!;
  const grid = layers.find((l) => l.__identifier === LayerName.Layout)!;
  const furniture = layers.find((l) => l.__identifier === LayerName.Furniture)!;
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
    const isWalkable =
      tileIds[i] != null
        ? hasTileTag(tileIds[i], TileTagName.Walkable)
        : grid.intGridCsv[i] === LayoutValue.Floor;
    if (!isWalkable) continue;

    const next = findLevelAt(
      level.worldX + (tx + 0.5 + tileDx) * size,
      level.worldY + (ty + 0.5 + tileDy) * size,
      level.worldDepth,
    );
    if (next && next.uid > level.uid) connectedLevels.add(next);
  }
  for (const next of connectedLevels) connections.push([level, next]);
}

export class WorldMap {
  readonly view = new Graphics();
  readonly width = (right - left) * MAP_SCALE_X + 6;
  readonly height = (bottom - top) * MAP_SCALE_Y + 4;
  private readonly exploredLevelUids = new Set<number>();
  private currentLevel: Level | undefined;

  addExploredLevel(level: Level) {
    this.exploredLevelUids.add(level.uid);
    this.draw();
  }

  setCurrentLevel(level: Level) {
    this.currentLevel = level;
    this.draw();
  }

  private draw() {
    this.view.clear();

    for (const level of levels) {
      this.view
        .rect(
          (level.worldX - left) * MAP_SCALE_X,
          (level.worldY - top) * MAP_SCALE_Y,
          6,
          4,
        )
        .fill(this.exploredLevelUids.has(level.uid) ? PLAYER_DARK : FLOOR)
        .stroke({ color: BLACK, width: 1, alignment: 1 });
    }

    for (const [level, next] of connections) {
      const levelCenter = getMapCenter(level);
      const nextCenter = getMapCenter(next);
      this.view
        .moveTo(levelCenter.x, levelCenter.y)
        .lineTo(nextCenter.x, nextCenter.y)
        .stroke({ color: PLAYER, width: 1 });
    }

    for (const level of levelsWithDepthExit) {
      const center = getMapCenter(level);
      this.view.rect(center.x - 1.5, center.y - 1.5, 3, 3).fill(VISION_LIGHT);
    }

    if (!this.currentLevel) return;
    const center = getMapCenter(this.currentLevel);
    this.view
      .rect(center.x - 1.5, center.y - 1.5, 3, 3)
      .fill(this.currentLevel.worldDepth === 0 ? RED : DARK_RED);
  }
}

function getMapCenter(level: Level) {
  return {
    x: (level.worldX - left) * MAP_SCALE_X + 3,
    y: (level.worldY - top) * MAP_SCALE_Y + 2,
  };
}
