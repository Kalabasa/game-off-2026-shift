import { Sprite } from "pixi.js";
import forkliftSheetData from "../assets/generated/forklift.json";
import forkliftSheetUrl from "../assets/generated/forklift.png?url";
import {
  findLoopedFrameAt,
  getDirection,
  getTagFrames,
  isAngleWestward,
  loadSpritesheet,
} from "./animation";
import { EntityName, Facing, TileTagName } from "./constants";
import { deltaAngle, Enemy } from "./enemy";
import { AlertState, Guard } from "./guard";
import { project } from "./ldtk";
import { getOppositeFacing, hasTileTag, type Room } from "./room";

const FORKLIFT_SPEED = 0.2;

const FORKLIFT_SHEET = await loadSpritesheet(
  forkliftSheetUrl,
  forkliftSheetData,
);

export class Forklift extends Enemy {
  protected readonly dampenFactor = 0.8;
  protected readonly moveFactor = 0.1;
  readonly view = new Sprite({ anchor: 0.5 });
  private readonly carryingView = new Sprite({ anchor: 0.5 });
  private time = 0;
  private facing = Facing.South;
  private path: { x: number; y: number; facing: Facing }[] = [];
  private target: { x: number; y: number } | null = null;
  private isCarrying = false;
  private operator: Guard | null = null;
  private pause = 0;

  constructor(
    x: number,
    y: number,
    width: number,
    height: number,
    private readonly dropoff: { x: number; y: number },
  ) {
    super(x, y, width, height);
    this.faceAngle = (this.facing * Math.PI) / 2;
    this.view.addChild(this.carryingView);
  }

  update(room: Room) {
    super.update(room);
    this.time++;

    if (this.operator) {
      const operatorTileCenter = room.getTileCenter(
        this.operator.x,
        this.operator.y,
      );
      const tileCenter = room.getTileCenter(this.x, this.y);
      const isOperatorNear =
        Math.abs(operatorTileCenter.x - tileCenter.x) <= room.tileSize &&
        Math.abs(operatorTileCenter.y - tileCenter.y) <= room.tileSize;
      if (this.operator.getAlertState() === AlertState.Idle && isOperatorNear) {
        this.pause--;
      } else {
        this.pause = 80;
      }
      if (this.pause <= 0) {
        room.removeGuard(this.operator);
        this.operator = null;
        this.pause = 150;
      }
      return;
    }

    if (
      room
        .getGuards()
        .some((guard) => guard.getAlertState() === AlertState.Alert)
    ) {
      const operatorTileCenter = [
        getClockwiseFacing(this.facing),
        getCounterclockwiseFacing(this.facing),
      ]
        .map((sideFacing) =>
          room.getTileCenterInFront(this.x, this.y, sideFacing),
        )
        .find((tileCenter) => room.isWalkable(tileCenter.x, tileCenter.y));
      if (operatorTileCenter) {
        const { width, height } = project.defs.entities.find(
          (def) => def.identifier === EntityName.Guard,
        )!;
        this.operator = new Guard(
          operatorTileCenter.x,
          operatorTileCenter.y,
          width,
          height,
          [],
          [operatorTileCenter],
        );
        room.addGuard(this.operator);
        this.los = [];
        this.playerDetectedTime = 0;
        return;
      }
    }

    this.faceAngle +=
      deltaAngle(this.faceAngle, (this.facing * Math.PI) / 2) * 0.03;
    this.updateVision(room);

    if (this.pause > 0) {
      this.pause--;
      return;
    }

    if (!this.isCarrying) {
      const tileCenterInFront = room.getTileCenterInFront(
        this.x,
        this.y,
        this.facing,
      );
      const isCrateMimicInFront = isCrateMimicAt(
        room,
        tileCenterInFront.x,
        tileCenterInFront.y,
      );
      const isCrateInFront = room.hasTag(
        tileCenterInFront.x,
        tileCenterInFront.y,
        TileTagName.Crate,
      );
      if (isCrateMimicInFront || isCrateInFront) {
        if (isCrateMimicInFront) {
          room.player.won = true;
        } else if (room.countTilesWithTag(TileTagName.Crate) > 2) {
          room.removeTile(tileCenterInFront.x, tileCenterInFront.y);
        }
        this.isCarrying = true;
        this.path = [];
        this.target = null;
        this.pause = 60;
        return;
      }
    }

    while (
      this.path.length &&
      Math.hypot(this.path[0].x - this.x, this.path[0].y - this.y) < 1
    ) {
      this.path.shift();
    }
    const next = this.path[0];
    if (next) {
      const dx = next.x - this.x;
      const dy = next.y - this.y;
      const dist = Math.hypot(dx, dy);
      this.facing = next.facing;
      this.move((dx / dist) * FORKLIFT_SPEED, (dy / dist) * FORKLIFT_SPEED);
      return;
    }

    if (this.target) {
      this.target = null;
      if (this.isCarrying) {
        this.isCarrying = false;
        this.pause = 60;
      }
      return;
    }

    const found = findVehiclePath(
      room,
      this.x,
      this.y,
      this.facing,
      (x, y, facing) =>
        this.isCarrying
          ? x === this.dropoff.x &&
            y === this.dropoff.y &&
            facing === Facing.North
          : room.hasTag(x, y, TileTagName.Crate) || isCrateMimicAt(room, x, y),
    );
    if (!found) return;
    this.path = found.path;
    this.target = found.target;
  }

  override isProvidingVision() {
    return !this.operator;
  }

  render() {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    const faceAngle = (this.facing * Math.PI) / 2;
    const direction = getDirection(faceAngle);
    const tagName = this.operator ? `unoccupied-${direction}` : direction;
    const elapsedMs = (this.time * 1000) / 60;
    this.view.texture = findLoopedFrameAt(
      getTagFrames(FORKLIFT_SHEET, tagName, "base"),
      elapsedMs,
    ).frame.texture;
    this.carryingView.texture = findLoopedFrameAt(
      getTagFrames(FORKLIFT_SHEET, tagName, "carrying"),
      elapsedMs,
    ).frame.texture;
    this.carryingView.visible = this.isCarrying;
    this.view.scale.x = isAngleWestward(faceAngle) ? -1 : 1;
  }
}

function findVehiclePath(
  room: Room,
  x: number,
  y: number,
  facing: Facing,
  isTarget: (x: number, y: number, facing: Facing) => boolean,
) {
  interface Move {
    x: number;
    y: number;
    facing: Facing;
    corner: { x: number; y: number } | null;
    cost: number;
    parent: Move | null;
    target: { x: number; y: number } | null;
  }
  const open: Move[] = [
    {
      ...room.getTileCenter(x, y),
      facing,
      corner: null,
      cost: 0,
      parent: null,
      target: null,
    },
  ];
  const visited = new Set<string>();
  while (open.length) {
    const move = open.reduce((a, b) => (b.cost < a.cost ? b : a));
    open.splice(open.indexOf(move), 1);
    if (move.cost > 30) return null;
    if (move.target) {
      const path: { x: number; y: number; facing: Facing }[] = [];
      for (let pathMove = move; pathMove.parent; pathMove = pathMove.parent) {
        path.unshift({ x: pathMove.x, y: pathMove.y, facing: pathMove.facing });
        if (pathMove.corner)
          path.unshift({ ...pathMove.corner, facing: pathMove.parent.facing });
      }
      return { path, target: move.target };
    }

    const key = `${move.x},${move.y},${move.facing}`;
    if (visited.has(key)) continue;
    visited.add(key);

    const forward = room.getTileCenterInFront(move.x, move.y, move.facing);
    const backward = room.getTileCenterInFront(
      move.x,
      move.y,
      getOppositeFacing(move.facing),
    );
    const fork = room.getTileCenterInFront(forward.x, forward.y, move.facing);
    const nextMoves = [
      {
        ...forward,
        facing: move.facing,
        corner: null,
        clearance: [forward],
        cost: 1,
        target: isTarget(fork.x, fork.y, move.facing) ? fork : null,
      },
      {
        ...backward,
        facing: move.facing,
        corner: null,
        clearance: [backward],
        cost: 2,
        target: null,
      },
      ...[
        getClockwiseFacing(move.facing),
        getCounterclockwiseFacing(move.facing),
      ].flatMap((sideFacing) => {
        const turnFacing = getOppositeFacing(sideFacing);
        const side = room.getTileCenterInFront(move.x, move.y, sideFacing);
        const forwardEnd = room.getTileCenterInFront(
          forward.x,
          forward.y,
          sideFacing,
        );
        const forkSwing = room.getTileCenterInFront(fork.x, fork.y, sideFacing);
        const backwardEnd = room.getTileCenterInFront(
          backward.x,
          backward.y,
          sideFacing,
        );
        const backwardFork = room.getTileCenterInFront(
          backward.x,
          backward.y,
          turnFacing,
        );
        const backwardForkSwing = room.getTileCenterInFront(
          move.x,
          move.y,
          turnFacing,
        );
        return [
          {
            ...forwardEnd,
            facing: sideFacing,
            corner: forward,
            clearance: [forward, side, forwardEnd, fork, forkSwing],
            cost: 1,
            target: null,
          },
          {
            ...backwardEnd,
            facing: turnFacing,
            corner: backward,
            clearance: [
              backward,
              side,
              backwardEnd,
              backwardFork,
              backwardForkSwing,
            ],
            cost: 2,
            target: null,
          },
        ];
      }),
    ];
    for (const nextMove of nextMoves) {
      const isClear = nextMove.clearance.every(
        (tileCenter) =>
          room.getTileIndex(tileCenter.x, tileCenter.y) != null &&
          room.isWalkable(tileCenter.x, tileCenter.y),
      );
      if (!isClear) continue;
      open.push({ ...nextMove, cost: move.cost + nextMove.cost, parent: move });
    }
  }
  return null;
}

function isCrateMimicAt(room: Room, x: number, y: number) {
  const { player } = room;
  const mimicTarget = player.getMimicTarget();
  if (player.won || mimicTarget == null) return false;

  const playerTileCenter = room.getTileCenter(player.x, player.y);
  return (
    hasTileTag(mimicTarget, TileTagName.Crate) &&
    playerTileCenter.x === x &&
    playerTileCenter.y === y
  );
}

function getClockwiseFacing(facing: Facing): Facing {
  return (facing + 1) % 4;
}

function getCounterclockwiseFacing(facing: Facing): Facing {
  return (facing + 3) % 4;
}
