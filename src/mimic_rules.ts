import { type Facing, TileTagName } from "./constants";
import type { Player } from "./player";
import type { Room } from "./room";

type Direction =
  "frontStraight" | "front" | "side" | "sideStraight" | "back" | "backStraight";

export function findBlocked(room: Room, x: number, y: number) {
  const blockingChairPos = getAdjacentPositions(room, x, y).find(
    (pos) =>
      [
        TileTagName.DeskChair,
        TileTagName.DiningChair,
        TileTagName.Foldable,
        TileTagName.LoungeChair,
      ].some((tagName) => room.hasTag(pos.x, pos.y, tagName)) &&
      isTileFacing(room, pos, x, y),
  );
  if (blockingChairPos) {
    return blockingChairPos;
  }
  return arePathsBlocked(room, x, y) ? room.getTilePos(x, y) : undefined;
}

export function findBlockedInFront(room: Room, player: Player) {
  const posInFront = getPosInFront(room, player);
  const isBlocked =
    !room.isTransparent(posInFront.x, posInFront.y) ||
    (room.getTileIndex(posInFront.x, posInFront.y) != null &&
      !room.isWalkable(posInFront.x, posInFront.y));
  return isBlocked ? posInFront : undefined;
}

export function arePathsBlocked(room: Room, x: number, y: number) {
  const tilePos = room.getTilePos(x, y);
  const ringWalls = getRingPositions(room, x, y, true)
    .filter((pos) => pos.x === tilePos.x || pos.y === tilePos.y)
    .map((pos) => room.isWall(pos.x, pos.y));

  const nonWallGroupCount = ringWalls.filter(
    (isWall, i) => !isWall && ringWalls.at(i - 1),
  ).length;
  return nonWallGroupCount >= 2;
}

export function getPosInFront(room: Room, player: Player) {
  const playerTilePos = room.getTilePos(player.x, player.y);
  const angle = (player.getMimicFacing() * Math.PI) / 2;
  const tileDx = Math.round(Math.cos(angle));
  const tileDy = Math.round(Math.sin(angle));
  const posInFront = {
    x: playerTilePos.x + tileDx * room.tileSize,
    y: playerTilePos.y + tileDy * room.tileSize,
  };

  return posInFront;
}

export function getAdjacentPositions(room: Room, x: number, y: number) {
  const tilePos = room.getTilePos(x, y);
  const positions = [
    [1, 0],
    [0, 1],
    [-1, 0],
    [0, -1],
  ].map(([tileDx, tileDy]) => ({
    x: tilePos.x + tileDx * room.tileSize,
    y: tilePos.y + tileDy * room.tileSize,
  }));
  return sortPositionsByDistance(positions, x, y);
}

export function getRingPositions(
  room: Room,
  x: number,
  y: number,
  orderByAngle = false,
) {
  const tilePos = room.getTilePos(x, y);
  const positions = [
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
  return orderByAngle ? positions : sortPositionsByDistance(positions, x, y);
}

export function getPositionsInTileRadius(
  room: Room,
  x: number,
  y: number,
  tileRadius: number,
) {
  const tilePos = room.getTilePos(x, y);
  const radius = tileRadius * room.tileSize;
  const positions = room
    .getTilePositionsInRect(
      tilePos.x - radius,
      tilePos.y - radius,
      radius * 2,
      radius * 2,
    )
    .filter(
      (pos) => Math.hypot(pos.x - tilePos.x, pos.y - tilePos.y) <= radius,
    );
  return sortPositionsByDistance(positions, x, y);
}

function sortPositionsByDistance(
  positions: { x: number; y: number }[],
  x: number,
  y: number,
) {
  return positions.sort(
    (a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y),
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
