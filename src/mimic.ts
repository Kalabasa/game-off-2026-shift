import { TileTagName } from "./constants";
import {
  arePathsBlocked,
  getAdjacentTiles,
  getRingTileCenters,
  getTileCenterInFront,
  getTileCentersInTileRadius,
  isInDirection,
  isTileFacing,
} from "./mimic_rules";
import type { Player } from "./player";
import { hasTileTag, type Room } from "./room";

type IndicatorIcon =
  | "cons-effect"
  | "t1-effect"
  | "t2-effect"
  | "t3-effect"
  | "t1-break"
  | "t2-break"
  | "t3-break";

export type MimicIndicator =
  { room: IndicatorIcon } | { x: number; y: number; icon: IndicatorIcon };

export interface MimicEvaluation {
  tier: number;
  playerIndicator: number;
  worldIndicator?: MimicIndicator;
}

const mimicProperties: Partial<
  Record<
    TileTagName,
    {
      name: string;
      moveSpeedFactor: number;
      evaluate: (
        room: Room,
        player: Player,
        previousEvaluation: MimicEvaluation,
      ) => MimicEvaluation;
    }
  >
> = {
  [TileTagName.DeskChair]: {
    name: "swivel chair",
    moveSpeedFactor: 0.8,
    evaluate: withBreak(withMoveCheck(evaluateDeskChairMimic)),
  },
  [TileTagName.DiningChair]: {
    name: "wooden chair",
    moveSpeedFactor: 0.5,
    evaluate: withBreak(
      withMoveCheck((room, player) =>
        evaluateTableChairMimic(room, player, TileTagName.DiningChair),
      ),
    ),
  },
  [TileTagName.Foldable]: {
    name: "folding chair",
    moveSpeedFactor: 0.5,
    evaluate: withBreak(
      withMoveCheck((room, player) =>
        evaluateTableChairMimic(room, player, TileTagName.Foldable),
      ),
    ),
  },
  [TileTagName.Table]: {
    name: "table",
    moveSpeedFactor: 0.5,
    evaluate: withBreak(withMoveCheck(evaluateTableMimic)),
  },
  [TileTagName.Plant]: {
    name: "plant",
    moveSpeedFactor: 0.05,
    evaluate: withBreak(withMoveCheck(evaluatePlantMimic)),
  },
  [TileTagName.Crate]: {
    name: "crate",
    moveSpeedFactor: 0.05,
    evaluate: withBreak(withMoveCheck(evaluateCrateMimic)),
  },
  [TileTagName.Launcher]: {
    name: "ball launcher",
    moveSpeedFactor: 0,
    evaluate: withBreak(withMoveCheck(evaluateLauncherMimic)),
  },
  [TileTagName.LoungeChair]: {
    name: "lounge chair",
    moveSpeedFactor: 0.5,
    evaluate: withBreak(withMoveCheck(evaluateLoungeChairMimic)),
  },
  [TileTagName.OctoStatue]: {
    name: "statue",
    moveSpeedFactor: 0.5,
    evaluate: withBreak(evaluateStatueMimic),
  },
  [TileTagName.Suit]: {
    name: "guard suit",
    moveSpeedFactor: 0.5,
    evaluate: withBreak(() => ({ tier: 1, playerIndicator: 1 })),
  },
};

function evaluateDeskChairMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.Desk) && !room.hadTag(TileTagName.DeskChair)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: "cons-effect" },
    };
  }

  const blockingIndicator = findBlockingIndicator(room, player);
  if (blockingIndicator) {
    return { tier: 1, playerIndicator: 1, worldIndicator: blockingIndicator };
  }

  const tileInFrontCenter = getTileCenterInFront(room, player);
  const isDeskInFront = room.hasTag(
    tileInFrontCenter.x,
    tileInFrontCenter.y,
    TileTagName.Desk,
  );
  if (isDeskInFront && isTileFacing(room, tileInFrontCenter, x, y)) {
    return createTierEvaluation(3, tileInFrontCenter);
  }
  if (isDeskInFront) {
    return createTierEvaluation(2, tileInFrontCenter);
  }

  const adjacentDeskCenters = getAdjacentTiles(room, x, y).filter((p) =>
    room.hasTag(p.x, p.y, TileTagName.Desk),
  );
  if (
    adjacentDeskCenters.length > 0 &&
    room.isTransparent(tileInFrontCenter.x, tileInFrontCenter.y)
  ) {
    return createTierEvaluation(2, adjacentDeskCenters[0]);
  }

  if (!room.isTransparent(tileInFrontCenter.x, tileInFrontCenter.y)) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: {
        x: tileInFrontCenter.x,
        y: tileInFrontCenter.y,
        icon: "cons-effect",
      },
    };
  }

  return { tier: 1, playerIndicator: 1, worldIndicator: { room: "t1-effect" } };
}

function evaluateTableChairMimic(
  room: Room,
  player: Player,
  chairTagName: TileTagName,
): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(chairTagName) && !room.hadTag(TileTagName.Table)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: "cons-effect" },
    };
  }

  const blockingIndicator = findBlockingIndicator(room, player);
  if (blockingIndicator) {
    return { tier: 1, playerIndicator: 1, worldIndicator: blockingIndicator };
  }

  const tileInFrontCenter = getTileCenterInFront(room, player);
  if (
    room.hasTag(tileInFrontCenter.x, tileInFrontCenter.y, TileTagName.Table)
  ) {
    return createTierEvaluation(3, tileInFrontCenter);
  }

  const adjacentTableCenters = getAdjacentTiles(room, x, y).filter(
    (tileCenter) => room.hasTag(tileCenter.x, tileCenter.y, TileTagName.Table),
  );
  if (
    adjacentTableCenters.length > 0 &&
    room.isTransparent(tileInFrontCenter.x, tileInFrontCenter.y)
  ) {
    return createTierEvaluation(2, adjacentTableCenters[0]);
  }

  return { tier: 1, playerIndicator: 1, worldIndicator: { room: "t1-effect" } };
}

function evaluateTableMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (
    !room.hadTag(TileTagName.Table) &&
    !room.hadTag(TileTagName.DiningChair) &&
    !room.hadTag(TileTagName.Foldable)
  ) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: "cons-effect" },
    };
  }

  if (arePathsBlocked(room, x, y)) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { x, y, icon: "cons-effect" },
    };
  }

  const adjacentChairCenters = getAdjacentTiles(room, x, y).filter(
    (tileCenter) =>
      room.hasTag(tileCenter.x, tileCenter.y, TileTagName.DiningChair) ||
      room.hasTag(tileCenter.x, tileCenter.y, TileTagName.Foldable),
  );
  const facingChairCenters = adjacentChairCenters.filter((tileCenter) =>
    isTileFacing(room, tileCenter, x, y),
  );
  if (facingChairCenters.length > 0) {
    return createTierEvaluation(3, facingChairCenters[0]);
  }
  if (adjacentChairCenters.length > 0) {
    return createTierEvaluation(2, adjacentChairCenters[0]);
  }

  return { tier: 1, playerIndicator: 1, worldIndicator: { room: "t1-effect" } };
}

function evaluatePlantMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.Plant)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: "cons-effect" },
    };
  }

  const blockingIndicator = findBlockingIndicator(room, player);
  if (blockingIndicator) {
    return { tier: 1, playerIndicator: 1, worldIndicator: blockingIndicator };
  }

  const adjacentWallCenters = getAdjacentTiles(room, x, y).filter(
    (tileCenter) => room.isWall(tileCenter.x, tileCenter.y),
  );
  const ringWallCenters = getRingTileCenters(room, x, y).filter((tileCenter) =>
    room.isWall(tileCenter.x, tileCenter.y),
  );
  const playerTileCenter = room.getTileCenter(x, y);
  const cornerWallCenter = ringWallCenters.find(
    (tileCenter) =>
      room.isWall(tileCenter.x, playerTileCenter.y) &&
      room.isWall(playerTileCenter.x, tileCenter.y),
  );
  const wallCenter = cornerWallCenter ?? adjacentWallCenters[0];
  if (adjacentWallCenters.length > 0 && ringWallCenters.length >= 4) {
    return createTierEvaluation(3, wallCenter);
  }
  if (adjacentWallCenters.length > 0) {
    return createTierEvaluation(2, wallCenter);
  }

  return { tier: 1, playerIndicator: 1, worldIndicator: { room: "t1-effect" } };
}

function evaluateCrateMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.Crate)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: "cons-effect" },
    };
  }

  const blockingIndicator = findBlockingIndicator(room, player);
  if (blockingIndicator) {
    return { tier: 1, playerIndicator: 1, worldIndicator: blockingIndicator };
  }

  const nearbyCrateCenters = getTileCentersInTileRadius(
    room,
    x,
    y,
    2.25,
  ).filter((tileCenter) =>
    room.hasTag(tileCenter.x, tileCenter.y, TileTagName.Crate),
  );
  const nearestCrateCenter = findNearestTileCenter(nearbyCrateCenters, x, y);
  if (nearbyCrateCenters.length >= 2) {
    return createTierEvaluation(3, nearestCrateCenter);
  }
  if (nearbyCrateCenters.length > 0) {
    return createTierEvaluation(2, nearestCrateCenter);
  }

  return { tier: 1, playerIndicator: 1, worldIndicator: { room: "t1-effect" } };
}

function evaluateLauncherMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.Launcher)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: "cons-effect" },
    };
  }

  const blockingIndicator = findBlockingIndicator(room, player);
  if (blockingIndicator) {
    return { tier: 1, playerIndicator: 1, worldIndicator: blockingIndicator };
  }

  const tileInFrontCenter = getTileCenterInFront(room, player);
  if (
    room.hasTag(tileInFrontCenter.x, tileInFrontCenter.y, TileTagName.LongTable)
  ) {
    return createTierEvaluation(3, tileInFrontCenter);
  }

  const nearbyLongTableCenters = getTileCentersInTileRadius(
    room,
    x,
    y,
    2,
  ).filter((tileCenter) =>
    room.hasTag(tileCenter.x, tileCenter.y, TileTagName.LongTable),
  );
  if (nearbyLongTableCenters.length > 0) {
    return createTierEvaluation(
      2,
      findNearestTileCenter(nearbyLongTableCenters, x, y),
    );
  }

  return { tier: 1, playerIndicator: 1, worldIndicator: { room: "t1-effect" } };
}

function evaluateLoungeChairMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.LoungeChair) && !room.hadTag(TileTagName.TV)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: "cons-effect" },
    };
  }

  const blockingIndicator = findBlockingIndicator(room, player);
  if (blockingIndicator) {
    return { tier: 1, playerIndicator: 1, worldIndicator: blockingIndicator };
  }

  const facing = player.getMimicFacing();
  const facingTVCenters = getTileCentersInTileRadius(room, x, y, 5).filter(
    (tileCenter) =>
      room.hasTag(tileCenter.x, tileCenter.y, TileTagName.TV) &&
      isInDirection(
        room,
        "front",
        facing,
        tileCenter.x - x,
        tileCenter.y - y,
      ) &&
      isInDirection(
        room,
        "front",
        room.getFacingAt(tileCenter.x, tileCenter.y),
        x - tileCenter.x,
        y - tileCenter.y,
      ),
  );
  const sideChairCenters = getAdjacentTiles(room, x, y).filter(
    (tileCenter) =>
      room.hasTag(tileCenter.x, tileCenter.y, TileTagName.LoungeChair) &&
      isInDirection(
        room,
        "sideStraight",
        facing,
        tileCenter.x - x,
        tileCenter.y - y,
      ),
  );
  const tileInFrontCenter = getTileCenterInFront(room, player);
  if (
    facingTVCenters.length === 0 ||
    sideChairCenters.length === 0 ||
    !room.isTransparent(tileInFrontCenter.x, tileInFrontCenter.y)
  ) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: "t1-effect" },
    };
  }

  if (!room.isWalkable(tileInFrontCenter.x, tileInFrontCenter.y)) {
    return createTierEvaluation(2, facingTVCenters[0]);
  }

  return createTierEvaluation(3, tileInFrontCenter);
}

function evaluateStatueMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (!room.hasTag(x, y, TileTagName.OctoPedestal)) {
    return { tier: 0, playerIndicator: 0 };
  }

  return createTierEvaluation(3, room.getTileCenter(x, y));
}

function findBlockingIndicator(
  room: Room,
  player: Player,
): MimicIndicator | undefined {
  const { x, y } = player;
  const blockingChairCenter = getAdjacentTiles(room, x, y).find(
    (tileCenter) =>
      [
        TileTagName.DeskChair,
        TileTagName.DiningChair,
        TileTagName.Foldable,
        TileTagName.LoungeChair,
      ].some((tagName) => room.hasTag(tileCenter.x, tileCenter.y, tagName)) &&
      isTileFacing(room, tileCenter, x, y),
  );
  if (blockingChairCenter) {
    return { ...blockingChairCenter, icon: "cons-effect" };
  }
  return arePathsBlocked(room, x, y)
    ? { x, y, icon: "cons-effect" }
    : undefined;
}

function createTierEvaluation(
  tier: 2 | 3,
  tileCenter: { x: number; y: number },
): MimicEvaluation {
  return {
    tier,
    playerIndicator: tier,
    worldIndicator: {
      ...tileCenter,
      icon: tier === 3 ? "t3-effect" : "t2-effect",
    },
  };
}

function findNearestTileCenter(
  tileCenters: { x: number; y: number }[],
  x: number,
  y: number,
) {
  return tileCenters.sort(
    (a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y),
  )[0];
}

function withMoveCheck(
  evaluate: (room: Room, player: Player) => MimicEvaluation,
) {
  return (room: Room, player: Player): MimicEvaluation => {
    const evaluation = evaluate(room, player);
    return player.isMoving() ? { ...evaluation, tier: 0 } : evaluation;
  };
}

function withBreak(evaluate: (room: Room, player: Player) => MimicEvaluation) {
  return (
    room: Room,
    player: Player,
    previousEvaluation: MimicEvaluation,
  ): MimicEvaluation => {
    const evaluation = evaluate(room, player);
    const previousIndicator = previousEvaluation.worldIndicator;
    if (
      evaluation.playerIndicator < previousEvaluation.playerIndicator &&
      previousIndicator
    ) {
      const breakIcons: Record<number, IndicatorIcon> = {
        1: "t1-break",
        2: "t2-break",
        3: "t3-break",
      };
      const breakIcon = breakIcons[previousEvaluation.playerIndicator];
      return {
        ...evaluation,
        worldIndicator:
          "icon" in previousIndicator
            ? {
                x: previousIndicator.x,
                y: previousIndicator.y,
                icon: breakIcon,
              }
            : { room: breakIcon },
      };
    }
    return evaluation;
  };
}

export function getMimicProperties(tileIdOrTagName: number | TileTagName) {
  if (typeof tileIdOrTagName === "string") {
    return mimicProperties[tileIdOrTagName]!;
  }
  return Object.entries(mimicProperties).find(([tagName]) =>
    hasTileTag(tileIdOrTagName, tagName),
  )![1];
}
