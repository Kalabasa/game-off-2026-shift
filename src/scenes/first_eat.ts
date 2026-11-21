import { createBitmapText } from "../text";
import type { Scene } from ".";
import { getMimicProperties } from "../mimic";

let shownDialogCount = 0;

export const firstEatScene: Scene = {
  update(room, dialog) {
    if (room.player.getEatenMimicTargets().size === 0) return;

    const mimic = getMimicProperties(
      [...room.player.getEatenMimicTargets()][0],
    );
    const dialogTexts = [
      "i memorized the " + mimic.name,
      "press SPACE to transform into a " + mimic.name,
    ];
    if (shownDialogCount === dialogTexts.length) return;

    dialog.show(createBitmapText(dialogTexts[shownDialogCount]));
    shownDialogCount++;
  },
};
