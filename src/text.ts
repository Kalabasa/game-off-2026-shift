import { BitmapText } from "pixi.js";

export function createBitmapText(text: string) {
  return new BitmapText({
    text,
    style: { fontFamily: "m6x11", fontSize: 8 },
  });
}
