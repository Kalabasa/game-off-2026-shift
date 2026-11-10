import { Facing, Tile } from "./constants";
import type { Room } from "./room";

type PlacementRule = (room: Room, cx: number, cy: number, facing: Facing) => boolean;

const placementRules: Partial<Record<Tile, PlacementRule>> = {
  [Tile.Chair]: (room, cx, cy, facing) => {
    const front = getCellInFront(cx, cy, facing);
    return room.getTileAt(front.cx, front.cy) === Tile.Table;
  },
  [Tile.Shelf]: (room, cx, cy, facing) => {
    const front = getCellInFront(cx, cy, facing);
    const behind = getCellBehind(cx, cy, facing);
    return room.isWall(behind.cx, behind.cy) && !room.isImpassable(front.cx, front.cy);
  },
};

export function isSuspicious(room: Room, cx: number, cy: number, tile: Tile, facing: Facing): boolean {
  const rule = placementRules[tile];
  return rule !== undefined && !rule(room, cx, cy, facing);
}

function getCellInFront(cx: number, cy: number, facing: Facing) {
  const angle = (facing * Math.PI) / 2;
  return { cx: cx + Math.round(Math.cos(angle)), cy: cy + Math.round(Math.sin(angle)) };
}

function getCellBehind(cx: number, cy: number, facing: Facing) {
  return getCellInFront(cx, cy, (facing + 2) % 4);
}
