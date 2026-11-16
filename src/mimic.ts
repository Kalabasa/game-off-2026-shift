import { Facing, TileTagName } from "./constants";
import type { Player } from "./player";
import { hasTileTag, type Room } from "./room";

type Direction = "front" | "side" | "back";

export function calcMimicTier(room: Room, player: Player): number {
  const mimicTarget = player.getMimicTarget()!;
  const tiers = Object.entries(tierRulesByTagName).find(([tagName]) =>
    hasTileTag(mimicTarget, tagName),
  )![1];
  const failedTier = tiers.findIndex(
    (rules) => !rules.every((rule) => rule.passes(room, player)),
  );
  return failedTier === -1 ? tiers.length : failedTier;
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

interface Rule {
  passes(room: Room, player: Player): boolean;
}

class RoomWithAnyOf implements Rule {
  constructor(private readonly tagNames: TileTagName[]) {}

  passes(room: Room) {
    return this.tagNames.some((tagName) => room.hadTag(tagName));
  }
}

class InRange implements Rule {
  constructor(
    private readonly tagNames: TileTagName[],
    private readonly tileRange: number,
    private readonly options: {
      directionsFromMimic?: Direction[];
      directionsFromTile?: Direction[];
      count?: number;
    } = {},
  ) {}

  passes(room: Room, player: Player) {
    const { x, y } = player;
    const facing = player.getMimicFacing();
    const reach = (this.tileRange + 1) * room.tileSize;
    const { directionsFromMimic, directionsFromTile, count = 1 } = this.options;

    const matchingTileCenters = room
      .getTileCentersInRect(x - reach, y - reach, reach * 2, reach * 2)
      .filter(
        (tileCenter) =>
          this.tagNames.some((tagName) =>
            hasTagOrWall(room, tileCenter, tagName),
          ) &&
          getTileGap(room, x, y, tileCenter) <= this.tileRange &&
          isInDirections(
            room,
            directionsFromMimic,
            facing,
            tileCenter.x - x,
            tileCenter.y - y,
          ) &&
          isInDirections(
            room,
            directionsFromTile,
            room.getFacingAt(tileCenter.x, tileCenter.y),
            x - tileCenter.x,
            y - tileCenter.y,
          ),
      );
    return matchingTileCenters.length >= count;
  }
}

class MovingIs implements Rule {
  constructor(private readonly isMoving: boolean) {}

  passes(_room: Room, player: Player) {
    return player.isMoving() === this.isMoving;
  }
}

const tierRulesByTagName: Partial<Record<TileTagName, Rule[][]>> = {
  [TileTagName.DeskChair]: [
    [
      new RoomWithAnyOf([TileTagName.DeskChair, TileTagName.Desk]),
      new MovingIs(false),
    ],
    [new InRange([TileTagName.Desk], 0.25)],
    [
      new InRange([TileTagName.Desk], 0.25, {
        directionsFromMimic: ["front"],
        directionsFromTile: ["front"],
      }),
    ],
  ],
  [TileTagName.DiningChair]: [
    [
      new RoomWithAnyOf([TileTagName.DiningChair, TileTagName.Table]),
      new MovingIs(false),
    ],
    [new InRange([TileTagName.Table], 0.25)],
    [
      new InRange([TileTagName.Table], 0.25, {
        directionsFromMimic: ["front"],
      }),
    ],
  ],
  [TileTagName.Foldable]: [
    [
      new RoomWithAnyOf([TileTagName.Foldable, TileTagName.Table]),
      new MovingIs(false),
    ],
    [new InRange([TileTagName.Table], 0.25)],
    [
      new InRange([TileTagName.Table], 0.25, {
        directionsFromMimic: ["front"],
      }),
    ],
  ],
  [TileTagName.Table]: [
    [
      new RoomWithAnyOf([
        TileTagName.Table,
        TileTagName.DiningChair,
        TileTagName.Foldable,
      ]),
      new MovingIs(false),
    ],
    [
      new InRange([TileTagName.DiningChair, TileTagName.Foldable], 0.25),
    ],
    [
      new InRange([TileTagName.DiningChair, TileTagName.Foldable], 0.25, {
        directionsFromTile: ["front"],
      }),
    ],
  ],
  [TileTagName.Plant]: [
    [new RoomWithAnyOf([TileTagName.Plant]), new MovingIs(false)],
    [new InRange([TileTagName.Wall], 0.25)],
    [new InRange([TileTagName.Wall], 0.25, { count: 4 })],
  ],
  [TileTagName.Crate]: [
    [new RoomWithAnyOf([TileTagName.Crate]), new MovingIs(false)],
    [new InRange([TileTagName.Crate], 1.25)],
    [new InRange([TileTagName.Crate], 1.25, { count: 2 })],
  ],
  [TileTagName.Launcher]: [
    [new RoomWithAnyOf([TileTagName.Launcher]), new MovingIs(false)],
    [new InRange([TileTagName.LongTable], 1)],
    [new InRange([TileTagName.LongTable], 0.25)],
  ],
  [TileTagName.Suit]: [[]],
};

function hasTagOrWall(
  room: Room,
  tileCenter: { x: number; y: number },
  tagName: TileTagName,
) {
  if (tagName === TileTagName.Wall)
    return room.isWall(tileCenter.x, tileCenter.y);
  return room.hasTag(tileCenter.x, tileCenter.y, tagName);
}

function getTileGap(
  room: Room,
  x: number,
  y: number,
  tileCenter: { x: number; y: number },
) {
  const s = room.tileSize;
  const gapX = Math.max(0, Math.abs(tileCenter.x - x) - s);
  const gapY = Math.max(0, Math.abs(tileCenter.y - y) - s);
  return Math.hypot(gapX, gapY) / s;
}

function isInDirections(
  room: Room,
  directions: Direction[] | undefined,
  facing: Facing,
  dx: number,
  dy: number,
) {
  if (!directions) return true;
  return directions.includes(getDirection(room, facing, dx, dy));
}

function getDirection(
  room: Room,
  facing: Facing,
  dx: number,
  dy: number,
): Direction {
  const angle = (facing * Math.PI) / 2;
  const forwardX = Math.round(Math.cos(angle));
  const forwardY = Math.round(Math.sin(angle));
  const forward = dx * forwardX + dy * forwardY;
  const sideways = Math.abs(dy * forwardX - dx * forwardY);

  if (sideways > room.tileSize * 0.5) return "side";
  if (forward > 0) return "front";
  if (forward < 0) return "back";
  return "side";
}
