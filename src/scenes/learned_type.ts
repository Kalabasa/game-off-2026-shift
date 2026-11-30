import { Container, Sprite } from "pixi.js";
import { Facing } from "../constants";
import { getMimicProperties } from "../mimic";
import { findTileIdWithFacing, getTileTexture } from "../room";
import { createBitmapText } from "../text";
import type { Scene } from ".";

let lastMimicMemory: readonly (number | undefined)[] = [];

export const learnedTypeScene: Scene = {
  update(room, dialog) {
    const mimicMemory = room.player.getMimicMemory();
    const mimicTarget = mimicMemory.find(
      (target, i) => target != null && target !== lastMimicMemory[i],
    );
    if (mimicTarget == null) return;

    const isFirstOrSecondEat =
      lastMimicMemory.filter((target) => target != null).length < 2;
    lastMimicMemory = [...mimicMemory];
    if (isFirstOrSecondEat) return;

    const title = createBitmapText("I have learned");
    const tile = new Sprite({
      texture: getTileTexture(findTileIdWithFacing(mimicTarget, Facing.South)),
      anchor: { x: 0, y: 0.5 },
      scale: 0.75,
    });
    const { name, comment } = getMimicProperties(mimicTarget);
    const nameText = createBitmapText(" " + name.toUpperCase());

    const commentText = comment && createBitmapText(comment);

    const nameWithTileWidth = tile.width + nameText.width;
    const width = Math.max(
      title.width,
      nameWithTileWidth,
      commentText ? commentText.width : 0,
    );
    title.x = Math.round((width - title.width) / 2);
    const nameY = title.height * 2;
    tile.position.set(
      Math.round((width - nameWithTileWidth) / 2),
      Math.round(nameY + nameText.height / 2),
    );
    nameText.position.set(Math.round(tile.x + tile.width), Math.round(nameY));

    const view = new Container();
    view.addChild(title, tile, nameText);

    if (commentText) {
      commentText.position.set(
        Math.round((width - commentText.width) / 2),
        nameY + nameText.height + title.height,
      );
      view.addChild(commentText);
    }

    dialog.show({ mode: "player", content: view });
  },

  restoreSaveData(_data, player) {
    lastMimicMemory = [...player.getMimicMemory()];
  },
};
