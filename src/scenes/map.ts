import { TileTagName } from "../constants";
import { createBitmapText } from "../text";
import type { Scene } from ".";

let lastHasEggMap = false;

export const mapScene: Scene = {
  update(room, dialog) {
    const hasEggMap = room.player.getEggs().has(TileTagName.EggMap);
    if (hasEggMap === lastHasEggMap) return;

    lastHasEggMap = hasEggMap;
    dialog.show(
      hasEggMap
        ? [
            {
              mode: "player",
              content: createBitmapText("I have acquired ECHOLOCATION"),
            },
            { mode: "system", content: createBitmapText("[MAP revealed]") },
          ]
        : { mode: "system", content: createBitmapText("[ECHOLOCATION lost]") },
    );
  },

  restoreSaveData(_data, player) {
    lastHasEggMap = player.getEggs().has(TileTagName.EggMap);
  },
};
