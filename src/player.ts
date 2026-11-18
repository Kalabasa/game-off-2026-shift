import {
  Assets,
  Container,
  Sprite,
  Spritesheet,
  type SpritesheetData,
  Texture,
} from "pixi.js";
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
const EAT_DURATION = 60;
const WALK_FRAME_DISTANCE = 8;

const DIRECTIONS = ["south", "southeast", "east", "northeast", "north"];

const PLAYER_SHEET = new Spritesheet(
  await Assets.load<Texture>({
    src: playerSheetUrl,
    data: { scaleMode: "nearest" },
  }),
  playerSheetData as SpritesheetData,
);
await PLAYER_SHEET.parse();

const frameData = playerSheetData.frames as Record<string, { duration: number }>;
const DIE_FRAMES = getTagFrames("die");
const TRANSFORM_FRAMES = getTagFrames("transform");
const TRANSFORMING_FRAMES = getTagFrames("transforming");

export class Player extends Walker {
  protected readonly dampenFactor = 0.4;
  protected readonly moveFactor = 0.7;
  readonly view = new Container();
  private readonly body = new Sprite({
    texture: PLAYER_SHEET.textures["idle-south-0"],
    anchor: { x: 0.5, y: 0.67 },
  });
  readonly mimicGraphics: MimicGraphics;
  alive = true;
  private deadFrames = 0;

  constructor(
    x: number,
    y: number,
    mimicMemory: number[],
    private readonly hud: Hud,
  ) {
    super(x, y, PLAYER_SIZE, PLAYER_SIZE);
    this.mimicGraphics = new MimicGraphics(
      hud,
      this.body,
      TRANSFORM_FRAMES,
      TRANSFORMING_FRAMES,
    );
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
  private lastMovedFacing = Facing.East;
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
    const isTurned =
      facingPressed != null && facingPressed !== this.lastMovedFacing;
    if (facingPressed != null) this.lastMovedFacing = facingPressed;

    if (this.eating && (!Input.Eat.isPressed || isTurned)) this.stopEating();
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

    if (Input.Mimic.isJustPressed) {
      this.toggleMimic(room);
    } else if (facingPressed != null && this.mimicTarget != null) {
      this.mimicTarget = findTileIdWithFacing(
        this.mimicTarget,
        this.lastMovedFacing,
      );
      if (
        hasTileTag(this.mimicTarget, TileTagName.Launcher) &&
        this.cooldown === 0
      ) {
        room.addProjectile(
          new Projectile(this.x, this.y, this.lastMovedFacing, true),
        );
        this.cooldown = LAUNCHER_FIRE_INTERVAL;
      }
    }

    if (this.mimicTarget != null && !canMove(this.mimicTarget)) return;
    const d = Input.getDirection();
    const speed = this.mimicTarget == null ? PLAYER_SPEED : PLAYER_SPEED / 2;
    this.move(d.x * speed, d.y * speed);

    if (!d.x && !d.y) return;
    this.faceAngle = Math.atan2(d.y, d.x);
    this.isWalking = true;
    this.walkDistance += speed;
  }

  render(room: Room) {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    const eastwardAngle = Math.atan2(
      Math.sin(this.faceAngle),
      Math.abs(Math.cos(this.faceAngle)),
    );
    const direction =
      DIRECTIONS[Math.round((Math.PI / 2 - eastwardAngle) / (Math.PI / 4))];
    const walkFrame = Math.floor(this.walkDistance / WALK_FRAME_DISTANCE) % 2;
    if (!this.alive) {
      const dieFrame = findFrameAt(DIE_FRAMES, (this.deadFrames * 1000) / 60);
      this.body.texture = dieFrame?.texture ?? PLAYER_SHEET.textures["dead-0"];
    } else {
      this.body.texture = this.isWalking
        ? PLAYER_SHEET.textures[`walk-${direction}-${walkFrame}`]
        : PLAYER_SHEET.textures[`idle-${direction}-0`];
    }
    const isWestward = Math.cos(this.faceAngle) < -Math.sin(Math.PI / 8);
    this.body.scale.x = isWestward ? -1 : 1;
    this.body.visible =
      this.mimicTarget == null && !this.mimicGraphics.isTransforming();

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
    this.mimicGraphics.render({
      texture: isSuit
        ? PLAYER_SHEET.textures[`suit-walk-${direction}-${walkFrame}`]
        : getTileTexture(tileId),
      isFlipped: isMimicFlipped,
      tier: calcMimicTier(room, this),
      hopHeight: this.isWalking && walkFrame === 1 ? 1 : 0,
    });
  }

  isMimicking() {
    return this.mimicTarget != null;
  }

  getMimicTarget() {
    return this.mimicTarget;
  }

  getMimicFacing() {
    const isFlippedEast =
      this.lastMovedFacing === Facing.West &&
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
          this.x - this.width / 2,
          this.y - this.height / 2,
          this.width,
          this.height,
        )
        .some((c) => room.hasTag(c.x, c.y, TileTagName.Tunnel));
    }
    return super.canWalk(room, x, y);
  }

  private toggleMimic(room: Room) {
    if (this.isMimicking()) {
      this.stopMimic();
      this.mimicGraphics.startReverseMorph();
    } else if (this.mimicMemory.some((t) => t != null)) {
      this.mimicGraphics.startTransform();
      this.hud.openTransformMenu(this.x, this.y, this.mimicMemory, (slot) =>
        this.startMimic(room, slot),
      );
    }
  }

  private startMimic(room: Room, slot: number) {
    this.mimicTarget = findTileIdWithFacing(
      this.mimicMemory[slot]!,
      this.lastMovedFacing,
    );
    this.mimicGraphics.startMorph();

    const center = room.getTileCenter(this.x, this.y);
    this.x = center.x;
    this.y = center.y;
  }

  private startEating(room: Room) {
    const tileCenter = room.getTileCenterInFront(
      this.x,
      this.y,
      this.lastMovedFacing,
    );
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
        this.x,
        this.y,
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

function getTagFrames(tagName: string) {
  const tag = playerSheetData.meta.frameTags.find(
    (tag) => tag.name === tagName,
  )!;
  return Array.from({ length: tag.to - tag.from + 1 }, (_, i) => {
    const name = `${tagName}-${i}`;
    return {
      texture: PLAYER_SHEET.textures[name],
      time: frameData[name].duration,
    };
  });
}

function findFrameAt<Frame extends { time: number }>(
  frames: Frame[],
  elapsedMs: number,
) {
  let frameEndMs = 0;
  return frames.find(({ time }) => {
    frameEndMs += time;
    return elapsedMs < frameEndMs;
  });
}
