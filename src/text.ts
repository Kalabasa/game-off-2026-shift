import {
  BitmapFontManager,
  BitmapText,
  Container,
  Sprite,
} from "pixi.js";
import { Facing } from "./constants";
import { getMimicProperties } from "./mimic";
import { findTileIdWithFacing, getTileTexture } from "./room";

export function createBitmapText(text: string) {
  return new BitmapText({
    text,
    style: { fontFamily: "m6x11", fontSize: 8 },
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
  const textBeforeLayout = BitmapFontManager.measureText(
    textBeforeName,
    textBefore.style,
    false,
  );
  tile.position.set(
    Math.round(textBeforeLayout.width * textBeforeLayout.scale),
    Math.round(textBefore.height / 2),
  );
  const name = createBitmapText(
    " " + getMimicProperties(mimicTarget).name.toUpperCase(),
  );
  name.x = Math.round(tile.x + tile.width);

  const view = new Container();
  view.addChild(textBefore, tile, name);
  return view;
}
