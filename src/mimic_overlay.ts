import { Container, Graphics, Sprite, type TextureSource } from "pixi.js";
import { PLAYER, PLAYER_DARK, VISION_LIGHT } from "./colors";
import { ICONS_SHEET } from "./guard";
import { getMimicProperties } from "./mimic";
import type { Room } from "./room";

const imageDataBySource = new Map<TextureSource, ImageData>();

export class MimicFeedback {
  readonly view = new Container();

  render(room: Room) {
    const { player } = room;
    for (const child of this.view.removeChildren()) child.destroy();
    if (player.won || !player.isMimicking()) return;

    const { evaluate } = getMimicProperties(player.getMimicTarget()!);
    const { tier, icons } = evaluate(room, player);
    const tierIcon = {
      name: `t${tier}`,
      x: player.x,
      y: player.y + room.tileSize * 0.75,
    };
    for (const { name, x, y } of [...icons, tierIcon]) {
      this.view.addChild(
        new Sprite({
          texture: ICONS_SHEET.textures[`${name}-0`],
          anchor: 0.5,
          position: { x, y },
        }),
      );
    }
  }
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
