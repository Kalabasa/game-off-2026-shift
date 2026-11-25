import { createBitmapText } from "../text";
import type { Scene } from ".";

let isShown = false;

export const mapEnabledScene: Scene = {
  update(room, dialog) {
    if (isShown || !room.player.hasMap) return;

    isShown = true;
    dialog.show(createBitmapText("map"));
  },
};
