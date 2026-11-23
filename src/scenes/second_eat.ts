import { createBitmapText, createTextWithMimicName } from "../text";
import type { Scene } from ".";

let shownDialogCount = 0;

export const secondEatScene: Scene = {
  update(room, dialog) {
    if (shownDialogCount >= 2) return;
    if (room.player.getEatenMimicTargets().size < 2) return;

    const mimicTarget = [...room.player.getEatenMimicTargets()][1];

    dialog.show(
      shownDialogCount === 0
        ? createTextWithMimicName("assimilated another form\n", mimicTarget)
        : createBitmapText("HOLD down SPACE to CHOOSE a form"),
    );
    shownDialogCount++;
  },
};
