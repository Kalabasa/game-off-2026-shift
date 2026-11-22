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

type IconName = "t2-effect" | "t3-effect" | "cons-effect";

export interface MimicEvaluation {
  tier: number;
  icons: { name: IconName; x: number; y: number }[];
  roomNameIcon?: "t1-effect" | "cons-effect";
}

const mimicProperties: Partial<
  Record<
    TileTagName,
    {
      name: string;
      moveSpeedFactor: number;
      keepsTierWhileMoving?: boolean;
      evaluate: (room: Room, player: Player) => MimicEvaluation;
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
    evaluate: (room, player) =>
      evaluateTableChairMimic(room, player, TileTagName.DiningChair),
  },
  [TileTagName.Foldable]: {
    name: "folding chair",
    moveSpeedFactor: 0.5,
    evaluate: (room, player) =>
      evaluateTableChairMimic(room, player, TileTagName.Foldable),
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
    evaluate: () => ({ tier: 1, icons: [] }),
  },
};

export function calcMimicTier(room: Room, player: Player): number {
  const { evaluate, keepsTierWhileMoving } = getMimicProperties(
    player.getMimicTarget()!,
  );
  if (player.isMoving() && !keepsTierWhileMoving) return 0;
  return evaluate(room, player).tier;
}

function evaluateDeskChairMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.Desk) && !room.hadTag(TileTagName.DeskChair)) {
    return { tier: 0, icons: [], roomNameIcon: "cons-effect" };
  }

  const blockingIcons = findBlockingIcons(room, player);
  if (blockingIcons.length > 0) return { tier: 1, icons: blockingIcons };

  const tileInFrontCenter = getTileCenterInFront(room, player);
  const isDeskInFront = room.hasTag(
    tileInFrontCenter.x,
    tileInFrontCenter.y,
    TileTagName.Desk,
  );
  if (isDeskInFront && isTileFacing(room, tileInFrontCenter, x, y)) {
    return { tier: 3, icons: createIcons("t3-effect", [tileInFrontCenter]) };
  }
  if (isDeskInFront) {
    return { tier: 2, icons: createIcons("t2-effect", [tileInFrontCenter]) };
  }

  const adjacentDeskCenters = getAdjacentTileCenters(room, x, y).filter(
    (tileCenter) => room.hasTag(tileCenter.x, tileCenter.y, TileTagName.Desk),
  );
  if (
    adjacentDeskCenters.length > 0 &&
    room.isTransparent(tileInFrontCenter.x, tileInFrontCenter.y)
  ) {
    return { tier: 2, icons: createIcons("t2-effect", adjacentDeskCenters) };
  }

  return { tier: 1, icons: [], roomNameIcon: "t1-effect" };
}

function evaluateTableChairMimic(
  room: Room,
  player: Player,
  chairTagName: TileTagName,
): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(chairTagName) && !room.hadTag(TileTagName.Table)) {
    return { tier: 0, icons: [], roomNameIcon: "cons-effect" };
  }

  const blockingIcons = findBlockingIcons(room, player);
  if (blockingIcons.length > 0) return { tier: 1, icons: blockingIcons };

  const tileInFrontCenter = getTileCenterInFront(room, player);
  if (
    room.hasTag(tileInFrontCenter.x, tileInFrontCenter.y, TileTagName.Table)
  ) {
    return { tier: 3, icons: createIcons("t3-effect", [tileInFrontCenter]) };
  }

  const adjacentTableCenters = getAdjacentTileCenters(room, x, y).filter(
    (tileCenter) => room.hasTag(tileCenter.x, tileCenter.y, TileTagName.Table),
  );
  if (
    adjacentTableCenters.length > 0 &&
    room.isTransparent(tileInFrontCenter.x, tileInFrontCenter.y)
  ) {
    return { tier: 2, icons: createIcons("t2-effect", adjacentTableCenters) };
  }

  return { tier: 1, icons: [], roomNameIcon: "t1-effect" };
}

function evaluateTableMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (
    !room.hadTag(TileTagName.Table) &&
    !room.hadTag(TileTagName.DiningChair) &&
    !room.hadTag(TileTagName.Foldable)
  ) {
    return { tier: 0, icons: [], roomNameIcon: "cons-effect" };
  }

  if (arePathsBlocked(room, x, y)) {
    return { tier: 1, icons: createIcons("cons-effect", [{ x, y }]) };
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
    return { tier: 3, icons: createIcons("t3-effect", facingChairCenters) };
  }
  if (adjacentChairCenters.length > 0) {
    return { tier: 2, icons: createIcons("t2-effect", adjacentChairCenters) };
  }

  return { tier: 1, icons: [], roomNameIcon: "t1-effect" };
}

function evaluatePlantMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.Plant)) {
    return { tier: 0, icons: [], roomNameIcon: "cons-effect" };
  }

  const blockingIcons = findBlockingIcons(room, player);
  if (blockingIcons.length > 0) return { tier: 1, icons: blockingIcons };

  const adjacentWallCenters = getAdjacentTileCenters(room, x, y).filter(
    (tileCenter) => room.isWall(tileCenter.x, tileCenter.y),
  );
  const ringWallCenters = getRingTileCenters(room, x, y).filter(
    (tileCenter) => room.isWall(tileCenter.x, tileCenter.y),
  );
  if (adjacentWallCenters.length > 0 && ringWallCenters.length >= 4) {
    return { tier: 3, icons: createIcons("t3-effect", ringWallCenters) };
  }
  if (adjacentWallCenters.length > 0) {
    return { tier: 2, icons: createIcons("t2-effect", adjacentWallCenters) };
  }

  return { tier: 1, icons: [], roomNameIcon: "t1-effect" };
}

function evaluateCrateMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.Crate)) {
    return { tier: 0, icons: [], roomNameIcon: "cons-effect" };
  }

  const blockingIcons = findBlockingIcons(room, player);
  if (blockingIcons.length > 0) return { tier: 1, icons: blockingIcons };

  const nearbyCrateCenters = getTileCentersInTileRadius(
    room,
    x,
    y,
    2.25,
  ).filter((tileCenter) =>
    room.hasTag(tileCenter.x, tileCenter.y, TileTagName.Crate),
  );
  if (nearbyCrateCenters.length >= 2) {
    return { tier: 3, icons: createIcons("t3-effect", nearbyCrateCenters) };
  }
  if (nearbyCrateCenters.length > 0) {
    return { tier: 2, icons: createIcons("t2-effect", nearbyCrateCenters) };
  }

  return { tier: 1, icons: [], roomNameIcon: "t1-effect" };
}

function evaluateLauncherMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.Launcher)) {
    return { tier: 0, icons: [], roomNameIcon: "cons-effect" };
  }

  const blockingIcons = findBlockingIcons(room, player);
  if (blockingIcons.length > 0) return { tier: 1, icons: blockingIcons };

  const tileInFrontCenter = getTileCenterInFront(room, player);
  if (
    room.hasTag(
      tileInFrontCenter.x,
      tileInFrontCenter.y,
      TileTagName.LongTable,
    )
  ) {
    return { tier: 3, icons: createIcons("t3-effect", [tileInFrontCenter]) };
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
    return { tier: 2, icons: createIcons("t2-effect", nearbyLongTableCenters) };
  }

  return { tier: 1, icons: [], roomNameIcon: "t1-effect" };
}

function evaluateLoungeChairMimic(
  room: Room,
  player: Player,
): MimicEvaluation {
  const { x, y } = player;
  if (!room.hadTag(TileTagName.LoungeChair) && !room.hadTag(TileTagName.TV)) {
    return { tier: 0, icons: [], roomNameIcon: "cons-effect" };
  }

  const blockingIcons = findBlockingIcons(room, player);
  if (blockingIcons.length > 0) return { tier: 1, icons: blockingIcons };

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
    return { tier: 1, icons: [], roomNameIcon: "t1-effect" };
  }

  const icons = createIcons("t2-effect", [...facingTVCenters, ...sideChairCenters]);
  if (!room.isWalkable(tileInFrontCenter.x, tileInFrontCenter.y)) {
    return { tier: 2, icons };
  }

  return {
    tier: 3,
    icons: [...icons, ...createIcons("t3-effect", [tileInFrontCenter])],
  };
}

function evaluateStatueMimic(room: Room, player: Player): MimicEvaluation {
  const { x, y } = player;
  if (!room.hasTag(x, y, TileTagName.OctoPedestal)) {
    return { tier: 0, icons: [] };
  }

  return { tier: 3, icons: createIcons("t3-effect", [room.getTileCenter(x, y)]) };
}

function findBlockingIcons(room: Room, player: Player) {
  const { x, y } = player;
  const blockingChairCenters = getAdjacentTileCenters(room, x, y).filter(
    (tileCenter) =>
      [
        TileTagName.DeskChair,
        TileTagName.DiningChair,
        TileTagName.Foldable,
        TileTagName.LoungeChair,
      ].some((tagName) => room.hasTag(tileCenter.x, tileCenter.y, tagName)) &&
      isTileFacing(room, tileCenter, x, y),
  );
  return createIcons("cons-effect", [
    ...blockingChairCenters,
    ...(arePathsBlocked(room, x, y) ? [{ x, y }] : []),
  ]);
}

function createIcons(name: IconName, tileCenters: { x: number; y: number }[]) {
  return tileCenters.map((tileCenter) => ({ name, ...tileCenter }));
}

export function getMimicProperties(tileIdOrTagName: number | TileTagName) {
  if (typeof tileIdOrTagName === "string") {
    return mimicProperties[tileIdOrTagName]!;
  }
  return Object.entries(mimicProperties).find(([tagName]) =>
    hasTileTag(tileIdOrTagName, tagName),
  )![1];
}
