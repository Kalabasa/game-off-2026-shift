import { createBitmapText } from "../text";
import type { Scene } from ".";
import { getMimicProperties } from "../mimic";

let shownDialogCount = 0;

export const secondEatScene: Scene = {
  update(room, dialog) {
    if (shownDialogCount >= 2) return;
    if (room.player.getEatenMimicTargets().size < 2) return;

    const mimic = getMimicProperties(
      [...room.player.getEatenMimicTargets()][1],
    );

    const dialogTexts = [
      "i can also memorize the " + mimic.name.toUpperCase(),
      "HOLD down SPACE to choose from memory",
    ];
    dialog.show(createBitmapText(dialogTexts[shownDialogCount]));
    shownDialogCount++;
  },
};
