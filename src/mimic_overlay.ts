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
} from "pixi.js";
import { Preconditions } from "./preconditions";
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
import pixperfSheetData from "../assets/generated/pixperf.json";
import pixperfSheetUrl from "../assets/generated/pixperf.png?url";
import {
  findFrameAt,
  findLoopedFrameAt,
  findRepeatedFrameAt,
  getTagFrames,
  getTagRepeat,
  loadSpritesheet,
} from "./animation";
import {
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
import { Facing } from "./constants";
import { findTileIdWithFacing, type Room } from "./room";

export const MIMIC_OVERLAY_SHEET = await loadSpritesheet(
  mimicOverlaySheetUrl,
  mimicOverlaySheetData,
);

const PIXPERF_SHEET = await loadSpritesheet(pixperfSheetUrl, pixperfSheetData);
const PIXPERF_FRAMES = Object.entries(pixperfSheetData.frames).map(
  ([name, { duration }]) => ({
    texture: PIXPERF_SHEET.textures[name],
    time: duration,
  }),
);
const t4MimicTargets = new Set<number>();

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
        0.8,
      ) ** 2;
    vignetteImageData.data.set(
      [brightness * 255, brightness * 255, brightness * 255, 255],
      (row * 256 + column) * 4,
    );
  }
}
Preconditions.require(vignetteCanvas.getContext("2d")).putImageData(
  vignetteImageData,
  0,
  0,
);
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
  private playingPixperf:
    | {
        x: number;
        y: number;
        anchor: { x: number; y: number };
        startMs: number;
      }
    | undefined;

  update(room: Room) {
    const nowMs = performance.now();
    if (
      this.playingPixperf &&
      !findFrameAt(PIXPERF_FRAMES, nowMs - this.playingPixperf.startMs)
    ) {
      this.playingPixperf = undefined;
    }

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
    const mimicTarget = room.player.getMimicTarget();
    if (
      evaluation?.tier === 4 &&
      mimicTarget != null &&
      !t4MimicTargets.has(findTileIdWithFacing(mimicTarget, Facing.East))
    ) {
      t4MimicTargets.add(findTileIdWithFacing(mimicTarget, Facing.East));
      const { tileSize } = room;
      const tilePos = room.getTilePos(room.player.x, room.player.y);
      const { width, height } = PIXPERF_FRAMES[0].texture.frame;
      const { pxWid, pxHei } = room.level;
      const placements = [
        { x: tilePos.x - tileSize / 2, y: tilePos.y, anchor: { x: 1, y: 0.5 } },
        { x: tilePos.x + tileSize / 2, y: tilePos.y, anchor: { x: 0, y: 0.5 } },
        { x: tilePos.x, y: tilePos.y - tileSize / 2, anchor: { x: 0.5, y: 1 } },
      ].filter(({ x, y, anchor }) => {
        const left = x - anchor.x * width;
        const top = y - anchor.y * height;
        return (
          left >= 0 && top >= 0 && left + width <= pxWid && top + height <= pxHei
        );
      });
      const placementEnemyDists = placements.map(({ x, y }) =>
        Math.min(
          ...room.enemies.map((enemy) => Math.hypot(enemy.x - x, enemy.y - y)),
        ),
      );
      const placement =
        placements[
          placementEnemyDists.indexOf(Math.max(...placementEnemyDists))
        ];
      this.playingPixperf = { ...placement, startMs: nowMs };
    }

    if (evaluation?.playerIndicator !== this.lastEvaluation?.playerIndicator) {
      this.playerIndicatorStartMs = nowMs;
    }

    const indicator = evaluation?.worldIndicator;
    const lastIndicator = this.lastEvaluation?.worldIndicator;
    if (
      indicator &&
      !isSameIndicator(indicator, lastIndicator, room.tileSize)
    ) {
      const { playingIndicator } = this;
      const isHidden =
        !indicator.room &&
        playingIndicator &&
        (playingIndicator.type === "block"
          ? indicator.type === "effect"
          : playingIndicator.type === "break"
            ? indicator.type === "effect" &&
              playingIndicator.tier >= indicator.tier
            : indicator.type === "break" &&
              indicator.tier < playingIndicator.tier);
      if (!isHidden) {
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

    const nowMs = performance.now();
    if (this.playingPixperf) {
      const { x, y, anchor, startMs } = this.playingPixperf;
      const pixperfFrame = findFrameAt(PIXPERF_FRAMES, nowMs - startMs);
      if (pixperfFrame) {
        this.view.addChild(
          new Sprite({ texture: pixperfFrame.texture, anchor, position: { x, y } }),
        );
      }
    }

    if (player.won || !player.isMimicking() || !player.mimicEvaluation) {
      return;
    }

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
          ) ?? Preconditions.require(playerIndicatorFrames.at(-1))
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
            ) ?? Preconditions.require(frames.at(-1))
          );
        }
        return repeat == null
          ? findLoopedFrameAt(frames, nowMs).frame
          : Preconditions.require(frames.at(-1));
      },
    );
    if (tileIndicator.type === "block") {
      maskedSprite.zIndex = 2;
      overlaySprite.zIndex = 2;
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
            vec2 position = floor(vPosition) + 0.5;
            vec2 offset = position - round(uCenter);
            for (int i = 0; i < uEnemyCount; i++) {
              vec2 enemyPosition = round(uEnemyPositions[i]);
              float enemyDistance = distance(position, enemyPosition);
              if (enemyDistance > 0.0) {
                offset -=
                  normalize(position - enemyPosition)
                  * 0.15
                  * uEnemyRadius
                  * (1.0 - smoothstep(0.0, uEnemyRadius, 0.25 * enemyDistance));
              }
            }
            float ringDistance = abs(length(offset) - round(uRadius));
            ivec2 cell = ivec2(floor(position / uCellSize));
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
      resolution: 1,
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
