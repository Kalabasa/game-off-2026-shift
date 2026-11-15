import { Facing, TileTagName } from "./constants";
import { getTileFacing, hasTileTag, type Room } from "./room";

type PlacementRule = (
  room: Room,
  cx: number,
  cy: number,
  facing: Facing,
) => number;

const placementRules: Partial<Record<TileTagName, PlacementRule>> = {
  [TileTagName.DeskChair]: (room, cx, cy, facing) => {
    const front = getCellInFront(cx, cy, facing);
    const hasDeskPair =
      room.hasTag(front.cx, front.cy, TileTagName.Desk) &&
      room.getFacingAt(front.cx, front.cy) === (facing + 2) % 4;
    const isDeskNearby =
      getDistanceToNearestTile(room, cx, cy, TileTagName.Desk, 1) <= 1;
    return (hasDeskPair ? 0 : 1) + (isDeskNearby ? 0 : 3);
  },
};

export function calcDetectRadius(
  room: Room,
  cx: number,
  cy: number,
  tileId: number,
): number {
  const rule = Object.entries(placementRules).find(([tagName]) =>
    hasTileTag(tileId, tagName),
  )?.[1];
  return 0.75 + (rule?.(room, cx, cy, getTileFacing(tileId)) ?? 0);
}

export function canMove(tileId: number): boolean {
  return [
    TileTagName.DeskChair,
    TileTagName.Suit,
    TileTagName.Foldable,
    TileTagName.Table,
    TileTagName.DiningChair,
  ].some((tagName) => hasTileTag(tileId, tagName));
}

function getDistanceToNearestTile(
  room: Room,
  cx: number,
  cy: number,
  tagName: TileTagName,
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
        if (room.hasTag(x, y, tagName))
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
