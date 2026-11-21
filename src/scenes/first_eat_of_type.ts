import { createBitmapText } from "../text";
import type { Scene } from ".";

let seenMimicTargetCount = 0;

export const firstEatOfTypeScene: Scene = {
  update(room, dialog) {
    const eatenMimicTargetCount = room.player.getEatenMimicTargets().size;
    if (eatenMimicTargetCount === seenMimicTargetCount) return;

    const isFirstOrSecondEat = seenMimicTargetCount < 2;
    seenMimicTargetCount = eatenMimicTargetCount;
    if (isFirstOrSecondEat) return;

    dialog.show(createBitmapText("First eat of type"));
  },
};
