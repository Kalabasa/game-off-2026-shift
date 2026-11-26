import { Container, Sprite } from "pixi.js";
import { getRecoloredTexture } from "../mimic_graphics";
import { getTileTexture } from "../room";

export function createDiorama(
  map: ({
    tileId: number;
    flipX: boolean;
    flipY: boolean;
    mimicTier?: number;
  } | null)[][],
): Container {
  const diorama = new Container();
  map.forEach((row, ty) => {
    row.forEach((tile, tx) => {
      const floorSprite = new Sprite(getTileTexture(0));
      floorSprite.position.set(tx * 16, ty * 16);
      diorama.addChild(floorSprite);
      if (!tile) return;

      const texture = getTileTexture(tile.tileId);
      const sprite = new Sprite(
        tile.mimicTier != null && tile.mimicTier < 3
          ? getRecoloredTexture(texture, tile.mimicTier)
          : texture,
      );
      sprite.anchor.set(0.5);
      sprite.scale.set(tile.flipX ? -1 : 1, tile.flipY ? -1 : 1);
      sprite.position.set((tx + 0.5) * 16, (ty + 0.5) * 16);
      diorama.addChild(sprite);
    });
  });
  return diorama;
}
