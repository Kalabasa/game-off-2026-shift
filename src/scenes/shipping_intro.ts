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
      content: createBitmapText("that FORKLIFT and TRUCK is my way out"),
    });
  },
};
