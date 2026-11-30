import {
  BitmapFont,
  BitmapFontManager,
  BitmapText,
  Container,
  Sprite,
  type TextStyleOptions,
} from "pixi.js";
import { WHITE } from "./colors";
import { Facing } from "./constants";
import { getMimicProperties } from "./mimic";
import { Preconditions } from "./preconditions";
import { findTileIdWithFacing, getTileTexture } from "./room";

export function installFonts(resolution: number) {
  for (const fontSize of [8, 16, 32]) {
    BitmapFont.install({
      name: `m6x11-${fontSize}`,
      style: { fontFamily: "m6x11", fontSize, fill: WHITE },
      resolution,
      textureStyle: { scaleMode: "nearest" },
    });
  }
}

export function createBitmapText(text: string, style: TextStyleOptions = {}) {
  const fontSize = style.fontSize ?? 8;
  return new BitmapText({
    text,
    style: { ...style, fontFamily: `m6x11-${fontSize}`, fontSize },
  });
}

export function createTextWithMimicName(
  textBeforeName: string,
  mimicTarget: number,
) {
  const textBefore = createBitmapText(textBeforeName);
  const tile = new Sprite({
    texture: getTileTexture(findTileIdWithFacing(mimicTarget, Facing.South)),
    anchor: { x: 0, y: 0.5 },
    scale: 0.5,
  });
  const textBeforeLayout = BitmapFontManager.getLayout(
    textBeforeName,
    textBefore.style,
    false,
  );
  const lastLine = Preconditions.require(textBeforeLayout.lines.at(-2));
  const lineHeight = textBefore.height / (textBeforeLayout.lines.length - 1);
  const lastLineY = textBefore.height - lineHeight;
  tile.position.set(
    Math.round(lastLine.width * textBeforeLayout.scale),
    Math.round(lastLineY + lineHeight / 2),
  );
  const name = createBitmapText(
    " " + getMimicProperties(mimicTarget).name.toUpperCase(),
  );
  name.position.set(Math.round(tile.x + tile.width), Math.round(lastLineY));

  const view = new Container();
  view.addChild(textBefore, tile, name);
  return view;
}
