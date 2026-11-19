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
import { Facing, TileTagName } from "./constants";
import { Enemy } from "./enemy";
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
  private time = 0;
  private facing = Facing.South;
  private path: { x: number; y: number; facing: Facing }[] = [];
  private target: { x: number; y: number } | null = null;
  private isCarrying = false;

  constructor(
    x: number,
    y: number,
    width: number,
    height: number,
    private readonly dropoff: { x: number; y: number },
  ) {
    super(x, y, width, height);
  }

  update(room: Room) {
    super.update(room);
    this.time++;
    this.faceAngle = (this.facing * Math.PI) / 2;
    this.updateVision(room);

    while (this.path.length && Math.hypot(this.path[0].x - this.x, this.path[0].y - this.y) < 1) {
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
      const { x, y } = this.target;
      if (this.isCarrying) {
        this.isCarrying = false;
      } else if (isCrateMimicAt(room, x, y)) {
        room.player.won = true;
        this.isCarrying = true;
      } else if (room.hasTag(x, y, TileTagName.Crate)) {
        if (room.countTilesWithTag(TileTagName.Crate) > 2) {
          room.removeTile(x, y);
        }
        this.isCarrying = true;
      }
      this.target = null;
      return;
    }

    const found = findVehiclePath(room, this.x, this.y, this.facing, (x, y, facing) =>
      this.isCarrying
        ? x === this.dropoff.x && y === this.dropoff.y && facing === Facing.North
        : room.hasTag(x, y, TileTagName.Crate) || isCrateMimicAt(room, x, y),
    );
    if (!found) return;
    this.path = found.path;
    this.target = found.target;
  }

  render() {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    const faceAngle = (this.facing * Math.PI) / 2;
    const { frame } = findLoopedFrameAt(
      getTagFrames(FORKLIFT_SHEET, getDirection(faceAngle)),
      (this.time * 1000) / 60,
    );
    this.view.texture = frame.texture;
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
    { ...room.getTileCenter(x, y), facing, corner: null, cost: 0, parent: null, target: null },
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
        if (pathMove.corner) path.unshift({ ...pathMove.corner, facing: pathMove.parent.facing });
      }
      return { path, target: move.target };
    }

    const key = `${move.x},${move.y},${move.facing}`;
    if (visited.has(key)) continue;
    visited.add(key);

    const forward = room.getTileCenterInFront(move.x, move.y, move.facing);
    const backward = room.getTileCenterInFront(move.x, move.y, getOppositeFacing(move.facing));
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
      { ...backward, facing: move.facing, corner: null, clearance: [backward], cost: 2, target: null },
      ...[getClockwiseFacing(move.facing), getCounterclockwiseFacing(move.facing)].flatMap((sideFacing) => {
        const turnFacing = getOppositeFacing(sideFacing);
        const side = room.getTileCenterInFront(move.x, move.y, sideFacing);
        const forwardEnd = room.getTileCenterInFront(forward.x, forward.y, sideFacing);
        const forkSwing = room.getTileCenterInFront(fork.x, fork.y, sideFacing);
        const backwardEnd = room.getTileCenterInFront(backward.x, backward.y, sideFacing);
        const backwardFork = room.getTileCenterInFront(backward.x, backward.y, turnFacing);
        const backwardForkSwing = room.getTileCenterInFront(move.x, move.y, turnFacing);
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
            clearance: [backward, side, backwardEnd, backwardFork, backwardForkSwing],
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
