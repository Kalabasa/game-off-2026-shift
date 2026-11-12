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
    const front = getCellInFront(cx, cy, facing);
    const hasDeskPair =
      room.getTileAt(front.cx, front.cy) === Tile.Desk &&
      room.getFacingAt(front.cx, front.cy) === (facing + 2) % 4;
    const isDeskNearby =
      getDistanceToNearestTile(room, cx, cy, Tile.Desk, 1) <= 1;
    return (hasDeskPair ? 0 : 1) + (isDeskNearby ? 0 : 3);
  },
};

export function calcDetectRadius(
  room: Room,
  cx: number,
  cy: number,
  tile: Tile,
  facing: Facing,
): number {
  return 0.75 + (placementRules[tile]?.(room, cx, cy, facing) ?? 0);
}

export function canMove(tile: Tile): boolean {
  return tile === Tile.Chair || tile === Tile.Suit || tile === Tile.Rat;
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
