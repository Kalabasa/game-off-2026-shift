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
            createBitmapText("[ability acquired ECHOLOCATION]"),
            createBitmapText("[MAP revealed]"),
          ]
        : createBitmapText("[ECHOLOCATION lost]"),
    );
  },
};
