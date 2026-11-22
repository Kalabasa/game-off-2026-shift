import { Sprite } from "pixi.js";
import { Sound } from "@pixi/sound";
import forkliftSheetData from "../assets/generated/forklift.json";
import forkliftSheetUrl from "../assets/generated/forklift.png?url";
import crateLiftUrl from "../assets/crate_lift.wav?url";
import crateDropUrl from "../assets/crate_drop.wav?url";
import {
  findLoopedFrameAt,
  getDirection,
  getTagFrames,
  isAngleWestward,
  loadSpritesheet,
} from "./animation";
import { Facing, FPS, TileTagName } from "./constants";
import { deltaAngle, Enemy } from "./enemy";
import { AlertState, Guard } from "./guard";
import {
  getClockwiseFacing,
  getCounterclockwiseFacing,
  hasTileTag,
  type Room,
} from "./room";

const FORKLIFT_SPEED = 0.2;

const FORKLIFT_SHEET = await loadSpritesheet(
  forkliftSheetUrl,
  forkliftSheetData,
);
const CRATE_LIFT_SOUND = Sound.from({ url: crateLiftUrl, preload: true });
const CRATE_DROP_SOUND = Sound.from({ url: crateDropUrl, preload: true });

export class Forklift extends Enemy {
  protected readonly dampenFactor = 0.8;
  protected readonly moveFactor = 0.1;
  protected readonly mass = 20;
  readonly radius = 8;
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
    private readonly dropoff: { x: number; y: number },
  ) {
    super(x, y);
    this.faceAngle = (this.facing * Math.PI) / 2;
    this.view.addChild(this.carryingView);
  }

  update(room: Room) {
    super.update(room);
    this.time++;

    if (this.operator) {
      const operatorTilePos = room.getTilePos(
        this.operator.x,
        this.operator.y,
      );
      const tilePos = room.getTilePos(this.x, this.y);
      const isOperatorNear =
        Math.abs(operatorTilePos.x - tilePos.x) <= room.tileSize &&
        Math.abs(operatorTilePos.y - tilePos.y) <= room.tileSize;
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
      const operatorTilePos = [
        getClockwiseFacing(this.facing),
        getCounterclockwiseFacing(this.facing),
      ]
        .map((sideFacing) =>
          room.getTilePosInFront(this.x, this.y, sideFacing),
        )
        .find((pos) => room.isWalkable(pos.x, pos.y));
      if (operatorTilePos) {
        this.operator = new Guard(
          operatorTilePos.x,
          operatorTilePos.y,
          [],
          [operatorTilePos],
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
      const posInFront = room.getTilePosInFront(
        this.x,
        this.y,
        this.facing,
      );
      const isCrateMimicInFront = isCrateMimicAt(
        room,
        posInFront.x,
        posInFront.y,
      );
      const isCrateInFront = room.hasTag(
        posInFront.x,
        posInFront.y,
        TileTagName.Crate,
      );
      if (isCrateMimicInFront || isCrateInFront) {
        CRATE_LIFT_SOUND.play();
        if (isCrateMimicInFront) {
          room.player.won = true;
        } else if (room.countTilesWithTag(TileTagName.Crate) > 2) {
          room.removeTile(posInFront.x, posInFront.y);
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
        CRATE_DROP_SOUND.play();
      }
      return;
    }

    const found = room.pathfinder.findVehiclePath(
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
    const elapsedMs = (this.time * 1000) / FPS;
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

function isCrateMimicAt(room: Room, x: number, y: number) {
  const { player } = room;
  const mimicTarget = player.getMimicTarget();
  if (player.won || mimicTarget == null) return false;

  const playerTilePos = room.getTilePos(player.x, player.y);
  return (
    hasTileTag(mimicTarget, TileTagName.Crate) &&
    playerTilePos.x === x &&
    playerTilePos.y === y
  );
}
