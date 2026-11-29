import { AnimatedSprite, Container } from "pixi.js";
import { createBitmapText } from "../text";
import { ICONS_SHEET } from "../guard";
import { addAlertIcon, createDiorama } from "./diorama";
import type { Scene } from ".";
import type { Room } from "../room";
import { getMimicProperties } from "../mimic";
import { TileTagName } from "../constants";
import { getTagFrames } from "../animation";
import { Preconditions } from "../preconditions";

let playedRoom: Room | null = null;

export const blendingInScene: Scene = {
  update(room, dialog) {
    if (
      playedRoom === room ||
      room.getRegionNameAt(room.player.x, room.player.y) !== "blending_in"
    ) {
      return;
    }

    playedRoom = room;

    const playerIndicators = [3, 1, 0];
    const dioramas = [
      createDiorama([
        [{ tileId: 89, flipX: true, flipY: false }, null, null],
        [
          { tileId: 90, flipX: true, flipY: false },
          {
            tileId: 106,
            flipX: true,
            flipY: false,
            mimicTier: playerIndicators[0],
          },
          null,
        ],
        [{ tileId: 98, flipX: true, flipY: false }, null, null],
      ]),
      createDiorama([
        [{ tileId: 98, flipX: true, flipY: false }, null, null],
        [
          null,
          {
            tileId: 106,
            flipX: false,
            flipY: false,
            mimicTier: playerIndicators[1],
          },
          null,
        ],
        [null, null, null],
      ]),
      createDiorama([
        [
          { tileId: 49, flipX: false, flipY: false },
          { tileId: 49, flipX: false, flipY: false },
          { tileId: 49, flipX: false, flipY: false },
        ],
        [
          null,
          {
            tileId: 106,
            flipX: true,
            flipY: false,
            mimicTier: playerIndicators[2],
          },
          null,
        ],
        [
          { tileId: 33, flipX: false, flipY: false },
          { tileId: 33, flipX: false, flipY: false },
          { tileId: 33, flipX: false, flipY: false },
        ],
      ]),
    ];

    const content = new Container();
    const textAbove = createBitmapText("i must BLEND IN to avoid detection");
    content.addChild(textAbove);

    const dioramaRow = new Container();
    dioramaRow.y = textAbove.height + 4;
    const iconNames = [null, "sus-0", "alert-0"];
    dioramas.forEach((diorama, i) => {
      const playerIndicatorFrames = getTagFrames(
        ICONS_SHEET,
        `t${playerIndicators[i]}`,
      );
      Preconditions.require(playerIndicatorFrames.at(-1)).time = 500;
      const playerIndicator = new AnimatedSprite({
        textures: playerIndicatorFrames,
        anchor: 0.5,
        position: { x: 1.5 * 16, y: 1.5 * 16 + 16 * 0.75 },
      });
      playerIndicator.play();
      diorama.addChild(playerIndicator);

      diorama.x = i * (diorama.width + 24);
      dioramaRow.addChild(diorama);
      if (!iconNames[i]) return;

      addAlertIcon(
        diorama,
        ICONS_SHEET.textures[iconNames[i]],
        2.5 * 16,
        1.5 * 16,
      );
    });
    content.addChild(dioramaRow);

    textAbove.anchor.set(0.5, 0);
    textAbove.x = dioramaRow.width / 2;

    const textBelow = createBitmapText(
      "hmm, these " +
        getMimicProperties(TileTagName.DeskChair).name.toUpperCase() +
        "S like facing the CONSOLES..",
    );
    textBelow.anchor.set(0.5, 0);
    textBelow.position.set(
      dioramaRow.width / 2,
      dioramaRow.y + dioramaRow.height + 4,
    );
    content.addChild(textBelow);

    dialog.show({ mode: "player", content });
  },
};
