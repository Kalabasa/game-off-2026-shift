import type { Facing } from "./constants";
import type { Player } from "./player";
import type { Room } from "./room";

type Direction =
  "frontStraight" | "front" | "side" | "sideStraight" | "back" | "backStraight";

export function arePathsBlocked(room: Room, x: number, y: number) {
  const ringWalls = getRingTileCenters(room, x, y).map((tileCenter) =>
    room.isWall(tileCenter.x, tileCenter.y),
  );

  const nonWallGroupCount = ringWalls.filter(
    (isWall, i) => !isWall && ringWalls.at(i - 1),
  ).length;
  return nonWallGroupCount >= 2;
}

export function getTileCenterInFront(room: Room, player: Player) {
  const playerTileCenter = room.getTileCenter(player.x, player.y);
  const angle = (player.getMimicFacing() * Math.PI) / 2;
  return {
    x: playerTileCenter.x + Math.round(Math.cos(angle)) * room.tileSize,
    y: playerTileCenter.y + Math.round(Math.sin(angle)) * room.tileSize,
  };
}

export function getAdjacentTileCenters(room: Room, x: number, y: number) {
  const tileCenter = room.getTileCenter(x, y);
  return [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ].map(([tileDx, tileDy]) => ({
    x: tileCenter.x + tileDx * room.tileSize,
    y: tileCenter.y + tileDy * room.tileSize,
  }));
}

export function getRingTileCenters(room: Room, x: number, y: number) {
  const tileCenter = room.getTileCenter(x, y);
  return [
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
  ].map(([tileDx, tileDy]) => ({
    x: tileCenter.x + tileDx * room.tileSize,
    y: tileCenter.y + tileDy * room.tileSize,
  }));
}

export function getTileCentersInTileRadius(
  room: Room,
  x: number,
  y: number,
  tileRadius: number,
) {
  const tileCenter = room.getTileCenter(x, y);
  const radius = tileRadius * room.tileSize;
  return room
    .getTileCentersInRect(
      tileCenter.x - radius,
      tileCenter.y - radius,
      radius * 2,
      radius * 2,
    )
    .filter(
      (otherTileCenter) =>
        Math.hypot(
          otherTileCenter.x - tileCenter.x,
          otherTileCenter.y - tileCenter.y,
        ) <= radius,
    );
}

export function isTileFacing(
  room: Room,
  tileCenter: { x: number; y: number },
  x: number,
  y: number,
) {
  return isInDirection(
    room,
    "frontStraight",
    room.getFacingAt(tileCenter.x, tileCenter.y),
    x - tileCenter.x,
    y - tileCenter.y,
  );
}

export function isInDirection(
  room: Room,
  direction: Direction,
  facing: Facing,
  dx: number,
  dy: number,
): boolean {
  const angle = (facing * Math.PI) / 2;
  const forwardX = Math.round(Math.cos(angle));
  const forwardY = Math.round(Math.sin(angle));
  const forward = dx * forwardX + dy * forwardY;
  const sideways = Math.abs(dy * forwardX - dx * forwardY);
  const halfTile = room.tileSize * 0.5;

  switch (direction) {
    case "frontStraight":
      return sideways <= halfTile && forward > 0;
    case "front":
      return forward > halfTile;
    case "side":
      return sideways > halfTile;
    case "sideStraight":
      return Math.abs(forward) <= halfTile && sideways > 0;
    case "back":
      return forward < -halfTile;
    case "backStraight":
      return sideways <= halfTile && forward < 0;
  }
}
