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
import { FLOOR, PLAYER, PLAYER_DARK } from "./colors";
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
const MORPH_DURATION_MS = 400;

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

const PLAYER_COLORS = [PLAYER, PLAYER_DARK, FLOOR];
const recoloredTexturesByKey = new Map<string, Texture>();

export class Player extends Walker {
  protected readonly dampenFactor = 0.4;
  protected readonly moveFactor = 0.7;
  readonly view = new Container();
  private readonly body = new Sprite({
    texture: PLAYER_SHEET.textures["idle-south-0"],
    anchor: { x: 0.5, y: 0.67 },
  });
  private readonly mimicSprite = new Sprite({ anchor: 0.5 });
  private readonly morphSprite = new Sprite(
    new Texture({
      source: new CanvasSource({
        resource: new OffscreenCanvas(1, 1),
        scaleMode: "nearest",
      }),
    }),
  );
  alive = true;
  private deadFrames = 0;

  constructor(
    x: number,
    y: number,
    mimicMemory: number[],
    private readonly hud: Hud,
  ) {
    super(x, y, PLAYER_SIZE, PLAYER_SIZE);
    this.view.addChild(this.body, this.mimicSprite, this.morphSprite);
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
  private morphStartMs: number | undefined;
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
    const speed = this.mimicTarget == null ? PLAYER_SPEED : PLAYER_SPEED / 2;
    this.move(d.x * speed, d.y * speed);

    if (!d.x && !d.y) return;
    this.faceAngle = Math.atan2(d.y, d.x);
    this.isWalking = true;
    this.walkDistance += speed;
  }

  render(room: Room) {
    if (this.morphStartMs != null && this.getMorphProgress() >= 1) {
      this.morphStartMs = undefined;
    }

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
    } else if (this.hud.isTransformMenuOpen() || this.morphStartMs != null) {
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
    this.mimicSprite.visible =
      this.mimicTarget != null && this.morphStartMs == null;
    this.morphSprite.visible = this.morphStartMs != null;

    if (this.mimicTarget != null) {
      const isLauncherFiring =
        hasTileTag(this.mimicTarget, TileTagName.Launcher) &&
        this.cooldown > LAUNCHER_FIRE_INTERVAL - LAUNCHER_FIRING_DURATION;
      const tileId = isLauncherFiring
        ? findLauncherFiringTileId(this.mimicTarget)
        : this.mimicTarget;
      const isSuit = hasTileTag(this.mimicTarget, TileTagName.Suit);
      const texture = isSuit
        ? PLAYER_SHEET.textures[`suit-walk-${direction}-${walkFrame}`]
        : getTileTexture(tileId);
      const tier = calcMimicTier(room, this);
      this.mimicSprite.texture =
        tier === 3 ? texture : getRecoloredTexture(texture, tier);
      const isMimicFlipped = isSuit
        ? isWestward
        : this.getMimicFacing() === Facing.West;
      this.mimicSprite.scale.x = isMimicFlipped ? -1 : 1;

      const breathMs = 4000 / 2 ** (3 - tier);
      const isBreathingIn = performance.now() % breathMs >= breathMs / 2;
      const breathHeight = isBreathingIn ? 1 : 0;
      const { height } = this.mimicSprite.texture.frame;
      this.mimicSprite.scale.y = (height + breathHeight) / height;
      const hopHeight = this.isWalking && walkFrame === 1 ? 1 : 0;
      this.mimicSprite.position.y = -breathHeight / 2 - hopHeight;
    }

    if (this.morphStartMs == null) return;
    const { imageData, left, top } = createMorphImage(
      this.body,
      this.mimicSprite,
      this.getMorphProgress(),
    );
    const source = this.morphSprite.texture.source as CanvasSource;
    source.resize(imageData.width, imageData.height);
    (source.resource as OffscreenCanvas)
      .getContext("2d")!
      .putImageData(imageData, 0, 0);
    source.update();
    this.morphSprite.position.set(left, top);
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
    this.morphStartMs = performance.now();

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
    this.morphStartMs = undefined;
  }

  private getMorphProgress() {
    const stepMs = TRANSFORMING_FRAMES[0].duration * 2;
    const elapsedSteps = Math.floor(
      (performance.now() - this.transformMenuOpenMs) / stepMs,
    );
    const stepStartMs = this.transformMenuOpenMs + elapsedSteps * stepMs;
    return Math.max(0, stepStartMs - this.morphStartMs!) / MORPH_DURATION_MS;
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

function getRecoloredTexture(
  originalTexture: Texture,
  restoredColorCount: number,
) {
  const key = `${originalTexture.uid}-${restoredColorCount}`;
  const recoloredTexture = recoloredTexturesByKey.get(key);
  if (recoloredTexture) return recoloredTexture;

  const imageData = getImageData(originalTexture);
  const colors = findColorsByBrightness(imageData);
  const { data } = imageData;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const colorIndex = colors.indexOf(
      new Color(data.subarray(i, i + 3)).toNumber(),
    );
    if (colorIndex < restoredColorCount) continue;
    const playerColor =
      PLAYER_COLORS[Math.min(colorIndex, PLAYER_COLORS.length - 1)];
    data.set(new Color(playerColor).toUint8RgbArray(), i);
  }

  const canvas = new OffscreenCanvas(imageData.width, imageData.height);
  canvas.getContext("2d")!.putImageData(imageData, 0, 0);
  const texture = new Texture({
    source: new CanvasSource({ resource: canvas, scaleMode: "nearest" }),
  });
  recoloredTexturesByKey.set(key, texture);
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

function createMorphImage(
  fromSprite: Sprite,
  toSprite: Sprite,
  progress: number,
) {
  const fromRect = getSpriteRect(fromSprite);
  const toRect = getSpriteRect(toSprite);
  const left = Math.min(fromRect.left, toRect.left);
  const top = Math.min(fromRect.top, toRect.top);
  const bounds = {
    left,
    top,
    width:
      Math.max(fromRect.left + fromRect.width, toRect.left + toRect.width) -
      left,
    height:
      Math.max(fromRect.top + fromRect.height, toRect.top + toRect.height) -
      top,
  };

  const blurRadius = Math.sin(Math.PI * progress);
  const fromPixels = blurImage(drawSpriteImage(fromSprite, bounds), blurRadius);
  const toPixels = blurImage(drawSpriteImage(toSprite, bounds), blurRadius);

  const imageData = new ImageData(bounds.width, bounds.height);
  for (let i = 0; i < imageData.data.length; i += 4) {
    const fromWeight = (1 - progress) * fromPixels[i + 3];
    const toWeight = progress * toPixels[i + 3];
    if (fromWeight + toWeight < 0.5) continue;

    const pixels = fromWeight > toWeight ? fromPixels : toPixels;
    const alpha = pixels[i + 3];
    const color = findNearestPlayerColor(
      pixels[i] / alpha,
      pixels[i + 1] / alpha,
      pixels[i + 2] / alpha,
    );
    imageData.data.set([...new Color(color).toUint8RgbArray(), 255], i);
  }
  return { imageData, left, top };
}

function getSpriteRect(sprite: Sprite) {
  const { width, height } = sprite.texture.frame;
  const isFlipped = sprite.scale.x < 0;
  return {
    left: Math.round(
      isFlipped ? -(1 - sprite.anchor.x) * width : -sprite.anchor.x * width,
    ),
    top: Math.round(-sprite.anchor.y * height),
    width,
    height,
  };
}

function drawSpriteImage(
  sprite: Sprite,
  bounds: { left: number; top: number; width: number; height: number },
) {
  const { source, frame } = sprite.texture;
  const rect = getSpriteRect(sprite);
  const isFlipped = sprite.scale.x < 0;
  const canvas = new OffscreenCanvas(bounds.width, bounds.height);
  const context = canvas.getContext("2d")!;
  context.translate(
    rect.left - bounds.left + (isFlipped ? frame.width : 0),
    rect.top - bounds.top,
  );
  context.scale(isFlipped ? -1 : 1, 1);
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
  return context.getImageData(0, 0, bounds.width, bounds.height);
}

function blurImage(imageData: ImageData, blurRadius: number) {
  const { width, height, data } = imageData;
  const pixels = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255;
    pixels[i] = data[i] * alpha;
    pixels[i + 1] = data[i + 1] * alpha;
    pixels[i + 2] = data[i + 2] * alpha;
    pixels[i + 3] = alpha;
  }

  const horizontalPixels = blurAlongAxis(
    pixels,
    width,
    height,
    blurRadius,
    true,
  );
  return blurAlongAxis(
    horizontalPixels,
    width,
    height,
    blurRadius * 3,
    false,
  );
}

function blurAlongAxis(
  pixels: Float32Array,
  width: number,
  height: number,
  blurRadius: number,
  isHorizontal: boolean,
) {
  const kernelRadius = Math.ceil(blurRadius);
  if (!kernelRadius) return pixels;
  const sigma = blurRadius / 2;
  const weights = Array.from({ length: kernelRadius * 2 + 1 }, (_, i) =>
    Math.exp(-((i - kernelRadius) ** 2) / (2 * sigma ** 2)),
  );
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);

  const blurredPixels = new Float32Array(pixels.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      weights.forEach((weight, k) => {
        const offset = k - kernelRadius;
        const sampleX = isHorizontal ? x + offset : x;
        const sampleY = isHorizontal ? y : y + offset;
        if (sampleX < 0 || sampleY < 0 || sampleX >= width || sampleY >= height) {
          return;
        }
        const i = (y * width + x) * 4;
        const sampleI = (sampleY * width + sampleX) * 4;
        for (let channel = 0; channel < 4; channel++) {
          blurredPixels[i + channel] +=
            (pixels[sampleI + channel] * weight) / weightSum;
        }
      });
    }
  }
  return blurredPixels;
}

function findNearestPlayerColor(r: number, g: number, b: number) {
  let nearestColor = PLAYER_COLORS[0];
  let nearestDistance = Infinity;
  for (const color of PLAYER_COLORS) {
    const [playerR, playerG, playerB] = new Color(color).toUint8RgbArray();
    const distance = (playerR - r) ** 2 + (playerG - g) ** 2 + (playerB - b) ** 2;
    if (distance < nearestDistance) {
      nearestColor = color;
      nearestDistance = distance;
    }
  }
  return nearestColor;
}
