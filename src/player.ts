import { Container, Sprite } from "pixi.js";
import {
  findFrameAt,
  findLoopedFrameAt,
  getDirection,
  getTagFrames,
  isAngleWestward,
  loadSpritesheet,
} from "./animation";
import { Facing, TileTagName } from "./constants";
import { Walker } from "./walker";
import { findEmptySlot, type Hud } from "./hud";
import playerSheetData from "../assets/generated/player.json";
import playerSheetUrl from "../assets/generated/player.png?url";
import { Input } from "./input";
import { calcMimicTier, canMove } from "./mimic";
import { MimicGraphics } from "./mimic_graphics";
import {
  LAUNCHER_FIRE_INTERVAL,
  LAUNCHER_FIRING_DURATION,
  Projectile,
} from "./launcher";
import {
  findLauncherFiringTileId,
  findTileIdWithFacing,
  getTileFacing,
  getTileTexture,
  hasTileTag,
  type Room,
} from "./room";

export const PLAYER_SIZE = 10;
export const PLAYER_SPEED = 1.0;
const DETECTION_POINT_DISTANCE = PLAYER_SIZE / 2;
const EAT_DURATION = 60;

const PLAYER_SHEET = await loadSpritesheet(playerSheetUrl, playerSheetData);
const DIE_FRAMES = getTagFrames(PLAYER_SHEET, "die");
const TRANSFORM_FRAMES = getTagFrames(PLAYER_SHEET, "transform");

export class Player extends Walker {
  protected readonly dampenFactor = 0.4;
  protected readonly moveFactor = 0.7;
  protected readonly mass = 1;
  readonly radius = 5;
  readonly view = new Container();
  private readonly body = new Sprite({
    texture: PLAYER_SHEET.textures["idle-south-0"],
    anchor: { x: 0.5, y: 0.67 },
  });
  readonly bodyCopy = new Sprite();
  readonly mimicGraphics: MimicGraphics;
  alive = true;
  won = false;
  private deadFrames = 0;

  constructor(
    x: number,
    y: number,
    mimicMemory: number[],
    private readonly hud: Hud,
  ) {
    super(x, y);
    this.mimicGraphics = new MimicGraphics(this.body, TRANSFORM_FRAMES);
    this.view.addChild(this.body, this.mimicGraphics.view);
    mimicMemory.forEach(
      (tileId) => (this.mimicMemory[findEmptySlot(this.mimicMemory)!] = tileId),
    );
  }

  private readonly mimicMemory: (number | undefined)[] = new Array(8).fill(
    undefined,
  );
  private mimicTarget: number | undefined;
  private cooldown = 0;
  private faceAngle = Math.PI / 2;
  private isWalking = false;
  private walkDistance = 0;
  private previousState = {
    x: 0,
    y: 0,
    mimicFacing: undefined as Facing | undefined,
    cooldown: 0,
  };
  private eating:
    | {
        startX: number;
        startY: number;
        tileCenter: { x: number; y: number };
        frames: number;
      }
    | undefined;

  update(room: Room) {
    if (this.won) return;
    this.mimicGraphics.update();
    this.previousState = {
      x: this.x,
      y: this.y,
      mimicFacing: this.mimicTarget == null ? undefined : this.getMimicFacing(),
      cooldown: this.cooldown,
    };
    super.update(room);
    this.isWalking = false;

    if (!this.alive) {
      this.deadFrames++;
      this.eating = undefined;
      this.stopMimic();
      return;
    }
    this.deadFrames = 0;

    if (this.cooldown > 0) this.cooldown--;

    const facingPressed = Input.getFacingJustPressed();
    const d = Input.getDirection();
    const isTurned =
      (d.x !== 0 || d.y !== 0) &&
      getNearestFacing(Math.atan2(d.y, d.x)) !==
        getNearestFacing(this.faceAngle);

    if (this.eating && (!Input.Eat.isPressed || isTurned)) this.stopEating();
    if (!this.eating && (d.x || d.y)) this.faceAngle = Math.atan2(d.y, d.x);
    if (
      (Input.Eat.isJustPressed || (isTurned && Input.Eat.isPressed)) &&
      !this.isMimicking()
    ) {
      this.startEating(room);
    }
    if (this.eating) {
      this.updateEating(room);
      return;
    }

    const facing = getNearestFacing(this.faceAngle);
    if (Input.Mimic.isJustPressed) {
      this.toggleMimic(room);
    } else if (this.mimicTarget != null) {
      if (isTurned) {
        this.mimicTarget = findTileIdWithFacing(this.mimicTarget, facing);
      }
      if (
        facingPressed != null &&
        hasTileTag(this.mimicTarget, TileTagName.Launcher) &&
        this.cooldown === 0
      ) {
        room.addProjectile(new Projectile(this.x, this.y, facing, true));
        this.cooldown = LAUNCHER_FIRE_INTERVAL;
      }
    }

    if (this.mimicTarget != null && !canMove(this.mimicTarget)) return;
    const speed = this.mimicTarget == null ? PLAYER_SPEED : PLAYER_SPEED / 2;
    this.move(d.x * speed, d.y * speed);

    if (!d.x && !d.y) return;
    this.isWalking = true;
    this.walkDistance += speed;
  }

  render(room: Room) {
    this.view.visible = !this.won;
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    const direction = getDirection(this.faceAngle);
    const walkMs = ((this.walkDistance / PLAYER_SPEED) * 1000) / 60;
    const walkFrames = getTagFrames(PLAYER_SHEET, `walk-${direction}`);
    const walkFrame = findLoopedFrameAt(walkFrames, walkMs).frame;
    if (!this.alive) {
      const dieFrame = findFrameAt(DIE_FRAMES, (this.deadFrames * 1000) / 60);
      this.body.texture = dieFrame?.texture ?? PLAYER_SHEET.textures["dead-0"];
    } else {
      this.body.texture = this.isWalking
        ? walkFrame.texture
        : PLAYER_SHEET.textures[`idle-${direction}-0`];
    }
    const isWestward = isAngleWestward(this.faceAngle);
    this.body.scale.x = isWestward ? -1 : 1;
    this.body.visible =
      this.mimicTarget == null && !this.mimicGraphics.isTransforming();

    this.bodyCopy.visible = this.hud.isMenuOpen();
    this.bodyCopy.texture = this.body.texture;
    const { width, height } = this.body.texture.frame;
    this.bodyCopy.anchor.set(
      Math.round(this.body.anchor.x * width) / width,
      Math.round(this.body.anchor.y * height) / height,
    );
    this.bodyCopy.scale.x = this.body.scale.x;
    this.bodyCopy.position.copyFrom(this.view.position);

    if (this.mimicTarget == null) {
      this.mimicGraphics.render();
      return;
    }

    const isLauncherFiring =
      hasTileTag(this.mimicTarget, TileTagName.Launcher) &&
      this.cooldown > LAUNCHER_FIRE_INTERVAL - LAUNCHER_FIRING_DURATION;
    const tileId = isLauncherFiring
      ? findLauncherFiringTileId(this.mimicTarget)
      : this.mimicTarget;
    const isSuit = hasTileTag(this.mimicTarget, TileTagName.Suit);
    const isMimicFlipped = isSuit
      ? isWestward
      : this.getMimicFacing() === Facing.West;
    const hopFrame = findLoopedFrameAt(walkFrames, walkMs * 3).frame;
    this.mimicGraphics.render({
      texture: isSuit
        ? findLoopedFrameAt(
            getTagFrames(PLAYER_SHEET, `suit-walk-${direction}`),
            walkMs,
          ).frame.texture
        : getTileTexture(tileId),
      isFlipped: isMimicFlipped,
      tier: calcMimicTier(room, this),
      hopHeight: this.isWalking && walkFrames.indexOf(hopFrame) === 1 ? 1 : 0,
    });
  }

  isMimicking() {
    return this.mimicTarget != null;
  }

  getMimicTarget() {
    return this.mimicTarget;
  }

  setMimicTarget(mimicTarget: number | undefined) {
    this.mimicTarget = mimicTarget;
  }

  getMimicFacing() {
    const isFlippedEast =
      getNearestFacing(this.faceAngle) === Facing.West &&
      hasTileTag(this.mimicTarget!, TileTagName.Facing + Facing[Facing.East]);
    return isFlippedEast ? Facing.West : getTileFacing(this.mimicTarget!);
  }

  isMoving() {
    const { x, y, mimicFacing, cooldown } = this.previousState;
    const hasFired = this.cooldown > cooldown;
    return (
      Math.hypot(this.x - x, this.y - y) >= 0.25 ||
      this.getMimicFacing() !== mimicFacing ||
      hasFired
    );
  }

  getDetectionTileRadius(room: Room) {
    const tier = this.mimicTarget == null ? 0 : calcMimicTier(room, this);
    return [24, 6.25, 3.25, 0.75][tier];
  }

  getDetectionPoint() {
    return {
      x: this.x + Math.cos(this.faceAngle) * DETECTION_POINT_DISTANCE,
      y: this.y + Math.sin(this.faceAngle) * DETECTION_POINT_DISTANCE,
    };
  }

  protected override canWalk(room: Room, x: number, y: number): boolean {
    if (
      this.mimicTarget == null ||
      !hasTileTag(this.mimicTarget, TileTagName.Foldable)
    ) {
      return super.canWalk(room, x, y);
    }

    if (room.hasTag(x, y, TileTagName.Tunnel)) return true;
    if (room.hasTag(x, y, TileTagName.TunnelExit)) {
      const tileCenter = room.getTileCenter(this.x, this.y);
      if (tileCenter.x === x && tileCenter.y === y) return true;
      return room
        .getTileCentersInRect(
          this.x - this.radius,
          this.y - this.radius,
          this.radius * 2,
          this.radius * 2,
        )
        .some((c) => room.hasTag(c.x, c.y, TileTagName.Tunnel));
    }
    return super.canWalk(room, x, y);
  }

  private toggleMimic(room: Room) {
    if (room.isTunnel(this.x, this.y)) return;

    if (this.isMimicking()) {
      this.stopMimic();
      this.mimicGraphics.startReverseMorph();
    } else if (this.mimicMemory.filter((t) => t != null).length === 1) {
      this.startMimic(room, this.mimicMemory.findIndex((t) => t != null));
    } else if (this.mimicMemory.some((t) => t != null)) {
      this.hud.openTransformMenu(
        room,
        this.x,
        this.y,
        getNearestFacing(this.faceAngle),
        this.mimicMemory,
        (slot) => this.startMimic(room, slot),
      );
    }
  }

  private startMimic(room: Room, slot: number) {
    this.mimicTarget = findTileIdWithFacing(
      this.mimicMemory[slot]!,
      getNearestFacing(this.faceAngle),
    );
    this.mimicGraphics.startMorph();

    const center = room.getTileCenter(this.x, this.y);
    this.x = center.x;
    this.y = center.y;
  }

  private startEating(room: Room) {
    let tileCenter = room.getTileCenter(this.x, this.y);
    if (!room.isMimicTarget(tileCenter.x, tileCenter.y)) {
      tileCenter = room.getTileCenterInFront(
        this.x,
        this.y,
        getNearestFacing(this.faceAngle),
      );
    }
    if (!room.isMimicTarget(tileCenter.x, tileCenter.y)) return;
    this.eating = { startX: this.x, startY: this.y, tileCenter, frames: 0 };
  }

  private updateEating(room: Room) {
    const { startX, startY, tileCenter } = this.eating!;
    const progress = ++this.eating!.frames / EAT_DURATION;
    this.x = startX + (tileCenter.x - startX) * progress;
    this.y = startY + (tileCenter.y - startY) * progress;

    if (progress < 1) return;
    this.eating = undefined;
    this.eatMimicTarget(room, tileCenter);
  }

  private stopEating() {
    this.x = this.eating!.startX;
    this.y = this.eating!.startY;
    this.eating = undefined;
  }

  private eatMimicTarget(room: Room, tileCenter: { x: number; y: number }) {
    const mimicTarget = findTileIdWithFacing(
      room.getTileIdAt(tileCenter.x, tileCenter.y),
      room.getFacingAt(tileCenter.x, tileCenter.y),
    );
    const isInMemory = this.mimicMemory.some(
      (t) =>
        t != null &&
        findTileIdWithFacing(t, Facing.East) ===
          findTileIdWithFacing(mimicTarget, Facing.East),
    );
    room.removeTile(tileCenter.x, tileCenter.y);
    if (isInMemory) return;

    const emptySlot = this.hud.selectEmptySlot(this.mimicMemory);
    if (emptySlot == null) {
      this.hud.openReplaceMenu(
        room,
        this.x,
        this.y,
        getNearestFacing(this.faceAngle),
        this.mimicMemory,
        (slot) => (this.mimicMemory[slot] = mimicTarget),
      );
      return;
    }
    this.mimicMemory[emptySlot] = mimicTarget;
  }

  private stopMimic() {
    this.mimicTarget = undefined;
    this.mimicGraphics.stopMorph();
  }
}

function getNearestFacing(angle: number): Facing {
  const x = Math.cos(angle);
  const y = Math.sin(angle);
  if (Math.abs(x) >= Math.abs(y)) return x > 0 ? Facing.East : Facing.West;
  return y > 0 ? Facing.South : Facing.North;
}
