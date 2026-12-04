import { Container, Graphics, Sprite, type TextureSource } from "pixi.js";
import { PLAYER, PLAYER_DARK } from "./colors";
import { type Facing, FPS, CINEMATIC } from "./constants";
import { ICONS_SHEET } from "./guard";
import type { Player } from "./player";
import { Preconditions } from "./preconditions";
import type { Room } from "./room";

const imageDataBySource = new Map<TextureSource, ImageData>();

export class InteractableIndicator {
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
    const interactableTile = player.getInteractableTile();
    this.view.visible = !CINEMATIC && !player.won && !!interactableTile;
    if (!interactableTile) return;

    const { tilePos, frames } = interactableTile;
    const left = tilePos.x - tileSize / 2;
    const top = tilePos.y - tileSize / 2;
    const sprite = room.findFurnitureSprite(tilePos.x, tilePos.y);
    if (!sprite) {
      this.view.visible = false;
      return;
    }

    const outlineColor =
      room.isMimicTarget(tilePos.x, tilePos.y) &&
      player.isInMemory(room.getTileIdAt(tilePos.x, tilePos.y))
        ? PLAYER_DARK
        : PLAYER;
    this.outlineView.clear();
    for (const { column, row } of findOutlinePixels(sprite, tileSize)) {
      this.outlineView.rect(left + column, top + row, 1, 1).fill(outlineColor);
    }

    this.keyPromptView.visible = shouldShowInteractPrompt(room, player);
    this.keyPromptView.position.set(
      tilePos.x,
      top - (Math.floor(frames / 30) % 2),
    );
  }
}

export function findInteractableTilePos(
  room: Room,
  x: number,
  y: number,
  facing: Facing,
) {
  let tilePos = room.getTilePos(x, y);
  if (!room.isInteractable(tilePos.x, tilePos.y)) {
    tilePos = room.getTilePosInFront(x, y, facing);
  }
  if (!room.isInteractable(tilePos.x, tilePos.y)) return;
  return tilePos;
}

export function shouldShowInteractPrompt(room: Room, player: Player) {
  const interactableTile = player.getInteractableTile();
  if (!interactableTile) return false;
  const { tilePos, frames } = interactableTile;
  if (!room.isMimicTarget(tilePos.x, tilePos.y)) return true;

  const memory = player.getMimicMemory().filter((t) => t != null).length;
  const isInMemory = player.isInMemory(room.getTileIdAt(tilePos.x, tilePos.y));
  return frames >= FPS * (0.5 * (memory - 1) + (isInMemory ? 2 : 0));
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
    const context = Preconditions.require(canvas.getContext("2d"));
    context.drawImage(source.resource as CanvasImageSource, 0, 0);
    imageData = context.getImageData(0, 0, canvas.width, canvas.height);
    imageDataBySource.set(source, imageData);
  }

  const imageX =
    frame.x + (sprite.scale.x < 0 ? frame.width - 1 - column : column);
  const imageY = frame.y + (sprite.scale.y < 0 ? frame.height - 1 - row : row);
  return imageData.data[(imageY * imageData.width + imageX) * 4 + 3] > 0;
}
