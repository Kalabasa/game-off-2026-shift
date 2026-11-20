import {
  Color,
  Container,
  Filter,
  GlProgram,
  Graphics,
  Sprite,
  type Texture,
  type TextureSource,
} from "pixi.js";
import { PLAYER, WHITE } from "./colors";
import { ICONS_SHEET } from "./guard";
import { calcMimicTier, findContributingTileCenters } from "./mimic";
import type { Room } from "./room";
import { VISION_MIN_BRIGHTNESS, VISION_SHADOW_COLOR } from "./vision";

const CONTRIBUTING_TILE_COLOR = new Color(PLAYER);
const HIGHLIGHT_DURATION = 60;
const HIGHLIGHT_WIDTH = 0.3;
const SPARKLE_SIZE = 2;
const SPARKLE_DURATION = 20;
const SPARKLE_FRAME_COUNT = 3;
const SPARKLE_PIXELS = [
  { column: 4, row: 3 },
  { column: 12, row: 5 },
  { column: 3, row: 11 },
  { column: 10, row: 12 },
];

const imageDataBySource = new Map<TextureSource, ImageData>();

export class ContributingTiles {
  readonly view = new Container();
  private readonly outlineView = new Graphics();
  private readonly fillView: Graphics;
  private readonly sparkleView = new Graphics();
  private tier = 0;
  private highlights: {
    tileCenter: { x: number; y: number };
    tier: number;
    outlinePixels: { column: number; row: number }[];
    frames: number;
  }[] = [];

  constructor(visionMask: Texture) {
    this.fillView = new Graphics({
      filters: new TileHighlightFilter(
        visionMask,
        CONTRIBUTING_TILE_COLOR,
        VISION_SHADOW_COLOR,
      ),
    });
    this.view.addChild(this.outlineView, this.fillView, this.sparkleView);
  }

  render(room: Room) {
    const { player, tileSize } = room;
    this.view.visible = !player.won;
    const tier = player.isMimicking() ? calcMimicTier(room, player) : 0;

    if (tier > this.tier) {
      const tileCenters = findContributingTileCenters(room, player, tier);
      const newHighlights: typeof this.highlights = [];
      for (const tileCenter of tileCenters) {
        const isAdded = newHighlights.some(
          (highlight) =>
            highlight.tileCenter.x === tileCenter.x &&
            highlight.tileCenter.y === tileCenter.y,
        );
        if (isAdded) continue;

        const outlinePixels =
          tier === 1
            ? findOutlinePixels(
                room.findFurnitureSprite(tileCenter.x, tileCenter.y)!,
                tileSize,
              )
            : [];

        newHighlights.push({ tileCenter, tier, outlinePixels, frames: 0 });
      }
      this.highlights.push(...newHighlights);
    }
    this.tier = tier;

    this.outlineView.clear();
    this.fillView.clear();
    this.sparkleView.clear();
    for (const highlight of this.highlights) {
      const progress = (highlight.frames / HIGHLIGHT_DURATION) ** 2;
      const bandStart = progress * (1 + HIGHLIGHT_WIDTH) - HIGHLIGHT_WIDTH;
      const left = highlight.tileCenter.x - tileSize / 2;
      const top = highlight.tileCenter.y - tileSize / 2;
      if (highlight.tier === 1) {
        for (const { column, row } of highlight.outlinePixels) {
          const bandPosition = calcBandPosition(
            Math.min(Math.max(column, 0), tileSize - 1),
            Math.min(Math.max(row, 0), tileSize - 1),
            tileSize,
            bandStart,
          );
          if (bandPosition < 0 || bandPosition >= HIGHLIGHT_WIDTH) continue;

          this.outlineView
            .rect(left + column, top + row, 1, 1)
            .fill(CONTRIBUTING_TILE_COLOR);
        }
      } else {
        for (let row = 0; row < tileSize; row++) {
          const bandColumns = Array.from(
            { length: tileSize },
            (_, column) => column,
          ).filter((column) => {
            const bandPosition = calcBandPosition(
              column,
              row,
              tileSize,
              bandStart,
            );
            return bandPosition >= 0 && bandPosition < HIGHLIGHT_WIDTH;
          });
          if (bandColumns.length === 0) continue;

          this.fillView
            .rect(left + bandColumns[0], top + row, bandColumns.length, 1)
            .fill(WHITE);
        }
      }

      if (highlight.tier === 3) {
        for (const { column, row } of SPARKLE_PIXELS) {
          const bandPassedProgress =
            (calcBandPosition(column, row, tileSize, 0) + HIGHLIGHT_WIDTH) /
            (1 + HIGHLIGHT_WIDTH);
          const bandPassedFrame =
            HIGHLIGHT_DURATION * Math.sqrt(bandPassedProgress);
          const sparkleProgress =
            (highlight.frames - bandPassedFrame) / SPARKLE_DURATION;
          if (sparkleProgress < 0 || sparkleProgress >= 1) continue;

          const sparkleFrame = Math.floor(
            sparkleProgress * SPARKLE_FRAME_COUNT,
          );
          const armLength = Math.round(
            SPARKLE_SIZE *
              Math.sin((sparkleFrame / (SPARKLE_FRAME_COUNT - 1)) * Math.PI),
          );
          const x = left + column;
          const y = top + row;
          this.sparkleView
            .rect(x - armLength, y, armLength * 2 + 1, 1)
            .fill(CONTRIBUTING_TILE_COLOR);
          this.sparkleView
            .rect(x, y - armLength, 1, armLength * 2 + 1)
            .fill(CONTRIBUTING_TILE_COLOR);
        }
      }

      highlight.frames++;
    }
    this.highlights = this.highlights.filter(
      (highlight) =>
        highlight.frames <
        HIGHLIGHT_DURATION + (highlight.tier === 3 ? SPARKLE_DURATION : 0),
    );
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

    const { tileCenter, frames } = eatableTile;
    const left = tileCenter.x - tileSize / 2;
    const top = tileCenter.y - tileSize / 2;
    const sprite = room.findFurnitureSprite(tileCenter.x, tileCenter.y)!;
    this.outlineView.clear();
    for (const { column, row } of findOutlinePixels(sprite, tileSize)) {
      this.outlineView.rect(left + column, top + row, 1, 1).fill(PLAYER);
    }

    this.keyPromptView.visible = player.shouldShowEatPrompt(room);
    this.keyPromptView.position.set(
      tileCenter.x,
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

function calcBandPosition(
  column: number,
  row: number,
  tileSize: number,
  bandStart: number,
) {
  const x = (column + 0.5) / tileSize;
  const y = 1 - (row + 0.5) / tileSize;
  const exponent = Math.log(y) / Math.log(x);
  return exponent / (exponent + 1) - bandStart;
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

class TileHighlightFilter extends Filter {
  constructor(visionMask: Texture, highlightColor: Color, shadowColor: Color) {
    super({
      glProgram: GlProgram.from({
        name: "tile-highlight-filter",
        vertex: `#version 300 es
          in vec2 aPosition;
          out vec2 vTextureCoord;
          out vec2 vPosition;

          uniform vec4 uInputSize;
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
            vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
          }
        `,
        fragment: `#version 300 es
          in vec2 vTextureCoord;
          in vec2 vPosition;
          out vec4 finalColor;

          uniform sampler2D uTexture;
          uniform sampler2D uVisionMask;
          uniform float uMinBrightness;
          uniform vec4 uHighlightColor;
          uniform vec4 uShadowColor;

          void main() {
            float coverage = texture(uTexture, vTextureCoord).a;
            vec4 mask = texelFetch(uVisionMask, ivec2(vPosition), 0);
            bool isFloor = mask == vec4(1.0);
            if (mask.a == 0.0 || isFloor) {
              finalColor = vec4(0.0);
              return;
            }

            float brightness = dot(mask.rgb, vec3(0.299, 0.587, 0.114));
            bool isHighlight = brightness >= uMinBrightness;
            vec4 color = isHighlight ? uHighlightColor : uShadowColor;
            finalColor = vec4(color.rgb * color.a, color.a) * coverage;
          }
        `,
      }),
      resources: {
        tileHighlightUniforms: {
          uMinBrightness: { value: VISION_MIN_BRIGHTNESS, type: "f32" },
          uHighlightColor: {
            value: highlightColor.toArray(),
            type: "vec4<f32>",
          },
          uShadowColor: { value: shadowColor.toArray(), type: "vec4<f32>" },
        },
        uVisionMask: visionMask.source,
      },
    });
  }
}
