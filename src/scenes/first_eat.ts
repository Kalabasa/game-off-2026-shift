import { createTextWithMimicName } from "../text";
import type { Scene } from ".";

let isPlayed = false;

export const firstEatScene: Scene = {
  update(room, dialog) {
    if (isPlayed) return;
    if (room.player.getEatenMimicTargets().size === 0) return;

    isPlayed = true;
    const mimicTarget = [...room.player.getEatenMimicTargets()][0];
    dialog.show([
      createTextWithMimicName("i have assimilated the ", mimicTarget),
      createTextWithMimicName("press SPACE to MORPH into ", mimicTarget),
    ]);
  },
};
