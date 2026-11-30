import { Container, Sprite } from "pixi.js";
import { Facing } from "../constants";
import { getMimicProperties } from "../mimic";
import { Preconditions } from "../preconditions";
import { findTileIdWithFacing, getTileTexture } from "../room";
import { createBitmapText } from "../text";
import type { Scene } from ".";

let seenMimicTargetCount = 0;

export const firstEatOfTypeScene: Scene = {
  update(room, dialog) {
    const eatenMimicTargetCount = room.player.getEatenMimicTargets().size;
    if (eatenMimicTargetCount === seenMimicTargetCount) return;

    const isFirstOrSecondEat = seenMimicTargetCount < 2;
    seenMimicTargetCount = eatenMimicTargetCount;
    if (isFirstOrSecondEat) return;

    const mimicTarget = Preconditions.require(
      [...room.player.getEatenMimicTargets()].at(-1),
    );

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
    seenMimicTargetCount = player.getEatenMimicTargets().size;
  },
};
