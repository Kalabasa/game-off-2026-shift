import { createBitmapText } from "../text";
import type { Scene } from ".";

let isPlayed = false;

export const awakeScene: Scene = {
  update(_room, dialog) {
    if (isPlayed) return;

    isPlayed = true;
    dialog.show(createBitmapText("i must get out of here"));
  },
};
