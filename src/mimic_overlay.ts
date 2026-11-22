import {
  Container,
  type FrameObject,
  Graphics,
  Sprite,
  type TextureSource,
} from "pixi.js";
import mimicOverlaySheetData from "../assets/generated/mimic_overlay.json";
import mimicOverlaySheetUrl from "../assets/generated/mimic_overlay.png?url";
import {
  findFrameAt,
  findLoopedFrameAt,
  getTagFrames,
  loadSpritesheet,
} from "./animation";
import { PLAYER, PLAYER_DARK, VISION_LIGHT, WHITE } from "./colors";
import { ICONS_SHEET } from "./guard";
import { getMimicProperties } from "./mimic";
import type { Room } from "./room";

export const MIMIC_OVERLAY_SHEET = await loadSpritesheet(
  mimicOverlaySheetUrl,
  mimicOverlaySheetData,
);
const imageDataBySource = new Map<TextureSource, ImageData>();

export class MimicFeedback {
  readonly view = new Container();
  private shownMimicTier = 0;
  private changeIndicator:
    | { x: number; y: number; icon: string; startMs: number }
    | undefined;
  private tierEffectTileCenter: { x: number; y: number } | undefined;

  render(room: Room) {
    const { player } = room;
    for (const child of this.view.removeChildren()) child.destroy();
    if (player.won || !player.isMimicking()) {
      this.shownMimicTier = 0;
      this.changeIndicator = undefined;
      this.tierEffectTileCenter = undefined;
      return;
    }

    const { evaluate } = getMimicProperties(player.getMimicTarget()!);
    const nowMs = performance.now();
    if (player.mimicTier !== this.shownMimicTier) {
      const { indicator } = evaluate(room, player, this.shownMimicTier);
      this.changeIndicator = undefined;
      if (indicator && "icon" in indicator && indicator.icon !== "cons-effect") {
        const isBreak =
          indicator.icon === "t2-break" || indicator.icon === "t3-break";
        const { x, y } =
          isBreak && this.tierEffectTileCenter
            ? this.tierEffectTileCenter
            : indicator;
        this.changeIndicator = { x, y, icon: indicator.icon, startMs: nowMs };
      }
      this.shownMimicTier = player.mimicTier;
    }

    const { tier, indicator } = evaluate(room, player, player.mimicTier);
    this.view.addChild(
      new Sprite({
        texture: findLoopedFrameAt(getTagFrames(ICONS_SHEET, `t${tier}`), nowMs)
          .frame.texture,
        anchor: 0.5,
        position: { x: player.x, y: player.y + room.tileSize * 0.75 },
      }),
    );

    if (
      this.changeIndicator &&
      !findFrameAt(
        getTagFrames(MIMIC_OVERLAY_SHEET, this.changeIndicator.icon, "overlay"),
        nowMs - this.changeIndicator.startMs,
      )
    ) {
      this.changeIndicator = undefined;
    }
    const tileIndicator =
      this.changeIndicator ??
      (indicator && "icon" in indicator
        ? { ...indicator, startMs: -Infinity }
        : undefined);
    if (!tileIndicator) return;

    const { x, y, icon, startMs } = tileIndicator;
    if (icon === "cons-effect") {
      this.view.addChild(
        ...createEffectSprites(
          icon,
          x,
          y,
          (frames) => findLoopedFrameAt(frames, nowMs).frame,
        ),
      );
      return;
    }

    if (icon === "t2-effect" || icon === "t3-effect") {
      this.tierEffectTileCenter = { x, y };
    }

    const [maskedSprite, overlaySprite] = createEffectSprites(
      icon,
      x,
      y,
      (frames) => findFrameAt(frames, nowMs - startMs) ?? frames.at(-1)!,
    );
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

export class DetectionCircle {
  readonly view = new Graphics();

  render(room: Room) {
    this.view.clear();
    if (room.player.won) return;

    const { center, radius } = room.vision.getDetectionCircle();
    this.view
      .circle(center.x, center.y, radius - 0.5)
      .stroke({ width: 1, color: PLAYER_DARK });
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
