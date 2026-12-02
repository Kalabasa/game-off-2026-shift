import { Facing, TileTagName } from "./constants";
import {
  arePathsBlocked,
  findBlocked,
  findBlockedInFront,
  getAdjacentPositions,
  getRingPositions,
  getPosInFront,
  getPositionsInTileRadius,
  isInDirection,
  isTileFacing,
} from "./mimic_rules";
import type { Player } from "./player";
import { Preconditions } from "./preconditions";
import { hasTileTag, type Room } from "./room";

export type IndicatorType = "effect" | "break" | "block";

export type MimicIndicator =
  | { room: false; x: number; y: number; type: IndicatorType; tier: number }
  | { room: true; type: IndicatorType; tier: number };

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
      comment?: string;
      moveSpeedFactor: number;
      moveAnimationName?: string;
      showsTileWhenNotMoving?: boolean;
      // if player not passed, evaluate as if player is in an empty room
      evaluate: (
        room: Room,
        player: Player | undefined,
        lastEvaluation: MimicEvaluation | undefined,
      ) => MimicEvaluation;
    }
  >
> = {
  [TileTagName.DeskChair]: {
    name: "swivel chair",
    comment: "interesting vehicle..",
    moveSpeedFactor: 0.8,
    evaluate: withCommon(withMoveableCheck(evaluateDeskChairMimic)),
  },
  [TileTagName.DiningChair]: {
    name: "wooden chair",
    comment: "feels like it needs a table",
    moveSpeedFactor: 0.5,
    evaluate: withCommon(
      withMoveableCheck((room, player) =>
        evaluateTableChairMimic(room, player, TileTagName.DiningChair),
      ),
    ),
  },
  [TileTagName.Foldable]: {
    name: "folding chair",
    comment: "it can probably fit into thin holes",
    moveSpeedFactor: 0.6,
    moveAnimationName: "foldable-walk",
    showsTileWhenNotMoving: true,
    evaluate: withCommon((room, player) =>
      player && room.isTunnel(player.x, player.y)
        ? { tier: 3, playerIndicator: 3 }
        : withMoveableCheck((room, player) =>
            evaluateTableChairMimic(room, player, TileTagName.Foldable),
          )(room, player),
    ),
  },
  [TileTagName.DiningTable]: {
    name: "table",
    comment: "it looks so inviting",
    moveSpeedFactor: 0.5,
    evaluate: withCommon(withMoveableCheck(evaluateTableMimic)),
  },
  [TileTagName.Plant]: {
    name: "plant",
    comment: "i can finally sit peacefully in a corner",
    moveSpeedFactor: 0.05,
    evaluate: withCommon(withMoveableCheck(evaluatePlantMimic)),
  },
  [TileTagName.Crate]: {
    name: "crate",
    comment: "the more the merrier",
    moveSpeedFactor: 0.05,
    evaluate: withCommon(withMoveableCheck(evaluateCrateMimic)),
  },
  [TileTagName.Bin]: {
    name: "bin",
    comment: "left to rot in a corner",
    moveSpeedFactor: 0.05,
    evaluate: withCommon(withMoveableCheck(evaluateBinMimic)),
  },
  [TileTagName.Cabinet]: {
    name: "cabinet",
    comment: "a humble piece of furniture",
    moveSpeedFactor: 0.05,
    evaluate: withCommon(withMoveableCheck(evaluateCabinetMimic)),
  },
  [TileTagName.GasTank]: {
    name: "gas tank",
    comment: "i don't know where this fits",
    moveSpeedFactor: 0.05,
    evaluate: withCommon(withMoveableCheck(evaluateGasTankMimic)),
  },
  [TileTagName.Trolley]: {
    name: "trolley",
    comment: "not sure where this fits",
    moveSpeedFactor: 0.8,
    evaluate: withCommon(withMoveableCheck(evaluateTrolleyMimic)),
  },
  [TileTagName.BarStool]: {
    name: "bar stool",
    comment: "the bar is high",
    moveSpeedFactor: 0.5,
    evaluate: withCommon(withMoveableCheck(evaluateBarStoolMimic)),
  },
  [TileTagName.Launcher]: {
    name: "ball launcher",
    comment: "what would i launch?",
    moveSpeedFactor: 0,
    evaluate: withCommon(
      withMoveableCheck((room, player) => {
        const evaluation = evaluateLauncherMimic(room, player);
        if (player?.hasFiredRecently()) {
          return { ...evaluation, tier: 0 };
        }
        return evaluation;
      }),
    ),
  },
  [TileTagName.LoungeChair]: {
    name: "lounge chair",
    comment: "where's the TV?",
    moveSpeedFactor: 0.2,
    evaluate: withCommon(withMoveableCheck(evaluateLoungeChairMimic)),
  },
  [TileTagName.OctoStatue]: {
    name: "statue",
    comment: "it feels familiar somehow",
    moveSpeedFactor: 0.9,
    evaluate: withCommon(evaluateStatueMimic),
  },
  [TileTagName.Suit]: {
    name: "guard suit",
    comment: "it won't fool anyone up close",
    moveSpeedFactor: 0.5,
    moveAnimationName: "suit-walk",
    evaluate: withCommon(evaluateSuitMimic),
  },
};

function evaluateDeskChairMimic(room: Room, player?: Player): MimicEvaluation {
  if (!room.hadTag(TileTagName.Desk) && !room.hadTag(TileTagName.DeskChair)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: true, type: "block", tier: 0 },
    };
  }

  if (!player) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: true, type: "effect", tier: 1 },
    };
  }

  const { x, y } = player;
  const blockedIndicator = findBlockedIndicator(room, player);
  if (blockedIndicator) {
    return { tier: 0, playerIndicator: 0, worldIndicator: blockedIndicator };
  }

  const posInFront = getPosInFront(room, player);
  const isDeskInFront =
    posInFront && room.hasTag(posInFront.x, posInFront.y, TileTagName.Desk);
  if (isDeskInFront && isTileFacing(room, posInFront, x, y)) {
    return makeEvaluation(3, posInFront);
  }
  if (isDeskInFront) return makeEvaluation(2, posInFront);
  const blockedInFrontIndicator = findBlockedInFrontIndicator(room, player);
  if (blockedInFrontIndicator) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: blockedInFrontIndicator,
    };
  }

  const adjacentDeskPos = getAdjacentPositions(room, x, y).find((pos) =>
    room.hasTag(pos.x, pos.y, TileTagName.Desk),
  );
  if (adjacentDeskPos) return makeEvaluation(2, adjacentDeskPos);

  return {
    tier: 1,
    playerIndicator: 1,
    worldIndicator: { room: true, type: "effect", tier: 1 },
  };
}

function evaluateTableChairMimic(
  room: Room,
  player: Player | undefined,
  chairTagName: TileTagName,
): MimicEvaluation {
  if (!room.hadTag(chairTagName) && !room.hadTag(TileTagName.Table)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: true, type: "block", tier: 0 },
    };
  }

  if (!player) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: true, type: "effect", tier: 1 },
    };
  }

  const { x, y } = player;
  const blockedIndicator = findBlockedIndicator(room, player);
  if (blockedIndicator) {
    return { tier: 0, playerIndicator: 0, worldIndicator: blockedIndicator };
  }

  const posInFront = getPosInFront(room, player);
  if (
    posInFront &&
    room.hasTag(posInFront.x, posInFront.y, TileTagName.Table)
  ) {
    return makeEvaluation(3, posInFront);
  }
  const blockedPosInFront = findBlockedInFront(room, player);
  if (
    blockedPosInFront &&
    !(
      chairTagName === TileTagName.Foldable &&
      room.isTunnel(blockedPosInFront.x, blockedPosInFront.y)
    )
  ) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: {
        room: false,
        ...blockedPosInFront,
        type: "block",
        tier: 0,
      },
    };
  }

  const adjacentTablePos = getAdjacentPositions(room, x, y).find((pos) =>
    room.hasTag(pos.x, pos.y, TileTagName.Table),
  );
  if (adjacentTablePos) return makeEvaluation(2, adjacentTablePos);

  return {
    tier: 1,
    playerIndicator: 1,
    worldIndicator: { room: true, type: "effect", tier: 1 },
  };
}

function evaluateTableMimic(room: Room, player?: Player): MimicEvaluation {
  if (
    !room.hadTag(TileTagName.Table) &&
    !room.hadTag(TileTagName.DiningChair) &&
    !room.hadTag(TileTagName.Foldable)
  ) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: true, type: "block", tier: 0 },
    };
  }

  if (!player) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: true, type: "effect", tier: 1 },
    };
  }

  const { x, y } = player;
  if (arePathsBlocked(room, x, y)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: {
        room: false,
        ...room.getTilePos(x, y),
        type: "block",
        tier: 0,
      },
    };
  }

  const adjacentChairPositions = getAdjacentPositions(room, x, y).filter(
    (pos) =>
      room.hasTag(pos.x, pos.y, TileTagName.DiningChair) ||
      room.hasTag(pos.x, pos.y, TileTagName.Foldable),
  );
  const facingChairPos = adjacentChairPositions.find((pos) =>
    isTileFacing(room, pos, x, y),
  );
  if (facingChairPos) return makeEvaluation(3, facingChairPos);
  if (adjacentChairPositions.length > 0) {
    return makeEvaluation(2, adjacentChairPositions[0]);
  }

  return {
    tier: 1,
    playerIndicator: 1,
    worldIndicator: { room: true, type: "effect", tier: 1 },
  };
}

function evaluatePlantMimic(room: Room, player?: Player): MimicEvaluation {
  if (!room.hadTag(TileTagName.Plant)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: true, type: "block", tier: 0 },
    };
  }

  if (!player) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: true, type: "effect", tier: 1 },
    };
  }

  const { x, y } = player;
  const blockedIndicator = findBlockedIndicator(room, player);
  if (blockedIndicator) {
    return { tier: 0, playerIndicator: 0, worldIndicator: blockedIndicator };
  }

  const playerTilePos = room.getTilePos(x, y);
  const cornerWallPos = getRingPositions(room, x, y).find(
    (pos) =>
      room.isWall(pos.x, pos.y) &&
      room.isWall(pos.x, playerTilePos.y) &&
      room.isWall(playerTilePos.x, pos.y),
  );
  if (cornerWallPos) return makeEvaluation(3, cornerWallPos);

  const adjacentWallPos = getAdjacentPositions(room, x, y).find((pos) =>
    room.isWall(pos.x, pos.y),
  );
  if (adjacentWallPos) return makeEvaluation(2, adjacentWallPos);

  return {
    tier: 1,
    playerIndicator: 1,
    worldIndicator: { room: true, type: "effect", tier: 1 },
  };
}

function evaluateCrateMimic(room: Room, player?: Player): MimicEvaluation {
  if (!room.hadTag(TileTagName.Crate)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: true, type: "block", tier: 0 },
    };
  }

  if (!player) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: true, type: "effect", tier: 1 },
    };
  }

  const { x, y } = player;
  const blockedIndicator = findBlockedIndicator(room, player);
  if (blockedIndicator) {
    return { tier: 0, playerIndicator: 0, worldIndicator: blockedIndicator };
  }

  const adjacentPositions = getAdjacentPositions(room, x, y);
  const adjacentCratePositions = adjacentPositions.filter((pos) =>
    room.hasTag(pos.x, pos.y, TileTagName.Crate),
  );
  const isWallAdjacent = adjacentPositions.some((pos) =>
    room.isWall(pos.x, pos.y),
  );
  if (
    (adjacentCratePositions.length > 0 && isWallAdjacent) ||
    adjacentCratePositions.length >= 2
  ) {
    return makeEvaluation(3, adjacentCratePositions[0]);
  }
  if (adjacentCratePositions.length > 0) {
    return makeEvaluation(2, adjacentCratePositions[0]);
  }

  return {
    tier: 1,
    playerIndicator: 1,
    worldIndicator: { room: true, type: "effect", tier: 1 },
  };
}

function evaluateBinMimic(room: Room, player?: Player): MimicEvaluation {
  if (
    !room.hadTag(TileTagName.Bin) &&
    !room.hadTag(TileTagName.DiningChair) &&
    !room.hadTag(TileTagName.DiningTable) &&
    !room.hadTag(TileTagName.Bar) &&
    !room.hadTag(TileTagName.BarStool) &&
    !room.hadTag(TileTagName.Vending) &&
    !room.hadTag(TileTagName.Toilet)
  ) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: true, type: "block", tier: 0 },
    };
  }

  if (!player) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: true, type: "effect", tier: 1 },
    };
  }

  const { x, y } = player;
  const blockedIndicator = findBlockedIndicator(room, player);
  if (blockedIndicator) {
    return { tier: 0, playerIndicator: 0, worldIndicator: blockedIndicator };
  }

  const playerTilePos = room.getTilePos(x, y);
  const eastOrWestVendingOrToiletPos = getAdjacentPositions(room, x, y).find(
    (pos) =>
      pos.y === playerTilePos.y &&
      (room.hasTag(pos.x, pos.y, TileTagName.Vending) ||
        room.hasTag(pos.x, pos.y, TileTagName.Toilet)),
  );
  if (eastOrWestVendingOrToiletPos) {
    return makeEvaluation(3, eastOrWestVendingOrToiletPos);
  }

  const cornerWallPos = getRingPositions(room, x, y).find(
    (pos) =>
      room.isWall(pos.x, pos.y) &&
      room.isWall(pos.x, playerTilePos.y) &&
      room.isWall(playerTilePos.x, pos.y),
  );
  if (cornerWallPos) return makeEvaluation(3, cornerWallPos);

  const adjacentWallPos = getAdjacentPositions(room, x, y).find((pos) =>
    room.isWall(pos.x, pos.y),
  );
  if (adjacentWallPos) return makeEvaluation(2, adjacentWallPos);

  return {
    tier: 1,
    playerIndicator: 1,
    worldIndicator: { room: true, type: "effect", tier: 1 },
  };
}

function evaluateCabinetMimic(room: Room, player?: Player): MimicEvaluation {
  if (
    !room.hadTag(TileTagName.Cabinet) &&
    !room.hadTag(TileTagName.DeskChair) &&
    !room.hadTag(TileTagName.OfficeDesk) &&
    !room.hadTag(TileTagName.Bed)
  ) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: true, type: "block", tier: 0 },
    };
  }

  if (!player) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: true, type: "effect", tier: 1 },
    };
  }

  const { x, y } = player;
  const blockedIndicator = findBlockedIndicator(room, player);
  if (blockedIndicator) {
    return { tier: 0, playerIndicator: 0, worldIndicator: blockedIndicator };
  }

  const blockedPosInFront = findBlockedInFront(room, player);
  if (
    blockedPosInFront &&
    !room.hasTag(blockedPosInFront.x, blockedPosInFront.y, TileTagName.Bed)
  ) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: {
        room: false,
        ...blockedPosInFront,
        type: "block",
        tier: 0,
      },
    };
  }

  const facing = player.getMimicFacing();
  const playerTilePos = room.getTilePos(x, y);
  const posBehind = getAdjacentPositions(room, x, y).find((pos) =>
    isInDirection(
      room,
      "backStraight",
      facing,
      pos.x - playerTilePos.x,
      pos.y - playerTilePos.y,
    ),
  );
  if (posBehind && room.isWall(posBehind.x, posBehind.y)) {
    return makeEvaluation(3, posBehind);
  }

  const adjacentWallPos = getAdjacentPositions(room, x, y).find((pos) =>
    room.isWall(pos.x, pos.y),
  );
  if (adjacentWallPos) return makeEvaluation(2, adjacentWallPos);

  return {
    tier: 1,
    playerIndicator: 1,
    worldIndicator: { room: true, type: "effect", tier: 1 },
  };
}

function evaluateGasTankMimic(room: Room, player?: Player): MimicEvaluation {
  if (
    !room.hadTag(TileTagName.GasTank) &&
    !room.hadTag(TileTagName.Desk) &&
    !room.hadTag(TileTagName.LabFurniture) &&
    !room.hadTag(TileTagName.HazardFloor) &&
    !room.hadTag(TileTagName.Pipes) &&
    !room.hadTag(TileTagName.Toilet)
  ) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: true, type: "block", tier: 0 },
    };
  }

  if (!player) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: true, type: "effect", tier: 1 },
    };
  }

  const { x, y } = player;
  const blockedIndicator = findBlockedIndicator(room, player);
  if (blockedIndicator) {
    return { tier: 0, playerIndicator: 0, worldIndicator: blockedIndicator };
  }

  if (room.hasTag(x, y, TileTagName.HazardFloor)) {
    return makeEvaluation(3, room.getTilePos(x, y));
  }

  const adjacentPositions = getAdjacentPositions(room, x, y);
  const adjacentPipesPos = adjacentPositions.find((pos) =>
    room.hasTag(pos.x, pos.y, TileTagName.Pipes),
  );
  if (adjacentPipesPos) return makeEvaluation(3, adjacentPipesPos);

  const playerTilePos = room.getTilePos(x, y);
  const eastOrWestToiletPos = adjacentPositions.find(
    (pos) =>
      pos.y === playerTilePos.y &&
      room.hasTag(pos.x, pos.y, TileTagName.Toilet),
  );
  if (eastOrWestToiletPos) return makeEvaluation(3, eastOrWestToiletPos);

  const adjacentLabFurniturePos = adjacentPositions.find((pos) =>
    room.hasTag(pos.x, pos.y, TileTagName.LabFurniture),
  );
  const isWallAdjacent = adjacentPositions.some((pos) =>
    room.isWall(pos.x, pos.y),
  );
  if (adjacentLabFurniturePos && isWallAdjacent) {
    return makeEvaluation(3, adjacentLabFurniturePos);
  }
  if (adjacentLabFurniturePos) {
    return makeEvaluation(2, adjacentLabFurniturePos);
  }

  return {
    tier: 1,
    playerIndicator: 1,
    worldIndicator: { room: true, type: "effect", tier: 1 },
  };
}

function evaluateTrolleyMimic(room: Room, player?: Player): MimicEvaluation {
  if (!room.hadTag(TileTagName.Bar) && !room.hadTag(TileTagName.LabFurniture)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: true, type: "block", tier: 0 },
    };
  }

  if (!player) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: true, type: "effect", tier: 1 },
    };
  }

  const { x, y } = player;
  const blockedIndicator = findBlockedIndicator(room, player);
  if (blockedIndicator) {
    return { tier: 0, playerIndicator: 0, worldIndicator: blockedIndicator };
  }

  const adjacentPositions = getAdjacentPositions(room, x, y);
  const adjacentBarOrLabFurniturePos = adjacentPositions.find(
    (pos) =>
      room.hasTag(pos.x, pos.y, TileTagName.Bar) ||
      room.hasTag(pos.x, pos.y, TileTagName.LabFurniture),
  );
  const isWallAdjacent = adjacentPositions.some((pos) =>
    room.isWall(pos.x, pos.y),
  );
  if (adjacentBarOrLabFurniturePos && isWallAdjacent) {
    return makeEvaluation(3, adjacentBarOrLabFurniturePos);
  }
  if (adjacentBarOrLabFurniturePos) {
    return makeEvaluation(2, adjacentBarOrLabFurniturePos);
  }

  return {
    tier: 1,
    playerIndicator: 1,
    worldIndicator: { room: true, type: "effect", tier: 1 },
  };
}

function evaluateBarStoolMimic(room: Room, player?: Player): MimicEvaluation {
  if (!room.hadTag(TileTagName.BarStool) && !room.hadTag(TileTagName.Bar)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: true, type: "block", tier: 0 },
    };
  }

  if (!player) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: true, type: "effect", tier: 1 },
    };
  }

  const { x, y } = player;
  const blockedIndicator = findBlockedIndicator(room, player);
  if (blockedIndicator) {
    return { tier: 0, playerIndicator: 0, worldIndicator: blockedIndicator };
  }

  const playerTilePos = room.getTilePos(x, y);
  const adjacentBarPositions = getAdjacentPositions(room, x, y).filter((pos) =>
    room.hasTag(pos.x, pos.y, TileTagName.Bar),
  );
  const eastOrWestBarPos = adjacentBarPositions.find(
    (pos) => pos.y === playerTilePos.y,
  );
  if (eastOrWestBarPos) return makeEvaluation(3, eastOrWestBarPos);
  if (adjacentBarPositions.length > 0) {
    return makeEvaluation(2, adjacentBarPositions[0]);
  }

  return {
    tier: 1,
    playerIndicator: 1,
    worldIndicator: { room: true, type: "effect", tier: 1 },
  };
}

function evaluateLauncherMimic(room: Room, player?: Player): MimicEvaluation {
  if (!room.hadTag(TileTagName.Launcher)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: true, type: "block", tier: 0 },
    };
  }

  if (!player) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: true, type: "effect", tier: 1 },
    };
  }

  const { x, y } = player;
  const blockedIndicator = findBlockedIndicator(room, player);
  if (blockedIndicator) {
    return { tier: 0, playerIndicator: 0, worldIndicator: blockedIndicator };
  }

  const posInFront = getPosInFront(room, player);
  if (
    posInFront &&
    room.hasTag(posInFront.x, posInFront.y, TileTagName.LongTable)
  ) {
    return makeEvaluation(3, posInFront);
  }

  const adjacentLongTablePos = getAdjacentPositions(room, x, y).find((pos) =>
    room.hasTag(pos.x, pos.y, TileTagName.LongTable),
  );
  if (adjacentLongTablePos) return makeEvaluation(2, adjacentLongTablePos);

  return {
    tier: 1,
    playerIndicator: 1,
    worldIndicator: { room: true, type: "effect", tier: 1 },
  };
}

function evaluateLoungeChairMimic(
  room: Room,
  player?: Player,
): MimicEvaluation {
  if (!room.hadTag(TileTagName.LoungeChair) && !room.hadTag(TileTagName.TV)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: true, type: "block", tier: 0 },
    };
  }

  if (!player) {
    return {
      tier: 1,
      playerIndicator: 1,
      worldIndicator: { room: true, type: "effect", tier: 1 },
    };
  }

  const { x, y } = player;
  const blockedIndicator = findBlockedIndicator(room, player);
  if (blockedIndicator) {
    return { tier: 0, playerIndicator: 0, worldIndicator: blockedIndicator };
  }

  const blockedInFrontIndicator = findBlockedInFrontIndicator(room, player);
  if (blockedInFrontIndicator) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: blockedInFrontIndicator,
    };
  }

  const facing = player.getMimicFacing();
  const adjacentChairPositions = getAdjacentPositions(room, x, y).filter(
    (pos) => room.hasTag(pos.x, pos.y, TileTagName.LoungeChair),
  );
  const sideChairPos = adjacentChairPositions.find(
    (pos) =>
      room.getFacingAt(pos.x, pos.y) === facing &&
      isInDirection(room, "sideStraight", facing, pos.x - x, pos.y - y),
  );

  const facingTVPos = getPositionsInTileRadius(room, x, y, 5).find(
    (pos) =>
      room.hasTag(pos.x, pos.y, TileTagName.TV) &&
      isInDirection(room, "front", facing, pos.x - x, pos.y - y) &&
      isInDirection(
        room,
        "front",
        room.getFacingAt(pos.x, pos.y),
        x - pos.x,
        y - pos.y,
      ),
  );

  if (sideChairPos && facingTVPos) return makeEvaluation(3, facingTVPos);
  if (adjacentChairPositions.length > 0) {
    return makeEvaluation(2, adjacentChairPositions[0]);
  }

  return {
    tier: 1,
    playerIndicator: 1,
    worldIndicator: { room: true, type: "effect", tier: 1 },
  };
}

function evaluateStatueMimic(room: Room, player?: Player): MimicEvaluation {
  if (!player || !room.hasTag(player.x, player.y, TileTagName.OctoPedestal)) {
    return {
      tier: 0,
      playerIndicator: 0,
      worldIndicator: { room: true, tier: 0, type: "block" },
    };
  }

  return makeEvaluation(3, room.getTilePos(player.x, player.y));
}

function evaluateSuitMimic(room: Room, player?: Player): MimicEvaluation {
  if (!player || player.getMimicFacing() !== Facing.North) {
    return { tier: 1, playerIndicator: 1 };
  }

  const posInFront = getPosInFront(room, player);
  if (room.hasTag(posInFront.x, posInFront.y, TileTagName.Toilet)) {
    return makeEvaluation(3, posInFront);
  }

  return { tier: 1, playerIndicator: 1 };
}

function findBlockedIndicator(
  room: Room,
  player: Player,
): MimicIndicator | undefined {
  const blockedPos = findBlocked(room, player.x, player.y);
  return blockedPos
    ? { room: false, ...blockedPos, type: "block", tier: 0 }
    : undefined;
}

function findBlockedInFrontIndicator(
  room: Room,
  player: Player,
): MimicIndicator | undefined {
  const blockedPos = findBlockedInFront(room, player);
  return blockedPos
    ? { room: false, ...blockedPos, type: "block", tier: 0 }
    : undefined;
}

function makeEvaluation(
  tier: 2 | 3 | 4,
  pos: { x: number; y: number },
): MimicEvaluation {
  return {
    tier,
    playerIndicator: tier,
    worldIndicator: { room: false, ...pos, type: "effect", tier },
  };
}

function withMoveableCheck(
  evaluate: (room: Room, player?: Player) => MimicEvaluation,
) {
  return (room: Room, player?: Player): MimicEvaluation => {
    const evaluation = evaluate(room, player);
    if (!player) return evaluation;
    if (player.isMoving(room)) return { ...evaluation, tier: 0 };
    if (evaluation.tier === 3) {
      const tilePos = room.getTilePos(player.x, player.y);
      if (
        Math.round(tilePos.x - player.x) === 0 &&
        Math.round(tilePos.y - player.y) === 0
      ) {
        return makeEvaluation(4, tilePos);
      }
    }
    return evaluation;
  };
}

function withCommon(
  evaluate: (room: Room, player?: Player) => MimicEvaluation,
) {
  return (
    room: Room,
    player: Player | undefined,
    lastEvaluation: MimicEvaluation | undefined,
  ): MimicEvaluation => {
    let evaluation = evaluate(room, player);

    if (player?.getEggs().has(TileTagName.EggCamo) && evaluation.tier > 0) {
      evaluation = {
        ...evaluation,
        tier: Math.min(evaluation.tier + 1, 4),
        playerIndicator: Math.min(evaluation.playerIndicator + 1, 4),
        worldIndicator: evaluation.worldIndicator && {
          ...evaluation.worldIndicator,
          tier: Math.min(evaluation.worldIndicator.tier + 1, 4),
        },
      };
    }

    if (player?.isCarryingSpecimen()) {
      evaluation = {
        ...evaluation,
        tier: Math.max(evaluation.tier - 1, 0),
        playerIndicator: Math.max(evaluation.playerIndicator - 1, 0),
        worldIndicator: evaluation.worldIndicator && {
          ...evaluation.worldIndicator,
          tier: Math.max(evaluation.worldIndicator.tier - 1, 0),
        },
      };
    }

    const lastIndicator = lastEvaluation?.worldIndicator;
    if (
      lastEvaluation &&
      evaluation.playerIndicator < lastEvaluation.playerIndicator &&
      lastIndicator
    ) {
      const tier = lastEvaluation.playerIndicator;
      return {
        ...evaluation,
        worldIndicator: lastIndicator.room
          ? { room: true, type: "break", tier }
          : {
              room: false,
              x: lastIndicator.x,
              y: lastIndicator.y,
              type: "break",
              tier,
            },
      };
    }
    return evaluation;
  };
}

export function getMimicProperties(tileIdOrTagName: number | TileTagName) {
  if (typeof tileIdOrTagName === "string") {
    return Preconditions.require(mimicProperties[tileIdOrTagName]);
  }
  return Preconditions.require(
    Object.entries(mimicProperties).find(([tagName]) =>
      hasTileTag(tileIdOrTagName, tagName),
    ),
  )[1];
}
