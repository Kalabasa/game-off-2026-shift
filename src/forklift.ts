import { Sprite } from "pixi.js";
import {
  CRATE_DROP_SOUND,
  CRATE_LIFT_SOUND,
  FORKLIFT_ENGINE_SOUND,
  playSound,
} from "./sound";
import forkliftSheetData from "../assets/generated/forklift.json";
import forkliftSheetUrl from "../assets/generated/forklift.png?url";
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

export class Forklift extends Enemy {
  protected readonly dampenFactor = 0.8;
  protected readonly moveFactor = 0.1;
  protected readonly mass = 20;
  readonly radius = 8;
  readonly view = new Sprite({ anchor: 0.5 });
  private readonly carryingView = new Sprite({ anchor: 0.5 });
  private time = 0;
  private facing = Facing.South;
  private path: {
    x: number;
    y: number;
    facing: Facing;
    isBackingUp: boolean;
  }[] = [];
  private target: { x: number; y: number } | null = null;
  private isCarrying = false;
  private operator: Guard | null = null;
  private pause = 0;
  private lastIsBackingUp = false;

  constructor(
    x: number,
    y: number,
    private readonly dropoff: { x: number; y: number },
  ) {
    super(x, y);
    this.faceAngle = (this.facing * Math.PI) / 2;
    this.view.addChild(this.carryingView);

    const engineSound = playSound(FORKLIFT_ENGINE_SOUND);
    this.view.on("destroyed", async () => (await engineSound)?.stop());
  }

  update(room: Room) {
    super.update(room);
    this.time++;

    if (this.operator) {
      const operatorTilePos = room.getTilePos(this.operator.x, this.operator.y);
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
        .map((sideFacing) => room.getTilePosInFront(this.x, this.y, sideFacing))
        .find((pos) => room.isWalkable(pos.x, pos.y));
      if (operatorTilePos) {
        this.operator = new Guard(
          operatorTilePos.x,
          operatorTilePos.y,
          [],
          [operatorTilePos],
        );
        room.addGuard(this.operator);
        this.clearVision();
        this.creatureDetectedTime = 0;
        return;
      }
    }

    let targetFaceAngle = (this.facing * Math.PI) / 2;
    if (this.path.length > 0 && this.path[0].isBackingUp) {
      let farthestNode = this.path[0];
      for (const node of this.path) {
        if (!node.isBackingUp) break;
        farthestNode = node;
      }
      targetFaceAngle = Math.atan2(
        farthestNode.y - this.y,
        farthestNode.x - this.x,
      );
    } else if (this.path.length > 0 && this.target) {
      targetFaceAngle = Math.atan2(
        this.target.y - this.y,
        this.target.x - this.x,
      );
    }
    this.faceAngle += deltaAngle(this.faceAngle, targetFaceAngle) * 0.03;
    this.updateVision(room);

    if (this.pause > 0) {
      this.pause--;
      return;
    }

    if (!this.isCarrying) {
      const posInFront = room.getTilePosInFront(this.x, this.y, this.facing);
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
        playSound(CRATE_LIFT_SOUND);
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
    if (this.path.length && !room.isWalkable(this.path[0].x, this.path[0].y)) {
      this.path = [];
      this.target = null;
    }
    const next = this.path[0];
    if (next) {
      const dx = next.x - this.x;
      const dy = next.y - this.y;
      const dist = Math.hypot(dx, dy);
      this.facing = next.facing;

      if (next.isBackingUp !== this.lastIsBackingUp) {
        this.lastIsBackingUp = next.isBackingUp;
        this.pause = 60;
        return;
      }

      this.move((dx / dist) * FORKLIFT_SPEED, (dy / dist) * FORKLIFT_SPEED);
      return;
    }

    if (this.target) {
      this.target = null;
      if (this.isCarrying) {
        this.isCarrying = false;
        this.pause = 60;
        playSound(CRATE_DROP_SOUND);
      }
      return;
    }

    const found = room.pathfinder.findVehiclePath(
      this.x,
      this.y,
      this.facing,
      this.lastIsBackingUp,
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
    this.glow.render(this.x, this.y);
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
