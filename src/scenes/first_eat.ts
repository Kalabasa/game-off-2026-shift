import { createBitmapText } from "../text";
import type { Scene } from ".";
import { getMimicProperties } from "../mimic";

let isPlayed = false;

export const firstEatScene: Scene = {
  update(room, dialog) {
    if (isPlayed || room.player.getEatenMimicTargets().size === 0) return;

    const mimic = getMimicProperties(
      [...room.player.getEatenMimicTargets()][0],
    );
    isPlayed = true;
    dialog.show(createBitmapText("i memorized the " + mimic.name));
  },
};
