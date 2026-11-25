import {
  BufferImageSource,
  CanvasSource,
  Color,
  Container,
  Filter,
  type FrameObject,
  GlProgram,
  Graphics,
  Sprite,
  Texture,
  type TextureSource,
} from "pixi.js";
import {
  BREAK_INDICATOR_SOUND,
  ERROR_SOUND,
  T2_INDICATOR_SOUND,
  T3_INDICATOR_SOUND,
  T4_INDICATOR_SOUND,
  playSound,
} from "./sound";
import mimicOverlaySheetData from "../assets/generated/mimic_overlay.json";
import mimicOverlaySheetUrl from "../assets/generated/mimic_overlay.png?url";
import {
  findFrameAt,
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
import type {
  IndicatorType,
  MimicEvaluation,
  MimicIndicator,
} from "./mimic";
import type { Room } from "./room";

export const MIMIC_OVERLAY_SHEET = await loadSpritesheet(
  mimicOverlaySheetUrl,
  mimicOverlaySheetData,
);
const imageDataBySource = new Map<TextureSource, ImageData>();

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
  readonly view = new Container({ sortableChildren: true });
  private lastEvaluation: MimicEvaluation | undefined;
  private playingIndicator:
    | {
        x: number;
        y: number;
        type: IndicatorType;
        tier: number;
        startMs: number;
      }
    | undefined;
  private playerIndicatorStartMs = 0;

  update(room: Room) {
    const nowMs = performance.now();
    if (
      this.playingIndicator &&
      !findRepeatedFrameAt(
        getTagFrames(
          MIMIC_OVERLAY_SHEET,
          getIndicatorIcon(this.playingIndicator),
          "overlay",
        ),
        getTagRepeat(
          MIMIC_OVERLAY_SHEET,
          getIndicatorIcon(this.playingIndicator),
        ),
        nowMs - this.playingIndicator.startMs,
      )
    ) {
      this.playingIndicator = undefined;
    }

    const evaluation = room.player.mimicEvaluation;
    if (evaluation?.playerIndicator !== this.lastEvaluation?.playerIndicator) {
      this.playerIndicatorStartMs = nowMs;
    }

    const indicator = evaluation?.worldIndicator;
    const lastIndicator = this.lastEvaluation?.worldIndicator;
    if (
      indicator &&
      !isSameIndicator(indicator, lastIndicator, room.tileSize)
    ) {
      const isHiddenByNegative =
        !indicator.room &&
        this.playingIndicator &&
        this.playingIndicator.type !== "effect" &&
        indicator.type === "effect";
      if (!isHiddenByNegative) {
        if (!indicator.room) {
          if (indicator.type === "break") {
            playSound(BREAK_INDICATOR_SOUND);
          } else if (indicator.type === "block") {
            playSound(ERROR_SOUND);
          } else {
            const effectSound = [
              undefined,
              undefined,
              T2_INDICATOR_SOUND,
              T3_INDICATOR_SOUND,
              T4_INDICATOR_SOUND,
            ][indicator.tier];
            if (effectSound) playSound(effectSound);
          }
        }
        if (!indicator.room) this.playingIndicator = undefined;
      }
    }
    if (
      !this.playingIndicator &&
      !isSameIndicator(indicator, lastIndicator, room.tileSize) &&
      indicator &&
      !indicator.room &&
      getTagRepeat(MIMIC_OVERLAY_SHEET, getIndicatorIcon(indicator)) != null
    ) {
      this.playingIndicator = { ...indicator, startMs: nowMs };
    }
    this.lastEvaluation = evaluation;
  }

  render(room: Room) {
    const { player } = room;
    for (const child of this.view.removeChildren()) child.destroy();
    if (player.won || !player.isMimicking() || !player.mimicEvaluation) {
      return;
    }

    const nowMs = performance.now();
    const { playerIndicator, worldIndicator: indicator } =
      player.mimicEvaluation;
    const playerIndicatorFrames = getTagFrames(
      ICONS_SHEET,
      `t${playerIndicator}`,
    );
    this.view.addChild(
      new Sprite({
        texture: (
          findFrameAt(
            playerIndicatorFrames,
            nowMs - this.playerIndicatorStartMs,
          ) ?? playerIndicatorFrames.at(-1)!
        ).texture,
        anchor: 0.5,
        zIndex: 1,
        position: {
          x: Math.round(player.x),
          y: Math.round(player.y + room.tileSize * 0.75),
        },
      }),
    );

    const tileIndicator =
      this.playingIndicator ??
      (indicator && !indicator.room ? indicator : undefined);
    if (!tileIndicator) return;

    const { x, y } = tileIndicator;
    const icon = getIndicatorIcon(tileIndicator);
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
    if (tileIndicator.type === "block") {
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
  if (indicator.room || otherIndicator.room) {
    return (
      indicator.room &&
      otherIndicator.room &&
      indicator.type === otherIndicator.type &&
      indicator.tier === otherIndicator.tier
    );
  }
  return (
    indicator.type === otherIndicator.type &&
    indicator.tier === otherIndicator.tier &&
    Math.abs(indicator.x - otherIndicator.x) < tileSize &&
    Math.abs(indicator.y - otherIndicator.y) < tileSize
  );
}

export function getIndicatorIcon({
  type,
  tier,
}: {
  type: IndicatorType;
  tier: number;
}) {
  return type === "block" ? "cons-effect" : `t${tier}-${type}`;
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
    const tierStrength = [0, 0.1, 0.15, 0.2, 0.4][
      room.player.mimicEvaluation?.tier ?? 0
    ];
    this.strength += (tierStrength - this.strength) * 0.2;
  }

  render() {
    this.view.tint = [this.strength, this.strength, this.strength];
  }
}

const DETECTION_RING_COLOR = [
  ...new Color(STEALTH_DARK).toUint8RgbArray(),
  255,
];
const DETECTION_WARNING_COLOR = [
  ...new Color(VISION_LIGHT).toUint8RgbArray(),
  255,
];

export class DetectionCircle {
  private readonly cellColors: Uint8Array;
  private readonly cellColorsSource: BufferImageSource;
  private readonly filter: DetectionCircleFilter;
  readonly view: Graphics;

  constructor(room: Room) {
    const cellSize = room.field.cellSize;
    const cols = room.level.pxWid / cellSize;
    const rows = room.level.pxHei / cellSize;
    this.cellColors = new Uint8Array(cols * rows * 4);
    this.cellColorsSource = new BufferImageSource({
      resource: this.cellColors,
      width: cols,
      height: rows,
      format: "rgba8unorm",
      scaleMode: "nearest",
    });
    this.filter = new DetectionCircleFilter(this.cellColorsSource, cellSize);
    this.view = new Graphics({ filters: this.filter });
  }

  render(room: Room) {
    this.view.clear();
    if (room.player.won) return;

    const { center, radius } = room.vision.getDetectionCircle();
    this.view
      .rect(center.x - radius, center.y - radius, radius * 2, radius * 2)
      .fill(WHITE);

    const cellSize = room.field.cellSize;
    const cols = room.level.pxWid / cellSize;
    this.cellColors.fill(0);
    for (const { cellPos, isWarning } of room.vision.findDetectionCells(room)) {
      const cx = Math.floor(cellPos.x / cellSize);
      const cy = Math.floor(cellPos.y / cellSize);
      this.cellColors.set(
        isWarning ? DETECTION_WARNING_COLOR : DETECTION_RING_COLOR,
        (cy * cols + cx) * 4,
      );
    }
    this.cellColorsSource.update();

    this.filter.setDetectionCircle(
      center,
      radius,
      room.enemies.filter((enemy) => enemy.isProvidingVision()),
      room.tileSize,
    );
  }
}

class DetectionCircleFilter extends Filter {
  constructor(cellColors: BufferImageSource, cellSize: number) {
    super({
      glProgram: GlProgram.from({
        name: "detection-circle-filter",
        vertex: `#version 300 es
          in vec2 aPosition;
          out vec2 vPosition;

          uniform vec4 uOutputFrame;
          uniform vec4 uOutputTexture;

          void main() {
            vPosition = aPosition * uOutputFrame.zw + uOutputFrame.xy;
            gl_Position = vec4(
              vPosition.x * (2.0 / uOutputTexture.x) - 1.0,
              vPosition.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z,
              0.0,
              1.0
            );
          }
        `,
        fragment: `#version 300 es
          in vec2 vPosition;
          out vec4 finalColor;

          uniform sampler2D uCellColors;
          uniform float uCellSize;
          uniform vec2 uCenter;
          uniform float uRadius;
          uniform vec2 uEnemyPositions[32];
          uniform int uEnemyCount;
          uniform float uEnemyRadius;

          void main() {
            vec2 offset = vPosition - round(uCenter);
            for (int i = 0; i < uEnemyCount; i++) {
              vec2 enemyPosition = round(uEnemyPositions[i]);
              float enemyDistance = distance(vPosition, enemyPosition);
              if (enemyDistance > 0.0) {
                offset -=
                  normalize(vPosition - enemyPosition)
                  * 0.15
                  * uEnemyRadius
                  * (1.0 - smoothstep(0.0, uEnemyRadius, 0.25 * enemyDistance));
              }
            }
            float ringDistance = abs(length(offset) - round(uRadius));
            ivec2 cell = ivec2(floor(vPosition / uCellSize));
            ivec2 cellCount = textureSize(uCellColors, 0);
            if (
              ringDistance > 0.625 ||
              cell.x < 0 || cell.y < 0 || cell.x >= cellCount.x || cell.y >= cellCount.y
            ) {
              finalColor = vec4(0.0);
              return;
            }

            vec4 color = texelFetch(uCellColors, cell, 0);
            finalColor = vec4(color.rgb * color.a, color.a);
          }
        `,
      }),
      resources: {
        uCellColors: cellColors,
        detectionCircleUniforms: {
          uCellSize: { value: cellSize, type: "f32" },
          uCenter: { value: [0, 0], type: "vec2<f32>" },
          uRadius: { value: 0, type: "f32" },
          uEnemyPositions: {
            value: new Float32Array(64),
            type: "vec2<f32>",
            size: 32,
          },
          uEnemyCount: { value: 0, type: "i32" },
          uEnemyRadius: { value: 0, type: "f32" },
        },
      },
    });
  }

  setDetectionCircle(
    center: { x: number; y: number },
    radius: number,
    enemyPositions: { x: number; y: number }[],
    enemyRadius: number,
  ) {
    const { uniforms } = this.resources.detectionCircleUniforms;
    uniforms.uCenter = [center.x, center.y];
    uniforms.uRadius = radius;

    const shownEnemyPositions = enemyPositions.slice(0, 32);
    const enemyPositionValues = new Float32Array(64);
    enemyPositionValues.set(shownEnemyPositions.flatMap(({ x, y }) => [x, y]));
    uniforms.uEnemyPositions = enemyPositionValues;
    uniforms.uEnemyCount = shownEnemyPositions.length;
    uniforms.uEnemyRadius = enemyRadius;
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
