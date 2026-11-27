import { TileTagName } from "../constants";
import { createBitmapText } from "../text";
import type { Scene } from ".";

let lastHasEggDecoy = false;

export const decoyScene: Scene = {
  update(room, dialog) {
    const hasEggDecoy = room.player.getEggs().has(TileTagName.EggDecoy);
    if (hasEggDecoy === lastHasEggDecoy) return;

    lastHasEggDecoy = hasEggDecoy;
    dialog.show(
      hasEggDecoy
        ? [
            {
              mode: "player",
              content: createBitmapText("i have acquired EXUVIA"),
            },
            { mode: "system", content: createBitmapText("[press X to MOLT]") },
          ]
        : { mode: "system", content: createBitmapText("[EXUVIA lost]") },
    );
  },
};
