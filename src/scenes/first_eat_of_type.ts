import { createBitmapText } from "../text";
import type { Scene } from ".";
import { getMimicProperties } from "../mimic";

let seenMimicTargetCount = 0;

export const firstEatOfTypeScene: Scene = {
  update(room, dialog) {
    const eatenMimicTargetCount = room.player.getEatenMimicTargets().size;
    if (eatenMimicTargetCount === seenMimicTargetCount) return;

    const isFirstOrSecondEat = seenMimicTargetCount < 2;
    seenMimicTargetCount = eatenMimicTargetCount;
    if (isFirstOrSecondEat) return;

    const mimicName = getMimicProperties(
      [...room.player.getEatenMimicTargets()].at(-1)!,
    ).name.toUpperCase();

    dialog.show(createBitmapText("memorized " + mimicName));
  },
};
