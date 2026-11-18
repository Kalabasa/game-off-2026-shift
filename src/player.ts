import {
  Assets,
  CanvasSource,
  Color,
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
const TRANSFORM_DURATION_MS = sumFrameDurations(TRANSFORM_FRAMES);
const TRANSFORMING_DURATION_MS = sumFrameDurations(TRANSFORMING_FRAMES);

const PLAYER_COLORS = findColorsByBrightness(
  getImageData(new Texture({ source: PLAYER_SHEET.textureSource })),
);
const recoloredTexturesByTileId = new Map<number, Texture>();

export class Player extends Walker {
  protected readonly dampenFactor = 0.4;
  protected readonly moveFactor = 0.7;
  readonly view = new Container();
  private readonly body = new Sprite({
    texture: PLAYER_SHEET.textures["idle-south-0"],
    anchor: { x: 0.5, y: 0.67 },
  });
  private readonly mimicSprite = new Sprite({ anchor: 0.5 });
  alive = true;
  private deadFrames = 0;

  constructor(
    x: number,
    y: number,
    mimicMemory: number[],
    private readonly hud: Hud,
  ) {
    super(x, y, PLAYER_SIZE, PLAYER_SIZE);
    this.view.addChild(this.body, this.mimicSprite);
    mimicMemory.forEach(
      (tileId) => (this.mimicMemory[findEmptySlot(this.mimicMemory)!] = tileId),
    );
  }

  private readonly mimicMemory: (number | undefined)[] = new Array(8).fill(
    undefined,
  );
  private mimicTarget: number | undefined;
  private cooldown = 0;
  private transformMenuOpenMs = 0;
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
    this.move(d.x * PLAYER_SPEED, d.y * PLAYER_SPEED);

    if (!d.x && !d.y) return;
    this.faceAngle = Math.atan2(d.y, d.x);
    this.isWalking = true;
    this.walkDistance += PLAYER_SPEED;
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
    } else if (this.hud.isTransformMenuOpen()) {
      const elapsedMs = performance.now() - this.transformMenuOpenMs;
      const transformFrame =
        findFrameAt(TRANSFORM_FRAMES, elapsedMs) ??
        findFrameAt(
          TRANSFORMING_FRAMES,
          (elapsedMs - TRANSFORM_DURATION_MS) % TRANSFORMING_DURATION_MS,
        )!;
      this.body.texture = transformFrame.texture;
    } else {
      this.body.texture = this.isWalking
        ? PLAYER_SHEET.textures[`walk-${direction}-${walkFrame}`]
        : PLAYER_SHEET.textures[`idle-${direction}-0`];
    }
    const isWestward = Math.cos(this.faceAngle) < -Math.sin(Math.PI / 8);
    this.body.scale.x = isWestward ? -1 : 1;
    this.body.visible = this.mimicTarget == null;
    this.mimicSprite.visible = this.mimicTarget != null;

    if (this.mimicTarget != null) {
      const isLauncherFiring =
        hasTileTag(this.mimicTarget, TileTagName.Launcher) &&
        this.cooldown > LAUNCHER_FIRE_INTERVAL - LAUNCHER_FIRING_DURATION;
      this.mimicSprite.texture = getRecoloredTileTexture(
        isLauncherFiring
          ? findLauncherFiringTileId(this.mimicTarget)
          : this.mimicTarget,
      );
      this.mimicSprite.scale.x = this.getMimicFacing() === Facing.West ? -1 : 1;
    }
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
      Math.hypot(this.x - x, this.y - y) >= 0.5 ||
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
    } else if (this.mimicMemory.some((t) => t != null)) {
      this.transformMenuOpenMs = performance.now();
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
      duration: frameData[name].duration,
    };
  });
}

function sumFrameDurations(frames: { duration: number }[]) {
  return frames.reduce((sum, { duration }) => sum + duration, 0);
}

function findFrameAt<Frame extends { duration: number }>(
  frames: Frame[],
  elapsedMs: number,
) {
  let frameEndMs = 0;
  return frames.find(({ duration }) => {
    frameEndMs += duration;
    return elapsedMs < frameEndMs;
  });
}

function getRecoloredTileTexture(tileId: number) {
  const recoloredTexture = recoloredTexturesByTileId.get(tileId);
  if (recoloredTexture) return recoloredTexture;

  const imageData = getImageData(getTileTexture(tileId));
  const colors = findColorsByBrightness(imageData);
  const { data } = imageData;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const color = new Color(data.subarray(i, i + 3)).toNumber();
    const playerColor =
      PLAYER_COLORS[Math.min(colors.indexOf(color), PLAYER_COLORS.length - 1)];
    data.set(new Color(playerColor).toUint8RgbArray(), i);
  }

  const canvas = new OffscreenCanvas(imageData.width, imageData.height);
  canvas.getContext("2d")!.putImageData(imageData, 0, 0);
  const texture = new Texture({
    source: new CanvasSource({ resource: canvas, scaleMode: "nearest" }),
  });
  recoloredTexturesByTileId.set(tileId, texture);
  return texture;
}

function getImageData(texture: Texture) {
  const { source, frame } = texture;
  const canvas = new OffscreenCanvas(frame.width, frame.height);
  const context = canvas.getContext("2d")!;
  context.drawImage(
    source.resource as CanvasImageSource,
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    0,
    0,
    frame.width,
    frame.height,
  );
  return context.getImageData(0, 0, frame.width, frame.height);
}

function findColorsByBrightness(imageData: ImageData) {
  const { data } = imageData;
  const colors = new Set<number>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]) colors.add(new Color(data.subarray(i, i + 3)).toNumber());
  }
  return [...colors].sort((a, b) => getBrightness(b) - getBrightness(a));
}

function getBrightness(color: number) {
  const [r, g, b] = new Color(color).toUint8RgbArray();
  return 0.299 * r + 0.587 * g + 0.114 * b;
}
