import { createTextWithMimicName } from "../text";
import type { Scene } from ".";

let shownDialogCount = 0;

export const firstEatScene: Scene = {
  update(room, dialog) {
    if (room.player.getEatenMimicTargets().size === 0) return;

    const mimicTarget = [...room.player.getEatenMimicTargets()][0];
    const dialogTexts = ["memorized the ", "press SPACE to transform into a "];
    if (shownDialogCount === dialogTexts.length) return;

    dialog.show(
      createTextWithMimicName(dialogTexts[shownDialogCount], mimicTarget),
    );
    shownDialogCount++;
  },
};
