import { createBitmapText } from "../text";
import type { Scene } from ".";
import { getMimicProperties } from "../mimic";

let shownDialogCount = 0;

export const firstEatScene: Scene = {
  update(room, dialog) {
    if (room.player.getEatenMimicTargets().size === 0) return;

    const mimicName = getMimicProperties(
      [...room.player.getEatenMimicTargets()][0],
    ).name.toUpperCase();
    const dialogTexts = [
      "i memorized the " + mimicName,
      "press SPACE to transform into a " + mimicName,
    ];
    if (shownDialogCount === dialogTexts.length) return;

    dialog.show(createBitmapText(dialogTexts[shownDialogCount]));
    shownDialogCount++;
  },
};
