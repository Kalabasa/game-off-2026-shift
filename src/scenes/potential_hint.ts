import { Container, Sprite } from "pixi.js";
import { createBitmapText } from "../text";
import { ICONS_SHEET } from "../guard";
import { createDiorama } from "./diorama";
import type { Scene } from ".";

let isPlayed = false;

export const potentialHintScene: Scene = {
  update(room, dialog) {
    if (
      isPlayed ||
      room.getRegionNameAt(room.player.x, room.player.y) !== "potential_hint"
    ) {
      return;
    }

    isPlayed = true;

    const content = new Container();
    const text = createBitmapText(
      "They'll try to predict where I am but I think I can slip by",
    );
    content.addChild(text);

    const wallAbove = { tileId: 49, flipX: false, flipY: false };
    const wallBelow = { tileId: 33, flipX: false, flipY: false };
    const diorama = createDiorama([
      [wallAbove, wallAbove, wallAbove, wallAbove, wallAbove, wallAbove],
      [null, null, null, null, null, null],
      [
        null,
        null,
        null,
        { tileId: 32, flipX: false, flipY: false },
        wallBelow,
        wallBelow,
      ],
      [
        null,
        null,
        null,
        { tileId: 48, flipX: false, flipY: false },
        wallAbove,
        wallAbove,
      ],
      [null, null, null, null, null, null],
      [wallBelow, wallBelow, wallBelow, wallBelow, wallBelow, wallBelow],
    ]);
    diorama.y = text.height + 4;

    const ghosts = [
      { textureName: "ghost-sus-0", tx: 1, ty: 2, angle: 0 },
      { textureName: "ghost-footstep-0", tx: 2, ty: 1, angle: -Math.PI / 4 },
      { textureName: "ghost-footstep-0", tx: 3, ty: 1, angle: 0 },
      { textureName: "ghost-footstep-0", tx: 4, ty: 1, angle: 0 },
      { textureName: "ghost-footstep-0", tx: 2, ty: 3, angle: Math.PI / 4 },
      { textureName: "ghost-footstep-0", tx: 3, ty: 4, angle: Math.PI / 4 },
      { textureName: "ghost-footstep-0", tx: 4, ty: 4, angle: 0 },
    ];
    for (const { textureName, tx, ty, angle } of ghosts) {
      diorama.addChild(
        new Sprite({
          texture: ICONS_SHEET.textures[textureName],
          anchor: 0.5,
          position: { x: (tx + 0.5) * 16, y: (ty + 0.5) * 16 },
          rotation: angle,
          blendMode: "add",
        }),
      );
    }
    content.addChild(diorama);

    text.anchor.set(0.5, 0);
    text.x = diorama.width / 2;

    dialog.show({ mode: "player", content });
  },

  getSaveData() {
    return isPlayed;
  },

  restoreSaveData(data) {
    isPlayed = data ?? isPlayed;
  },
};
