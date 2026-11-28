import { Color, Container, type Sprite } from "pixi.js";
import { Glow } from "./glow";
import { getImageData } from "./mimic_graphics";

export class Eggs {
  readonly view = new Container();
  private readonly glows = new Map<Sprite, Glow>();

  constructor(sprites: Sprite[]) {
    for (const sprite of sprites) {
      const [color, secondaryColor] = findColorsByCount(
        getImageData(sprite.texture),
      );
      const glow = new Glow(color, secondaryColor, 32, 0.1);
      this.glows.set(sprite, glow);
      this.view.addChild(glow.view);
    }
  }

  render() {
    for (const [sprite, glow] of this.glows) {
      glow.view.visible = !sprite.destroyed;
      if (sprite.destroyed) continue;
      glow.render(sprite.x, sprite.y);
    }
  }
}

function findColorsByCount(imageData: ImageData) {
  const { data } = imageData;
  const countsByColor = new Map<number, number>();
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const color = new Color(data.subarray(i, i + 3)).toNumber();
    countsByColor.set(color, (countsByColor.get(color) ?? 0) + 1);
  }
  return [...countsByColor]
    .sort(([, a], [, b]) => b - a)
    .map(([color]) => new Color(color).toHex());
}
