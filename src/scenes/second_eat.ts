import { createBitmapText } from "../text";
import type { Scene } from ".";
import { getMimicProperties } from "../mimic";

let shownDialogCount = 0;

export const secondEatScene: Scene = {
  update(room, dialog) {
    if (shownDialogCount >= 2) return;
    if (room.player.getEatenMimicTargets().size < 2) return;

    const mimic = getMimicProperties(
      [...room.player.getEatenMimicTargets()][0],
    );

    const dialogTexts = [
      "i memorized the " + mimic.name,
      "press SPACE to transform into a " + mimic.name,
    ];
    dialog.show(createBitmapText(dialogTexts[shownDialogCount]));
    shownDialogCount++;
  },
};
