import { createBitmapText, createTextWithMimicName } from "../text";
import type { Scene } from ".";

let isPlayed = false;

export const secondEatScene: Scene = {
  update(room, dialog) {
    if (isPlayed) return;
    if (room.player.getEatenMimicTargets().size < 2) return;

    isPlayed = true;
    const mimicTarget = [...room.player.getEatenMimicTargets()][1];
    dialog.show([
      createTextWithMimicName("assimilated another form\n", mimicTarget),
      createBitmapText("HOLD down SPACE to CHOOSE a form"),
    ]);
  },
};
