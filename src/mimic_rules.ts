import { Facing, TileTagName } from "./constants";
import { getTileFacing, hasTileTag, type Room } from "./room";

type PlacementRule = (
  room: Room,
  x: number,
  y: number,
  facing: Facing,
) => number;

const placementRules: Partial<Record<TileTagName, PlacementRule>> = {
  [TileTagName.DeskChair]: (room, x, y, facing) => {
    const front = getTileCenterInFront(room, x, y, facing);
    const hasDeskPair =
      room.hasTag(front.x, front.y, TileTagName.Desk) &&
      room.getFacingAt(front.x, front.y) === (facing + 2) % 4;
    const isDeskNearby =
      getTileDistToNearestTile(room, x, y, TileTagName.Desk, 1) <= 1;
    return (hasDeskPair ? 0 : 1) + (isDeskNearby ? 0 : 3);
  },
};

export function calcDetectTileRadius(
  room: Room,
  x: number,
  y: number,
  tileId: number,
): number {
  const rule = Object.entries(placementRules).find(([tagName]) =>
    hasTileTag(tileId, tagName),
  )?.[1];
  return 0.75 + (rule?.(room, x, y, getTileFacing(tileId)) ?? 0);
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

function getTileDistToNearestTile(
  room: Room,
  x: number,
  y: number,
  tagName: TileTagName,
  maxTileDist: number,
) {
  const s = room.tileSize;
  let nearestTileDist = Infinity;
  for (let r = 0; r <= maxTileDist && nearestTileDist > r; r++) {
    for (let i = -r; i <= r; i++) {
      for (const [tileDx, tileDy] of [
        [i, -r],
        [i, r],
        [-r, i],
        [r, i],
      ]) {
        if (room.hasTag(x + tileDx * s, y + tileDy * s, tagName))
          nearestTileDist = Math.min(nearestTileDist, Math.hypot(tileDx, tileDy));
      }
    }
  }
  return nearestTileDist <= maxTileDist ? nearestTileDist : Infinity;
}

function getTileCenterInFront(room: Room, x: number, y: number, facing: Facing) {
  const angle = (facing * Math.PI) / 2;
  return room.getTileCenter(
    x + Math.round(Math.cos(angle)) * room.tileSize,
    y + Math.round(Math.sin(angle)) * room.tileSize,
  );
}
