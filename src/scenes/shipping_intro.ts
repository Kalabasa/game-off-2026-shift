import { createBitmapText } from "../text";
import type { Scene } from ".";

let isPlayed = false;

export const shippingIntroScene: Scene = {
  update(room, dialog) {
    if (
      isPlayed ||
      room.getRegionNameAt(room.player.x, room.player.y) !== "shipping_intro"
    ) {
      return;
    }

    isPlayed = true;
    dialog.show({
      mode: "player",
      content: createBitmapText("That FORKLIFT is my way out"),
    });
  },

  getSaveData() {
    return isPlayed;
  },

  restoreSaveData(data) {
    isPlayed = data ?? isPlayed;
  },
};
