import {
  CanvasSource,
  Container,
  type FrameObject,
  Graphics,
  Sprite,
  Texture,
  type TextureSource,
} from "pixi.js";
import { Sound } from "@pixi/sound";
import mimicOverlaySheetData from "../assets/generated/mimic_overlay.json";
import mimicOverlaySheetUrl from "../assets/generated/mimic_overlay.png?url";
import worldIndicatorUrl from "../assets/world_indicator.wav?url";
import {
  findLoopedFrameAt,
  findRepeatedFrameAt,
  getTagFrames,
  getTagRepeat,
  loadSpritesheet,
} from "./animation";
import {
  PLAYER,
  PLAYER_DARK,
  STEALTH_DARK,
  VISION_LIGHT,
  WHITE,
} from "./colors";
import { ICONS_SHEET } from "./guard";
import type { MimicIndicator } from "./mimic";
import type { Room } from "./room";

export const MIMIC_OVERLAY_SHEET = await loadSpritesheet(
  mimicOverlaySheetUrl,
  mimicOverlaySheetData,
);
const imageDataBySource = new Map<TextureSource, ImageData>();
const WORLD_INDICATOR_SOUND = Sound.from({
  url: worldIndicatorUrl,
  preload: true,
});

const VIGNETTE_END = 0.3;
const VIGNETTE_START = -0.4;
const vignetteCanvas = new OffscreenCanvas(256, 256);
const vignetteImageData = new ImageData(256, 256);
for (let row = 0; row < 256; row++) {
  for (let column = 0; column < 256; column++) {
    const dx = (column + 0.5) / 128 - 1;
    const dy = (row + 0.5) / 128 - 1;
    const distanceFromEdge = 1 - (dx ** 4 + dy ** 4) ** (1 / 4);
    const brightness =
      Math.min(
        Math.max(
          (VIGNETTE_END - distanceFromEdge) / (VIGNETTE_END - VIGNETTE_START),
          0.2,
        ),
        1,
      ) ** 2;
    vignetteImageData.data.set(
      [brightness * 255, brightness * 255, brightness * 255, 255],
      (row * 256 + column) * 4,
    );
  }
}
vignetteCanvas.getContext("2d")!.putImageData(vignetteImageData, 0, 0);
const VIGNETTE_TEXTURE = new Texture({
  source: new CanvasSource({ resource: vignetteCanvas }),
});

export class MimicIndicators {
  readonly view = new Container();
  private previousIndicator: MimicIndicator | undefined;
  private playingIndicator:
    { x: number; y: number; icon: string; startMs: number } | undefined;

  update(room: Room) {
    const nowMs = performance.now();
    if (
      this.playingIndicator &&
      !findRepeatedFrameAt(
        getTagFrames(
          MIMIC_OVERLAY_SHEET,
          this.playingIndicator.icon,
          "overlay",
        ),
        getTagRepeat(MIMIC_OVERLAY_SHEET, this.playingIndicator.icon),
        nowMs - this.playingIndicator.startMs,
      )
    ) {
      this.playingIndicator = undefined;
    }

    const { worldIndicator: indicator, playerIndicator } =
      room.player.mimicEvaluation;
    if (
      indicator &&
      !isSameIndicator(indicator, this.previousIndicator, room.tileSize)
    ) {
      const semitones = (playerIndicator - 2) * 4;
      WORLD_INDICATOR_SOUND.play({ speed: 2 ** (semitones / 12) });
    }
    if (
      !this.playingIndicator &&
      !isSameIndicator(indicator, this.previousIndicator, room.tileSize) &&
      indicator &&
      "icon" in indicator &&
      getTagRepeat(MIMIC_OVERLAY_SHEET, indicator.icon) != null
    ) {
      this.playingIndicator = { ...indicator, startMs: nowMs };
    }
    this.previousIndicator = indicator;
  }

  render(room: Room) {
    const { player } = room;
    for (const child of this.view.removeChildren()) child.destroy();
    if (player.won || !player.isMimicking()) return;

    const nowMs = performance.now();
    const { playerIndicator, worldIndicator: indicator } =
      player.mimicEvaluation;
    this.view.addChild(
      new Sprite({
        texture: findLoopedFrameAt(
          getTagFrames(ICONS_SHEET, `t${playerIndicator}`),
          nowMs,
        ).frame.texture,
        anchor: 0.5,
        position: {
          x: Math.round(player.x),
          y: Math.round(player.y + room.tileSize * 0.75),
        },
      }),
    );

    const tileIndicator =
      this.playingIndicator ??
      (indicator && "icon" in indicator ? indicator : undefined);
    if (!tileIndicator) return;

    const { x, y, icon } = tileIndicator;
    const repeat = getTagRepeat(MIMIC_OVERLAY_SHEET, icon);
    const { playingIndicator } = this;
    const [maskedSprite, overlaySprite] = createEffectSprites(
      icon,
      x,
      y,
      (frames) => {
        if (playingIndicator) {
          return (
            findRepeatedFrameAt(
              frames,
              repeat,
              nowMs - playingIndicator.startMs,
            ) ?? frames.at(-1)!
          );
        }
        return repeat == null
          ? findLoopedFrameAt(frames, nowMs).frame
          : frames.at(-1)!;
      },
    );
    if (icon === "cons-effect") {
      this.view.addChild(maskedSprite, overlaySprite);
      return;
    }

    const { tileSize } = room;
    const furnitureSprite = room.findFurnitureSprite(x, y);
    const mask = furnitureSprite
      ? new Sprite({
          texture: furnitureSprite.texture,
          anchor: 0.5,
          position: furnitureSprite.position,
          scale: furnitureSprite.scale,
        })
      : new Graphics()
          .rect(x - tileSize / 2, y - tileSize / 2, tileSize, tileSize)
          .fill(WHITE);
    maskedSprite.setMask({ mask, channel: "alpha" });
    this.view.addChild(maskedSprite, overlaySprite, mask);
  }
}

function isSameIndicator(
  indicator: MimicIndicator | undefined,
  otherIndicator: MimicIndicator | undefined,
  tileSize: number,
) {
  if (!indicator || !otherIndicator) return indicator === otherIndicator;
  if ("room" in indicator || "room" in otherIndicator) {
    return (
      "room" in indicator &&
      "room" in otherIndicator &&
      indicator.room === otherIndicator.room
    );
  }
  return (
    indicator.icon === otherIndicator.icon &&
    Math.abs(indicator.x - otherIndicator.x) < tileSize &&
    Math.abs(indicator.y - otherIndicator.y) < tileSize
  );
}

function createEffectSprites(
  name: string,
  x: number,
  y: number,
  findFrame: (frames: FrameObject[]) => FrameObject,
) {
  return ["masked", "overlay"].map(
    (layerName) =>
      new Sprite({
        texture: findFrame(getTagFrames(MIMIC_OVERLAY_SHEET, name, layerName))
          .texture,
        anchor: 0.5,
        position: { x, y },
      }),
  );
}

export class Vignette {
  readonly view = new Sprite({
    texture: VIGNETTE_TEXTURE,
    blendMode: "subtract",
  });
  private strength = 0;

   update(room: Room) {
    const tierStrength = [0, 0.1, 0.15, 0.3, 0.8][
      room.player.mimicEvaluation.tier
    ];
    this.strength += (tierStrength - this.strength) * 0.2;
  }

  render() {
    this.view.tint = [this.strength, this.strength, this.strength];
  }
}

export class DetectionCircle {
  readonly view = new Graphics({ blendMode: "lighten" });

  render(room: Room) {
    this.view.clear();
    if (room.player.won) return;

    const { center, radius } = room.vision.getDetectionCircle();
    this.view
      .circle(center.x, center.y, radius - 0.5)
      .stroke({ width: 1, color: STEALTH_DARK });
    for (const warningPoints of room.vision.findDetectionWarningPolygons(
      room,
    )) {
      this.view.poly(warningPoints).fill(VISION_LIGHT);
    }
  }
}

export class EatableIndicator {
  readonly view = new Container();
  private readonly outlineView = new Graphics();
  private readonly keyPromptView = new Sprite({
    texture: ICONS_SHEET.textures["eat-0"],
    anchor: 0.5,
  });

  constructor() {
    this.view.addChild(this.outlineView, this.keyPromptView);
  }

  render(room: Room) {
    const { player, tileSize } = room;
    const eatableTile = player.getEatableTile();
    this.view.visible = !player.won && !!eatableTile;
    if (!eatableTile) return;

    const { tilePos, frames } = eatableTile;
    const left = tilePos.x - tileSize / 2;
    const top = tilePos.y - tileSize / 2;
    const sprite = room.findFurnitureSprite(tilePos.x, tilePos.y)!;
    const outlineColor = player.isInMemory(
      room.getTileIdAt(tilePos.x, tilePos.y),
    )
      ? PLAYER_DARK
      : PLAYER;
    this.outlineView.clear();
    for (const { column, row } of findOutlinePixels(sprite, tileSize)) {
      this.outlineView.rect(left + column, top + row, 1, 1).fill(outlineColor);
    }

    this.keyPromptView.visible = player.shouldShowEatPrompt(room);
    this.keyPromptView.position.set(
      tilePos.x,
      top - (Math.floor(frames / 30) % 2),
    );
  }
}

function findOutlinePixels(sprite: Sprite, tileSize: number) {
  const outlinePixels: { column: number; row: number }[] = [];
  for (let row = -1; row <= tileSize; row++) {
    for (let column = -1; column <= tileSize; column++) {
      const isOutlinePixel =
        !isSpritePixel(sprite, column, row) &&
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([columnOffset, rowOffset]) =>
          isSpritePixel(sprite, column + columnOffset, row + rowOffset),
        );
      if (isOutlinePixel) outlinePixels.push({ column, row });
    }
  }
  return outlinePixels;
}

function isSpritePixel(sprite: Sprite, column: number, row: number) {
  const { source, frame } = sprite.texture;
  if (column < 0 || row < 0 || column >= frame.width || row >= frame.height) {
    return false;
  }

  let imageData = imageDataBySource.get(source);
  if (!imageData) {
    const canvas = new OffscreenCanvas(source.pixelWidth, source.pixelHeight);
    const context = canvas.getContext("2d")!;
    context.drawImage(source.resource as CanvasImageSource, 0, 0);
    imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    imageDataBySource.set(source, imageData);
  }

  const imageX =
    frame.x + (sprite.scale.x < 0 ? frame.width - 1 - column : column);
  const imageY = frame.y + (sprite.scale.y < 0 ? frame.height - 1 - row : row);
  return imageData.data[(imageY * imageData.width + imageX) * 4 + 3] > 0;
}
