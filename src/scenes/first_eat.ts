import { createBitmapText, createTextWithMimicName } from "../text";
import type { Scene } from ".";
import { getMimicProperties } from "../mimic";

let isPlayed = false;

export const firstEatScene: Scene = {
  update(room, dialog) {
    if (isPlayed) return;
    if (room.player.getEatenMimicTargets().size === 0) return;

    isPlayed = true;
    const mimicTarget = [...room.player.getEatenMimicTargets()][0];
    dialog.show([
      {
        mode: "player",
        content: createBitmapText(
          "Did i just eat a whole " +
            getMimicProperties(mimicTarget).name +
            "?\nI must be really hungry",
        ),
      },
      {
        mode: "player",
        content: createBitmapText("Wait.. This is not hunger.. This is power!"),
      },
      {
        mode: "player",
        content: createTextWithMimicName("I can now MORPH into ", mimicTarget),
      },
      { mode: "system", content: createBitmapText("[press SPACE to MORPH]") },
    ]);
  },

  getSaveData() {
    return isPlayed;
  },

  restoreSaveData(data) {
    isPlayed = data ?? isPlayed;
  },
};
