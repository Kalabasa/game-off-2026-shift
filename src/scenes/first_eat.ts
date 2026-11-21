import { createBitmapText } from "../text";
import type { Scene } from ".";

let isPlayed = false;

export const firstEatScene: Scene = {
  update(room, dialog) {
    if (isPlayed || room.player.getEatenMimicTargets().size === 0) return;

    isPlayed = true;
    dialog.show(createBitmapText("First eat"));
  },
};
