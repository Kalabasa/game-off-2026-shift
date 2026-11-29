import { CanvasSource, Color, Sprite, Texture } from "pixi.js";
import { BLACK } from "./colors";
import { Preconditions } from "./preconditions";

const cache = new Map<string, Texture>();

export class Glow {
  readonly view: Sprite;

  constructor(color: string, darkColor: string, radius: number, alpha: number) {
    const key = `${color}-${darkColor}-${radius}`;
    let texture = cache.get(key);
    if (!texture) {
      texture = createGlowTexture(color, darkColor, radius);
      cache.set(key, texture);
    }
    this.view = new Sprite({
      texture,
      anchor: 0.5,
      alpha,
      blendMode: "color-dodge",
    });
  }

  render(x: number, y: number) {
    this.view.position.set(Math.round(x), Math.round(y));
    this.view.scale.x = this.view.x % 2 === 0 ? 1 : -1;
    this.view.scale.y = this.view.y % 2 === 0 ? 1 : -1;
  }
}

function createGlowTexture(color: string, darkColor: string, radius: number) {
  const glowImageData = new ImageData(2 * radius, 2 * radius);
  for (let y = 0; y < glowImageData.height; y++) {
    for (let x = 0; x < glowImageData.width; x++) {
      const dist = Math.hypot(x + 0.5 - radius, y + 0.5 - radius);
      if (dist > radius) continue;
      const intensity = (1 - dist / radius) ** 2;
      const band = Math.min(Math.floor((1 - intensity) * 8), 7);
      const bandColors = [color, darkColor, BLACK];
      const fromColor = bandColors[Math.floor(band / 4)];
      const toColor = bandColors[Math.ceil(band / 4)];
      const toCoverage = band % 4;
      const bayerValue = [
        [0, 2],
        [3, 1],
      ][y % 2][x % 2];
      const pixelColor = bayerValue < toCoverage ? toColor : fromColor;
      glowImageData.data.set(
        [...new Color(pixelColor).toUint8RgbArray(), 255],
        4 * (y * glowImageData.width + x),
      );
    }
  }
  const glowCanvas = new OffscreenCanvas(
    glowImageData.width,
    glowImageData.height,
  );
  Preconditions.require(glowCanvas.getContext("2d")).putImageData(
    glowImageData,
    0,
    0,
  );
  return new Texture({
    source: new CanvasSource({ resource: glowCanvas, scaleMode: "nearest" }),
  });
}
