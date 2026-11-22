import { TileTagName } from "./constants";
import {
  arePathsBlocked,
  getAdjacentTileCenters,
  getRingTileCenters,
  getTileCenterInFront,
  getTileCentersInTileRadius,
  isInDirection,
  isTileFacing,
} from "./mimic_rules";
import type { Player } from "./player";
import { hasTileTag, type Room } from "./room";

type IndicatorIcon =
  | "t2-effect"
  | "t3-effect"
  | "cons-effect"
  | "t2-break"
  | "t3-break";

export type MimicIndicator =
  | { room: "t1-effect" | "cons-effect" }
  | { x: number; y: number; icon: IndicatorIcon };

export interface MimicEvaluation {
  tier: number;
  indicator?: MimicIndicator;
}

const mimicProperties: Partial<
  Record<
    TileTagName,
    {
      name: string;
      moveSpeedFactor: number;
      keepsTierWhileMoving?: boolean;
      evaluate: (
        room: Room,
        player: Player,
        currentTier: number,
      ) => MimicEvaluation;
    }
  >
> = {
  [TileTagName.DeskChair]: {
    name: "swivel chair",
    moveSpeedFactor: 0.8,
    evaluate: evaluateDeskChairMimic,
  },
  [TileTagName.DiningChair]: {
    name: "wooden chair",
    moveSpeedFactor: 0.5,
    evaluate: (room, player, currentTier) =>
      evaluateTableChairMimic(
        room,
        player,
        currentTier,
        TileTagName.DiningChair,
      ),
  },
  [TileTagName.Foldable]: {
    name: "folding chair",
    moveSpeedFactor: 0.5,
    evaluate: (room, player, currentTier) =>
      evaluateTableChairMimic(
        room,
        player,
        currentTier,
        TileTagName.Foldable,
      ),
  },
  [TileTagName.Table]: {
    name: "table",
    moveSpeedFactor: 0.5,
    evaluate: evaluateTableMimic,
  },
  [TileTagName.Plant]: {
    name: "plant",
    moveSpeedFactor: 0.05,
    evaluate: evaluatePlantMimic,
  },
  [TileTagName.Crate]: {
    name: "crate",
    moveSpeedFactor: 0.05,
    evaluate: evaluateCrateMimic,
  },
  [TileTagName.Launcher]: {
    name: "ball launcher",
    moveSpeedFactor: 0,
    evaluate: evaluateLauncherMimic,
  },
  [TileTagName.LoungeChair]: {
    name: "lounge chair",
    moveSpeedFactor: 0.5,
    evaluate: evaluateLoungeChairMimic,
  },
  [TileTagName.OctoStatue]: {
    name: "statue",
    moveSpeedFactor: 0.5,
    keepsTierWhileMoving: true,
    evaluate: evaluateStatueMimic,
  },
  [TileTagName.Suit]: {
    name: "guard suit",
    moveSpeedFactor: 0.5,
    keepsTierWhileMoving: true,
    evaluate: () => ({ tier: 1 }),
  },
};

export function calcMimicTier(player: Player): number {
  const { keepsTierWhileMoving } = getMimicProperties(
    player.getMimicTarget()!,
  );
  if (player.isMoving() && !keepsTierWhileMoving) return 0;
  return player.mimicTier;
}

function evaluateDeskChairMimic(
  room: Room,
  player: Player,
  currentTier: number,
): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.Desk) && !room.hadTag(TileTagName.DeskChair)) {
    return { tier: 0, indicator: { room: "cons-effect" } };
  }

  const blockingIndicator = findBlockingIndicator(room, player);
  if (blockingIndicator) return { tier: 1, indicator: blockingIndicator };

  const tileInFrontCenter = getTileCenterInFront(room, player);
  const isDeskInFront = room.hasTag(
    tileInFrontCenter.x,
    tileInFrontCenter.y,
    TileTagName.Desk,
  );
  if (isDeskInFront && isTileFacing(room, tileInFrontCenter, x, y)) {
    return createTierEvaluation(3, currentTier, tileInFrontCenter);
  }
  if (isDeskInFront) {
    return createTierEvaluation(2, currentTier, tileInFrontCenter);
  }

  const adjacentDeskCenters = getAdjacentTileCenters(room, x, y).filter(
    (tileCenter) => room.hasTag(tileCenter.x, tileCenter.y, TileTagName.Desk),
  );
  if (
    adjacentDeskCenters.length > 0 &&
    room.isTransparent(tileInFrontCenter.x, tileInFrontCenter.y)
  ) {
    return createTierEvaluation(2, currentTier, adjacentDeskCenters[0]);
  }

  return createTierEvaluation(1, currentTier, adjacentDeskCenters[0]);
}

function evaluateTableChairMimic(
  room: Room,
  player: Player,
  currentTier: number,
  chairTagName: TileTagName,
): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(chairTagName) && !room.hadTag(TileTagName.Table)) {
    return { tier: 0, indicator: { room: "cons-effect" } };
  }

  const blockingIndicator = findBlockingIndicator(room, player);
  if (blockingIndicator) return { tier: 1, indicator: blockingIndicator };

  const tileInFrontCenter = getTileCenterInFront(room, player);
  if (
    room.hasTag(tileInFrontCenter.x, tileInFrontCenter.y, TileTagName.Table)
  ) {
    return createTierEvaluation(3, currentTier, tileInFrontCenter);
  }

  const adjacentTableCenters = getAdjacentTileCenters(room, x, y).filter(
    (tileCenter) => room.hasTag(tileCenter.x, tileCenter.y, TileTagName.Table),
  );
  if (
    adjacentTableCenters.length > 0 &&
    room.isTransparent(tileInFrontCenter.x, tileInFrontCenter.y)
  ) {
    return createTierEvaluation(2, currentTier, adjacentTableCenters[0]);
  }

  return createTierEvaluation(1, currentTier, adjacentTableCenters[0]);
}

function evaluateTableMimic(
  room: Room,
  player: Player,
  currentTier: number,
): MimicEvaluation {
  const { x, y } = player;
  if (
    !room.hadTag(TileTagName.Table) &&
    !room.hadTag(TileTagName.DiningChair) &&
    !room.hadTag(TileTagName.Foldable)
  ) {
    return { tier: 0, indicator: { room: "cons-effect" } };
  }

  if (arePathsBlocked(room, x, y)) {
    return { tier: 1, indicator: { x, y, icon: "cons-effect" } };
  }

  const adjacentChairCenters = getAdjacentTileCenters(room, x, y).filter(
    (tileCenter) =>
      room.hasTag(tileCenter.x, tileCenter.y, TileTagName.DiningChair) ||
      room.hasTag(tileCenter.x, tileCenter.y, TileTagName.Foldable),
  );
  const facingChairCenters = adjacentChairCenters.filter((tileCenter) =>
    isTileFacing(room, tileCenter, x, y),
  );
  if (facingChairCenters.length > 0) {
    return createTierEvaluation(3, currentTier, facingChairCenters[0]);
  }
  if (adjacentChairCenters.length > 0) {
    return createTierEvaluation(2, currentTier, adjacentChairCenters[0]);
  }

  return createTierEvaluation(1, currentTier, undefined);
}

function evaluatePlantMimic(
  room: Room,
  player: Player,
  currentTier: number,
): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.Plant)) {
    return { tier: 0, indicator: { room: "cons-effect" } };
  }

  const blockingIndicator = findBlockingIndicator(room, player);
  if (blockingIndicator) return { tier: 1, indicator: blockingIndicator };

  const adjacentWallCenters = getAdjacentTileCenters(room, x, y).filter(
    (tileCenter) => room.isWall(tileCenter.x, tileCenter.y),
  );
  const ringWallCenters = getRingTileCenters(room, x, y).filter(
    (tileCenter) => room.isWall(tileCenter.x, tileCenter.y),
  );
  const playerTileCenter = room.getTileCenter(x, y);
  const cornerWallCenter = ringWallCenters.find(
    (tileCenter) =>
      room.isWall(tileCenter.x, playerTileCenter.y) &&
      room.isWall(playerTileCenter.x, tileCenter.y),
  );
  const wallCenter = cornerWallCenter ?? adjacentWallCenters[0];
  if (adjacentWallCenters.length > 0 && ringWallCenters.length >= 4) {
    return createTierEvaluation(3, currentTier, wallCenter);
  }
  if (adjacentWallCenters.length > 0) {
    return createTierEvaluation(2, currentTier, wallCenter);
  }

  return createTierEvaluation(1, currentTier, undefined);
}

function evaluateCrateMimic(
  room: Room,
  player: Player,
  currentTier: number,
): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.Crate)) {
    return { tier: 0, indicator: { room: "cons-effect" } };
  }

  const blockingIndicator = findBlockingIndicator(room, player);
  if (blockingIndicator) return { tier: 1, indicator: blockingIndicator };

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
    return createTierEvaluation(3, currentTier, nearestCrateCenter);
  }
  if (nearbyCrateCenters.length > 0) {
    return createTierEvaluation(2, currentTier, nearestCrateCenter);
  }

  return createTierEvaluation(1, currentTier, undefined);
}

function evaluateLauncherMimic(
  room: Room,
  player: Player,
  currentTier: number,
): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.Launcher)) {
    return { tier: 0, indicator: { room: "cons-effect" } };
  }

  const blockingIndicator = findBlockingIndicator(room, player);
  if (blockingIndicator) return { tier: 1, indicator: blockingIndicator };

  const tileInFrontCenter = getTileCenterInFront(room, player);
  if (
    room.hasTag(
      tileInFrontCenter.x,
      tileInFrontCenter.y,
      TileTagName.LongTable,
    )
  ) {
    return createTierEvaluation(3, currentTier, tileInFrontCenter);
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
      currentTier,
      findNearestTileCenter(nearbyLongTableCenters, x, y),
    );
  }

  return createTierEvaluation(1, currentTier, undefined);
}

function evaluateLoungeChairMimic(
  room: Room,
  player: Player,
  currentTier: number,
): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.LoungeChair) && !room.hadTag(TileTagName.TV)) {
    return { tier: 0, indicator: { room: "cons-effect" } };
  }

  const blockingIndicator = findBlockingIndicator(room, player);
  if (blockingIndicator) return { tier: 1, indicator: blockingIndicator };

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
  const sideChairCenters = getAdjacentTileCenters(room, x, y).filter(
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
    return createTierEvaluation(
      1,
      currentTier,
      facingTVCenters[0] ?? sideChairCenters[0],
    );
  }

  if (!room.isWalkable(tileInFrontCenter.x, tileInFrontCenter.y)) {
    return createTierEvaluation(
      2,
      currentTier,
      currentTier > 2 ? tileInFrontCenter : facingTVCenters[0],
    );
  }

  return createTierEvaluation(3, currentTier, tileInFrontCenter);
}

function evaluateStatueMimic(
  room: Room,
  player: Player,
  currentTier: number,
): MimicEvaluation {
  const { x, y } = player;
  if (!room.hasTag(x, y, TileTagName.OctoPedestal)) {
    return { tier: 0 };
  }

  return createTierEvaluation(3, currentTier, room.getTileCenter(x, y));
}

function findBlockingIndicator(
  room: Room,
  player: Player,
): MimicIndicator | undefined {
  const { x, y } = player;
  const blockingChairCenter = getAdjacentTileCenters(room, x, y).find(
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
  return arePathsBlocked(room, x, y) ? { x, y, icon: "cons-effect" } : undefined;
}

function createTierEvaluation(
  tier: number,
  currentTier: number,
  tileCenter: { x: number; y: number } | undefined,
): MimicEvaluation {
  if (tileCenter && tier < currentTier) {
    return {
      tier,
      indicator: {
        ...tileCenter,
        icon: currentTier === 3 ? "t3-break" : "t2-break",
      },
    };
  }
  if (tileCenter && tier >= 2) {
    return {
      tier,
      indicator: {
        ...tileCenter,
        icon: tier === 3 ? "t3-effect" : "t2-effect",
      },
    };
  }
  return { tier, indicator: { room: "t1-effect" } };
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

export function getMimicProperties(tileIdOrTagName: number | TileTagName) {
  if (typeof tileIdOrTagName === "string") {
    return mimicProperties[tileIdOrTagName]!;
  }
  return Object.entries(mimicProperties).find(([tagName]) =>
    hasTileTag(tileIdOrTagName, tagName),
  )![1];
}
