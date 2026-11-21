import { createBitmapText } from "../text";
import type { Scene } from ".";

let isPlayed = false;

export const secondEatScene: Scene = {
  update(room, dialog) {
    if (isPlayed || room.player.getEatenMimicTargets().size < 2) return;

    isPlayed = true;
    dialog.show(createBitmapText("Second eat"));
  },
};
