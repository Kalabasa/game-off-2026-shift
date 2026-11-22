import { TileTagName } from "./constants";
import {
  arePathsBlocked,
  getAdjacentPositions,
  getRingPositions,
  getPosInFront,
  getPositionsInTileRadius,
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

  const posInFront = getPosInFront(room, player);
  const isDeskInFront = room.hasTag(
    posInFront.x,
    posInFront.y,
    TileTagName.Desk,
  );
  if (isDeskInFront && isTileFacing(room, posInFront, x, y)) {
    return createTierEvaluation(3, posInFront);
  }
  if (isDeskInFront) {
    return createTierEvaluation(2, posInFront);
  }

  const adjacentDeskPositions = getAdjacentPositions(room, x, y).filter((p) =>
    room.hasTag(p.x, p.y, TileTagName.Desk),
  );
  if (
    adjacentDeskPositions.length > 0 &&
    room.isTransparent(posInFront.x, posInFront.y)
  ) {
    return createTierEvaluation(2, adjacentDeskPositions[0]);
  }

  if (!room.isTransparent(posInFront.x, posInFront.y)) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: {
        x: posInFront.x,
        y: posInFront.y,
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

  const posInFront = getPosInFront(room, player);
  if (
    room.hasTag(posInFront.x, posInFront.y, TileTagName.Table)
  ) {
    return createTierEvaluation(3, posInFront);
  }

  const adjacentTablePositions = getAdjacentPositions(room, x, y).filter(
    (pos) => room.hasTag(pos.x, pos.y, TileTagName.Table),
  );
  if (
    adjacentTablePositions.length > 0 &&
    room.isTransparent(posInFront.x, posInFront.y)
  ) {
    return createTierEvaluation(2, adjacentTablePositions[0]);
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

  const adjacentChairPositions = getAdjacentPositions(room, x, y).filter(
    (pos) =>
      room.hasTag(pos.x, pos.y, TileTagName.DiningChair) ||
      room.hasTag(pos.x, pos.y, TileTagName.Foldable),
  );
  const facingChairPositions = adjacentChairPositions.filter((pos) =>
    isTileFacing(room, pos, x, y),
  );
  if (facingChairPositions.length > 0) {
    return createTierEvaluation(3, facingChairPositions[0]);
  }
  if (adjacentChairPositions.length > 0) {
    return createTierEvaluation(2, adjacentChairPositions[0]);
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

  const adjacentWallPositions = getAdjacentPositions(room, x, y).filter(
    (pos) => room.isWall(pos.x, pos.y),
  );
  const ringWallPositions = getRingPositions(room, x, y).filter((pos) =>
    room.isWall(pos.x, pos.y),
  );
  const playerTilePos = room.getTilePos(x, y);
  const cornerWallPos = ringWallPositions.find(
    (pos) =>
      room.isWall(pos.x, playerTilePos.y) &&
      room.isWall(playerTilePos.x, pos.y),
  );
  const wallPos = cornerWallPos ?? adjacentWallPositions[0];
  if (adjacentWallPositions.length > 0 && ringWallPositions.length >= 4) {
    return createTierEvaluation(3, wallPos);
  }
  if (adjacentWallPositions.length > 0) {
    return createTierEvaluation(2, wallPos);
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

  const nearbyCratePositions = getPositionsInTileRadius(
    room,
    x,
    y,
    2.25,
  ).filter((pos) =>
    room.hasTag(pos.x, pos.y, TileTagName.Crate),
  );
  const nearestCratePos = findNearestPos(nearbyCratePositions, x, y);
  if (nearbyCratePositions.length >= 2) {
    return createTierEvaluation(3, nearestCratePos);
  }
  if (nearbyCratePositions.length > 0) {
    return createTierEvaluation(2, nearestCratePos);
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

  const posInFront = getPosInFront(room, player);
  if (
    room.hasTag(posInFront.x, posInFront.y, TileTagName.LongTable)
  ) {
    return createTierEvaluation(3, posInFront);
  }

  const nearbyLongTablePositions = getPositionsInTileRadius(
    room,
    x,
    y,
    2,
  ).filter((pos) =>
    room.hasTag(pos.x, pos.y, TileTagName.LongTable),
  );
  if (nearbyLongTablePositions.length > 0) {
    return createTierEvaluation(
      2,
      findNearestPos(nearbyLongTablePositions, x, y),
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
  const facingTVPositions = getPositionsInTileRadius(room, x, y, 5).filter(
    (pos) =>
      room.hasTag(pos.x, pos.y, TileTagName.TV) &&
      isInDirection(
        room,
        "front",
        facing,
        pos.x - x,
        pos.y - y,
      ) &&
      isInDirection(
        room,
        "front",
        room.getFacingAt(pos.x, pos.y),
        x - pos.x,
        y - pos.y,
      ),
  );
  const sideChairPositions = getAdjacentPositions(room, x, y).filter(
    (pos) =>
      room.hasTag(pos.x, pos.y, TileTagName.LoungeChair) &&
      isInDirection(
        room,
        "sideStraight",
        facing,
        pos.x - x,
        pos.y - y,
      ),
  );
  const posInFront = getPosInFront(room, player);
  if (
    facingTVPositions.length === 0 ||
    sideChairPositions.length === 0 ||
    !room.isTransparent(posInFront.x, posInFront.y)
  ) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: "t1-effect" },
    };
  }

  if (!room.isWalkable(posInFront.x, posInFront.y)) {
    return createTierEvaluation(2, facingTVPositions[0]);
  }

  return createTierEvaluation(3, posInFront);
}

function evaluateStatueMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (!room.hasTag(x, y, TileTagName.OctoPedestal)) {
    return { tier: 0, playerIndicator: 0 };
  }

  return createTierEvaluation(3, room.getTilePos(x, y));
}

function findBlockingIndicator(
  room: Room,
  player: Player,
): MimicIndicator | undefined {
  const { x, y } = player;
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
    return { ...blockingChairPos, icon: "cons-effect" };
  }
  return arePathsBlocked(room, x, y)
    ? { x, y, icon: "cons-effect" }
    : undefined;
}

function createTierEvaluation(
  tier: 2 | 3,
  pos: { x: number; y: number },
): MimicEvaluation {
  return {
    tier,
    playerIndicator: tier,
    worldIndicator: {
      ...pos,
      icon: tier === 3 ? "t3-effect" : "t2-effect",
    },
  };
}

function findNearestPos(
  positions: { x: number; y: number }[],
  x: number,
  y: number,
) {
  return positions.sort(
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
