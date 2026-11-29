import { Container, Sprite, Texture, Ticker } from "pixi.js";
import { FPS } from "../constants";
import { AlertIcon } from "../guard";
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

export function addAlertIcon(
  diorama: Container,
  texture: Texture,
  x: number,
  y: number,
) {
  const icon = new AlertIcon();
  icon.view.addChild(new Sprite({ texture, anchor: 0.5 }));
  icon.bounce();
  icon.render(x, y);
  diorama.addChild(icon.view);

  let bounceFrames = 0;
  let elapsedMs = 0;
  const bounceIcon = ({ deltaMS }: Ticker) => {
    elapsedMs += deltaMS;
    while (elapsedMs >= 1000 / FPS) {
      elapsedMs -= 1000 / FPS;
      if (bounceFrames === 60) {
        icon.bounce();
        bounceFrames = 0;
      }
      bounceFrames++;

      icon.update();
    }
    icon.render(x, y);
  };
  Ticker.shared.add(bounceIcon);
  icon.view.on("destroyed", () => Ticker.shared.remove(bounceIcon));
}
