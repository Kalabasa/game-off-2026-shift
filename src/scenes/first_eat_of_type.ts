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

    const title = createBitmapText("Form assimilated");
    const tile = new Sprite({
      texture: getTileTexture(findTileIdWithFacing(mimicTarget, Facing.South)),
      anchor: { x: 0, y: 0.5 },
      scale: 0.75,
    });
    const name = createBitmapText(
      " " + getMimicProperties(mimicTarget).name.toUpperCase(),
    );

    const nameWithTileWidth = tile.width + name.width;
    const nameWithTileX = Math.max(0, (title.width - nameWithTileWidth) / 2);
    const nameY = title.height * 2;
    tile.position.set(
      Math.round(nameWithTileX),
      Math.round(nameY + name.height / 2),
    );
    name.position.set(Math.round(tile.x + tile.width), Math.round(nameY));

    const view = new Container();
    view.addChild(title, tile, name);
    dialog.show(view);
  },
};
