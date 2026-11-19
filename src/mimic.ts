import { Facing, TileTagName } from "./constants";
import type { Player } from "./player";
import { hasTileTag, type Room } from "./room";

type Direction =
  "frontStraight" | "front" | "side" | "sideStraight" | "back" | "backStraight";

export function calcMimicTier(room: Room, player: Player): number {
  const tiers = findTierRules(player.getMimicTarget()!);
  const failedTier = tiers.findIndex(
    (rules) => !rules.every((rule) => rule.passes(room, player)),
  );
  return failedTier === -1 ? tiers.length : failedTier;
}

export function findContributingTileCenters(
  room: Room,
  player: Player,
  tier: number,
): { x: number; y: number }[] {
  const rules = findTierRules(player.getMimicTarget()!)[tier - 1];
  return rules.flatMap(
    (rule) => rule.findContributingTileCenters?.(room, player) ?? [],
  );
}

function findTierRules(mimicTarget: number): Rule[][] {
  return Object.entries(tierRulesByTagName).find(([tagName]) =>
    hasTileTag(mimicTarget, tagName),
  )![1];
}

export function canMove(tileId: number): boolean {
  return [
    TileTagName.DeskChair,
    TileTagName.Suit,
    TileTagName.Foldable,
    TileTagName.Table,
    TileTagName.DiningChair,
    TileTagName.LoungeChair,
    TileTagName.OctoStatue,
  ].some((tagName) => hasTileTag(tileId, tagName));
}

interface Rule {
  passes(room: Room, player: Player): boolean;
  findContributingTileCenters?(
    room: Room,
    player: Player,
  ): { x: number; y: number }[];
}

class RoomWithAnyOf implements Rule {
  constructor(private readonly tagNames: TileTagName[]) {}

  passes(room: Room) {
    return this.tagNames.some((tagName) => room.hadTag(tagName));
  }

  findContributingTileCenters(room: Room) {
    return room
      .getTileCentersInRect(0, 0, room.level.pxWid, room.level.pxHei)
      .filter((tileCenter) =>
        this.tagNames.some((tagName) =>
          room.hasTag(tileCenter.x, tileCenter.y, tagName),
        ),
      );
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
      not?: boolean;
    } = {},
  ) {}

  passes(room: Room, player: Player) {
    const { count = 1, not = false } = this.options;
    const matchingTileCenters = this.findMatchingTileCenters(room, player);
    if (not) return matchingTileCenters.length < count;
    return matchingTileCenters.length >= count;
  }

  findContributingTileCenters(room: Room, player: Player) {
    if (this.options.not) return [];
    return this.findMatchingTileCenters(room, player).filter(
      (tileCenter) =>
        room.getTileIdAt(tileCenter.x, tileCenter.y) !== -1 ||
        room.isWall(tileCenter.x, tileCenter.y),
    );
  }

  private findMatchingTileCenters(room: Room, player: Player) {
    const { x, y } = player;
    const playerTileCenter = room.getTileCenter(x, y);
    const facing = player.getMimicFacing();
    const reach = (this.tileRange + 1) * room.tileSize;
    const { directionsFromMimic, directionsFromTile } = this.options;

    return room
      .getTileCentersInRect(
        playerTileCenter.x - reach,
        playerTileCenter.y - reach,
        reach * 2,
        reach * 2,
      )
      .filter(
        (tileCenter) =>
          this.tagNames.some((tagName) =>
            checkTile(room, tileCenter, tagName),
          ) &&
          getTileGap(
            room,
            playerTileCenter.x,
            playerTileCenter.y,
            tileCenter,
          ) <= this.tileRange &&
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
  }
}

class MovingIs implements Rule {
  constructor(private readonly isMoving: boolean) {}

  passes(_room: Room, player: Player) {
    return player.isMoving() === this.isMoving;
  }
}

class NoPathsBlocked implements Rule {
  passes(room: Room, player: Player) {
    const tileCenter = room.getTileCenter(player.x, player.y);
    const ringTileOffsets = [
      [0, -1],
      [1, -1],
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
    ];
    const ringWalls = ringTileOffsets.map(([tileDx, tileDy]) =>
      room.isWall(
        tileCenter.x + tileDx * room.tileSize,
        tileCenter.y + tileDy * room.tileSize,
      ),
    );

    const nonWallGroupCount = ringWalls.filter(
      (isWall, i) => !isWall && ringWalls.at(i - 1),
    ).length;
    return nonWallGroupCount < 2;
  }
}

const blockRules = [
  new NoPathsBlocked(),
  new InRange(
    [
      TileTagName.DeskChair,
      TileTagName.DiningChair,
      TileTagName.Foldable,
      TileTagName.LoungeChair,
    ],
    0.25,
    {
      directionsFromTile: ["frontStraight"],
      not: true,
    },
  ),
];

const tierRulesByTagName: Partial<Record<TileTagName, Rule[][]>> = {
  [TileTagName.DeskChair]: [
    [
      new RoomWithAnyOf([TileTagName.DeskChair, TileTagName.Desk]),
      new MovingIs(false),
    ],
    [
      new InRange([TileTagName.Desk], 0.25),
      new InRange([TileTagName.Desk, TileTagName.Transparent], 0.25, {
        directionsFromMimic: ["frontStraight"],
      }),
      ...blockRules,
    ],
    [
      new InRange([TileTagName.Desk], 0.25, {
        directionsFromMimic: ["frontStraight"],
        directionsFromTile: ["frontStraight"],
      }),
    ],
  ],
  [TileTagName.DiningChair]: [
    [
      new RoomWithAnyOf([TileTagName.DiningChair, TileTagName.Table]),
      new MovingIs(false),
    ],
    [
      new InRange([TileTagName.Table], 0.25),
      new InRange([TileTagName.Transparent], 0.25, {
        directionsFromMimic: ["frontStraight"],
      }),
      ...blockRules,
    ],
    [
      new InRange([TileTagName.Table], 0.25, {
        directionsFromMimic: ["frontStraight"],
      }),
    ],
  ],
  [TileTagName.Foldable]: [
    [
      new RoomWithAnyOf([TileTagName.Foldable, TileTagName.Table]),
      new MovingIs(false),
    ],
    [
      new InRange([TileTagName.Table], 0.25),
      new InRange([TileTagName.Transparent], 0.25, {
        directionsFromMimic: ["frontStraight"],
      }),
      ...blockRules,
    ],
    [
      new InRange([TileTagName.Table], 0.25, {
        directionsFromMimic: ["frontStraight"],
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
      new NoPathsBlocked(),
    ],
    [
      new InRange([TileTagName.DiningChair, TileTagName.Foldable], 0.25, {
        directionsFromTile: ["frontStraight"],
      }),
    ],
  ],
  [TileTagName.Plant]: [
    [new RoomWithAnyOf([TileTagName.Plant]), new MovingIs(false)],
    [new InRange([TileTagName.Wall], 0.25), ...blockRules],
    [new InRange([TileTagName.Wall], 0.5, { count: 4 })],
  ],
  [TileTagName.Crate]: [
    [new RoomWithAnyOf([TileTagName.Crate]), new MovingIs(false)],
    [new InRange([TileTagName.Crate], 1.25), ...blockRules],
    [new InRange([TileTagName.Crate], 1.25, { count: 2 })],
  ],
  [TileTagName.Launcher]: [
    [new RoomWithAnyOf([TileTagName.Launcher]), new MovingIs(false)],
    [new InRange([TileTagName.LongTable], 1), ...blockRules],
    [
      new InRange([TileTagName.LongTable], 0.25, {
        directionsFromMimic: ["frontStraight"],
      }),
    ],
  ],
  [TileTagName.LoungeChair]: [
    [
      new RoomWithAnyOf([TileTagName.LoungeChair, TileTagName.TV]),
      new MovingIs(false),
    ],
    [
      new InRange([TileTagName.TV], 4, {
        directionsFromMimic: ["front"],
        directionsFromTile: ["front"],
      }),
      new InRange([TileTagName.Transparent], 0.25, {
        directionsFromMimic: ["frontStraight"],
      }),
      ...blockRules,
      new InRange([TileTagName.LoungeChair], 0.25, {
        directionsFromMimic: ["sideStraight"],
      }),
    ],
    [
      new InRange([TileTagName.Walkable], 0.25, {
        directionsFromMimic: ["frontStraight"],
      }),
    ],
  ],
  [TileTagName.OctoStatue]: [[new InRange([TileTagName.OctoPedestal], -1)], [], []],
  [TileTagName.Suit]: [[]],
};

function checkTile(
  room: Room,
  tileCenter: { x: number; y: number },
  tagName: TileTagName,
) {
  if (tagName === TileTagName.Wall)
    return room.isWall(tileCenter.x, tileCenter.y);
  if (tagName === TileTagName.Floor)
    return room.isFloor(tileCenter.x, tileCenter.y);
  if (tagName === TileTagName.Transparent)
    return room.isTransparent(tileCenter.x, tileCenter.y);
  if (tagName === TileTagName.Walkable)
    return room.isWalkable(tileCenter.x, tileCenter.y);
  if (tagName.startsWith(TileTagName.Facing))
    throw new Error(`Tag ${tagName} not supported`);
  return room.hasTag(tileCenter.x, tileCenter.y, tagName);
}

function getTileGap(
  room: Room,
  x: number,
  y: number,
  tileCenter: { x: number; y: number },
) {
  return Math.hypot(tileCenter.x - x, tileCenter.y - y) / room.tileSize - 1;
}

function isInDirections(
  room: Room,
  directions: Direction[] | undefined,
  facing: Facing,
  dx: number,
  dy: number,
) {
  if (!directions) return true;
  return directions.some((direction) =>
    isInDirection(room, direction, facing, dx, dy),
  );
}

function isInDirection(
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
