import type { Facing } from "./constants";
import type { Player } from "./player";
import type { Room } from "./room";

type Direction =
  "frontStraight" | "front" | "side" | "sideStraight" | "back" | "backStraight";

export function arePathsBlocked(room: Room, x: number, y: number) {
  const ringWalls = getRingPositions(room, x, y).map((pos) =>
    room.isWall(pos.x, pos.y),
  );

  const nonWallGroupCount = ringWalls.filter(
    (isWall, i) => !isWall && ringWalls.at(i - 1),
  ).length;
  return nonWallGroupCount >= 2;
}

export function getPosInFront(room: Room, player: Player) {
  const playerTilePos = room.getTilePos(player.x, player.y);
  const angle = (player.getMimicFacing() * Math.PI) / 2;
  return {
    x: playerTilePos.x + Math.round(Math.cos(angle)) * room.tileSize,
    y: playerTilePos.y + Math.round(Math.sin(angle)) * room.tileSize,
  };
}

export function getAdjacentPositions(room: Room, x: number, y: number) {
  const tilePos = room.getTilePos(x, y);
  return [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ].map(([tileDx, tileDy]) => ({
    x: tilePos.x + tileDx * room.tileSize,
    y: tilePos.y + tileDy * room.tileSize,
  }));
}

export function getRingPositions(room: Room, x: number, y: number) {
  const tilePos = room.getTilePos(x, y);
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
    x: tilePos.x + tileDx * room.tileSize,
    y: tilePos.y + tileDy * room.tileSize,
  }));
}

export function getPositionsInTileRadius(
  room: Room,
  x: number,
  y: number,
  tileRadius: number,
) {
  const tilePos = room.getTilePos(x, y);
  const radius = tileRadius * room.tileSize;
  return room
    .getTilePositionsInRect(
      tilePos.x - radius,
      tilePos.y - radius,
      radius * 2,
      radius * 2,
    )
    .filter(
      (pos) =>
        Math.hypot(
          pos.x - tilePos.x,
          pos.y - tilePos.y,
        ) <= radius,
    );
}

export function isTileFacing(
  room: Room,
  tilePos: { x: number; y: number },
  x: number,
  y: number,
) {
  return isInDirection(
    room,
    "frontStraight",
    room.getFacingAt(tilePos.x, tilePos.y),
    x - tilePos.x,
    y - tilePos.y,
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
