import { Container, Sprite } from "pixi.js";
import { runDelayed } from "../clock";
import { FPS } from "../constants";
import { Preconditions } from "../preconditions";
import { getTileTexture } from "../room";
import { RoomName } from "../room_name";
import { createBitmapText } from "../text";
import type { Scene } from ".";

let isPlayed = false;

export const roomBlockScene: Scene = {
  update(room, dialog) {
    const indicator = room.player.mimicEvaluation?.worldIndicator;
    if (isPlayed || !indicator?.room || indicator.type !== "block") return;

    isPlayed = true;
    const mimicTarget = Preconditions.require(room.player.getMimicTarget());
    runDelayed(0.5 * FPS, () => {
      const content = new Container();

      const textAbove = createBitmapText(
        "This morph seems out of place in this area",
      );
      textAbove.anchor.set(0.5);
      content.addChild(textAbove);

      const tile = new Sprite({
        texture: getTileTexture(mimicTarget),
        anchor: { x: 0, y: 0.5 },
      });
      const roomName = new RoomName();
      roomName.fit(room);
      roomName.render(indicator);
      const roomNameBounds = roomName.view.getLocalBounds();
      const tileWithRoomNameWidth = tile.width + roomNameBounds.width;
      tile.position.set(Math.round(-tileWithRoomNameWidth / 2), 16);
      roomName.view.x = Math.round(
        tile.x + tile.width - roomNameBounds.minX,
      );
      roomName.view.y = 16;
      content.addChild(tile, roomName.view);

      const textBelow = createBitmapText(
        "I need a different morph around here",
      );
      textBelow.anchor.set(0.5);
      textBelow.y = 32;
      content.addChild(textBelow);

      dialog.show({ mode: "player", content });
    });
  },

  getSaveData() {
    return isPlayed;
  },

  restoreSaveData(data) {
    isPlayed = data ?? isPlayed;
  },
};
