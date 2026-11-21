import { Container, Sprite } from "pixi.js";
import { getTileTexture } from "../room";

export function createDiorama(
  map: ({ tileId: number; flipX: boolean; flipY: boolean } | null)[][],
): Container {
  const diorama = new Container();
  map.forEach((row, ty) => {
    row.forEach((tile, tx) => {
      const floorSprite = new Sprite(getTileTexture(0));
      floorSprite.position.set(tx * 16, ty * 16);
      diorama.addChild(floorSprite);
      if (!tile) return;

      const sprite = new Sprite(getTileTexture(tile.tileId));
      sprite.anchor.set(0.5);
      sprite.scale.set(tile.flipX ? -1 : 1, tile.flipY ? -1 : 1);
      sprite.position.set((tx + 0.5) * 16, (ty + 0.5) * 16);
      diorama.addChild(sprite);
    });
  });
  return diorama;
}
