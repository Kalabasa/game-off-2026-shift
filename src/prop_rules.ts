import { Facing, Tile } from "./constants";
import type { Room } from "./room";

type PlacementRule = (
  room: Room,
  cx: number,
  cy: number,
  facing: Facing,
) => number;

const placementRules: Partial<Record<Tile, PlacementRule>> = {
  [Tile.Chair]: (room, cx, cy, facing) => {
    if (isTileInFront(room, cx, cy, facing, Tile.Desk)) return 1;
    if (getDistanceToNearestTile(room, cx, cy, Tile.Desk, 1) <= 1) return 2;
    return 5;
  },
};

export function calcDetectRadius(
  room: Room,
  cx: number,
  cy: number,
  tile: Tile,
  facing: Facing,
): number {
  return placementRules[tile]?.(room, cx, cy, facing) ?? 1;
}

function isTileInFront(
  room: Room,
  cx: number,
  cy: number,
  facing: Facing,
  tile: Tile,
) {
  const front = getCellInFront(cx, cy, facing);
  return room.getTileAt(front.cx, front.cy) === tile;
}

function getDistanceToNearestTile(
  room: Room,
  cx: number,
  cy: number,
  tile: Tile,
  maxDist: number,
) {
  let nearest = Infinity;
  for (let r = 0; r <= maxDist && nearest > r; r++) {
    for (let i = -r; i <= r; i++) {
      for (const [x, y] of [
        [cx + i, cy - r],
        [cx + i, cy + r],
        [cx - r, cy + i],
        [cx + r, cy + i],
      ]) {
        if (room.getTileAt(x, y) === tile)
          nearest = Math.min(nearest, Math.hypot(x - cx, y - cy));
      }
    }
  }
  return nearest <= maxDist ? nearest : Infinity;
}

function getCellInFront(cx: number, cy: number, facing: Facing) {
  const angle = (facing * Math.PI) / 2;
  return {
    cx: cx + Math.round(Math.cos(angle)),
    cy: cy + Math.round(Math.sin(angle)),
  };
}
