import { Container } from "pixi.js";
import { runDelayed } from "../clock";
import { FPS } from "../constants";
import { RoomName } from "../room_name";
import { createBitmapText } from "../text";
import type { Scene } from ".";

let isPlayed = false;

export const roomBlockScene: Scene = {
  update(room, dialog) {
    const indicator = room.player.mimicEvaluation?.worldIndicator;
    if (isPlayed || !indicator?.room || indicator.type !== "block") return;

    isPlayed = true;
    runDelayed(0.5 * FPS, () => {
      const content = new Container();

      const textAbove = createBitmapText(
        "This morph seems out of place in this area",
      );
      textAbove.anchor.set(0.5);
      content.addChild(textAbove);

      const roomName = new RoomName();
      roomName.fit(room);
      roomName.render(indicator);
      const roomNameBounds = roomName.view.getLocalBounds();
      roomName.view.x = Math.round(
        -(roomNameBounds.minX + roomNameBounds.maxX) / 2,
      );
      roomName.view.y = 16;
      content.addChild(roomName.view);

      const textBelow = createBitmapText(
        "I need a different morph around here",
      );
      textBelow.anchor.set(0.5);
      textBelow.y = 32;
      content.addChild(textBelow);

      dialog.show({ mode: "player", content });
    });
  },
};
