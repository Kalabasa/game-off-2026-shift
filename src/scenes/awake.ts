import { createBitmapText } from "../text";
import type { Scene } from ".";

let isPlayed = false;

export const awakeScene: Scene = {
  update(_room, dialog) {
    if (isPlayed) return;

    isPlayed = true;
    dialog.show({
      mode: "player",
      content: createBitmapText("I need to find a WAY OUT before they find me"),
    });
  },

  getSaveData() {
    return isPlayed;
  },

  restoreSaveData(data) {
    isPlayed = data ?? isPlayed;
  },
};
