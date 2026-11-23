import { createTextWithMimicName } from "../text";
import type { Scene } from ".";

let shownDialogCount = 0;

export const firstEatScene: Scene = {
  update(room, dialog) {
    if (room.player.getEatenMimicTargets().size === 0) return;

    const mimicTarget = [...room.player.getEatenMimicTargets()][0];
    const dialogTexts = [
      "i have assimilated the form of ",
      "press SPACE to MORPH into ",
    ];
    if (shownDialogCount === dialogTexts.length) return;

    dialog.show(
      createTextWithMimicName(dialogTexts[shownDialogCount], mimicTarget),
    );
    shownDialogCount++;
  },
};
