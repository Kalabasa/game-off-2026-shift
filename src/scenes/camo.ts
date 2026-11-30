import { TileTagName } from "../constants";
import { createBitmapText } from "../text";
import type { Scene } from ".";

let lastHasEggCamo = false;

export const camoScene: Scene = {
  update(room, dialog) {
    const hasEggCamo = room.player.getEggs().has(TileTagName.EggCamo);
    if (hasEggCamo === lastHasEggCamo) return;

    lastHasEggCamo = hasEggCamo;
    dialog.show(
      hasEggCamo
        ? [
            {
              mode: "player",
              content: createBitmapText("I have acquired IRIDOPHORE"),
            },
            {
              mode: "system",
              content: createBitmapText("[MORPHS are more convincing]"),
            },
          ]
        : { mode: "system", content: createBitmapText("[IRIDOPHORE lost]") },
    );
  },

  restoreSaveData(_data, player) {
    lastHasEggCamo = player.getEggs().has(TileTagName.EggCamo);
  },
};
