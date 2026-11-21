import { TileTagName } from "./constants";
import {
  InRange,
  MovingIs,
  NoPathsBlocked,
  RoomWithAnyOf,
  type Rule,
} from "./mimic_rules";
import type { Player } from "./player";
import { hasTileTag, type Room } from "./room";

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

const mimicProperties: Partial<
  Record<
    TileTagName,
    { name: string; moveSpeedFactor: number; tierRules: Rule[][] }
  >
> = {
  [TileTagName.DeskChair]: {
    name: "swivel chair",
    moveSpeedFactor: 0.8,
    tierRules: [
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
  },
  [TileTagName.DiningChair]: {
    name: "wooden chair",
    moveSpeedFactor: 0.5,
    tierRules: [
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
  },
  [TileTagName.Foldable]: {
    name: "folding chair",
    moveSpeedFactor: 0.5,
    tierRules: [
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
  },
  [TileTagName.Table]: {
    name: "table",
    moveSpeedFactor: 0.5,
    tierRules: [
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
  },
  [TileTagName.Plant]: {
    name: "plant",
    moveSpeedFactor: 0.05,
    tierRules: [
      [new RoomWithAnyOf([TileTagName.Plant]), new MovingIs(false)],
      [new InRange([TileTagName.Wall], 0.25), ...blockRules],
      [new InRange([TileTagName.Wall], 0.5, { count: 4 })],
    ],
  },
  [TileTagName.Crate]: {
    name: "crate",
    moveSpeedFactor: 0.05,
    tierRules: [
      [new RoomWithAnyOf([TileTagName.Crate]), new MovingIs(false)],
      [new InRange([TileTagName.Crate], 1.25), ...blockRules],
      [new InRange([TileTagName.Crate], 1.25, { count: 2 })],
    ],
  },
  [TileTagName.Launcher]: {
    name: "ball launcher",
    moveSpeedFactor: 0,
    tierRules: [
      [new RoomWithAnyOf([TileTagName.Launcher]), new MovingIs(false)],
      [new InRange([TileTagName.LongTable], 1), ...blockRules],
      [
        new InRange([TileTagName.LongTable], 0.25, {
          directionsFromMimic: ["frontStraight"],
        }),
      ],
    ],
  },
  [TileTagName.LoungeChair]: {
    name: "lounge chair",
    moveSpeedFactor: 0.5,
    tierRules: [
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
  },
  [TileTagName.OctoStatue]: {
    name: "statue",
    moveSpeedFactor: 0.5,
    tierRules: [[new InRange([TileTagName.OctoPedestal], -1)], [], []],
  },
  [TileTagName.Suit]: {
    name: "guard suit",
    moveSpeedFactor: 0.5,
    tierRules: [[]],
  },
};

export function calcMimicTier(room: Room, player: Player): number {
  const tiers = getMimicProperties(player.getMimicTarget()!).tierRules;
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
  const rules = getMimicProperties(player.getMimicTarget()!).tierRules[
    tier - 1
  ];
  return rules.flatMap(
    (rule) => rule.findContributingTileCenters?.(room, player) ?? [],
  );
}

export function getMimicProperties(tileIdOrTagName: number | TileTagName) {
  if (typeof tileIdOrTagName === "string") {
    return mimicProperties[tileIdOrTagName]!;
  }
  return Object.entries(mimicProperties).find(([tagName]) =>
    hasTileTag(tileIdOrTagName, tagName),
  )![1];
}
