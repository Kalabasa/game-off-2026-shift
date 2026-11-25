import { TileTagName } from "../constants";
import { createBitmapText } from "../text";
import type { Scene } from ".";

let lastHasEggCamo = false;

export const camoScene: Scene = {
  update(room, dialog) {
    const hasEggCamo = room.player.getEggs().has(TileTagName.EggCamo);
    if (hasEggCamo === lastHasEggCamo) return;

    lastHasEggCamo = hasEggCamo;
    //TODO
    dialog.show(createBitmapText(hasEggCamo ? "camo" : "nocamo"));
  },
};
