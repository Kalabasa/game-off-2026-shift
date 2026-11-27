import { createBitmapText } from "../text";
import type { Scene } from ".";

let isPlayed = false;

export const awakeScene: Scene = {
  update(_room, dialog) {
    if (isPlayed) return;

    isPlayed = true;
    dialog.show({
      mode: "player",
      content: createBitmapText("i need to find a WAY OUT"),
    });
  },
};
