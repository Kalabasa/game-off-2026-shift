import { TileTagName } from "../constants";
import { createBitmapText } from "../text";
import type { Scene } from ".";

let isShown = false;

export const mapEnabledScene: Scene = {
  update(room, dialog) {
    if (isShown || !room.player.getEggs().has(TileTagName.EggMap)) return;

    isShown = true;
    dialog.show(createBitmapText("map"));
  },
};
