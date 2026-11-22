import { Container, Sprite } from "pixi.js";
import { createBitmapText } from "../text";
import { GUARD_SHEET, ICONS_SHEET } from "../guard";
import { createDiorama } from "./diorama";
import type { Scene } from ".";
import type { Room } from "../room";
import { getMimicProperties } from "../mimic";
import { TileTagName } from "../constants";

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

    const dioramas = [
      createDiorama([
        [{ tileId: 89, flipX: true, flipY: false }, null, null],
        [
          { tileId: 90, flipX: true, flipY: false },
          { tileId: 106, flipX: true, flipY: false },
          null,
        ],
        [{ tileId: 98, flipX: true, flipY: false }, null, null],
      ]),
      createDiorama([
        [{ tileId: 89, flipX: true, flipY: false }, null, null],
        [
          { tileId: 90, flipX: true, flipY: false },
          { tileId: 106, flipX: false, flipY: false },
          null,
        ],
        [{ tileId: 98, flipX: true, flipY: false }, null, null],
      ]),
      createDiorama([
        [
          { tileId: 49, flipX: false, flipY: false },
          { tileId: 49, flipX: false, flipY: false },
          { tileId: 49, flipX: false, flipY: false },
        ],
        [null, { tileId: 105, flipX: false, flipY: false }, null],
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
    const playerIndicators = [3, 2, 1];
    dioramas.forEach((diorama, i) => {
      const playerIndicator = new Sprite({
        texture: ICONS_SHEET.textures[`t${playerIndicators[i]}-0`],
        anchor: 0.5,
        position: { x: 1.5 * 16, y: 1.5 * 16 + 16 * 0.75 },
      });
      diorama.addChild(playerIndicator);

      const guard = new Sprite({
        texture:
          GUARD_SHEET.textures[
            iconNames[i] === "alert-0" ? "aim-east-0" : "idle-east-0"
          ],
        anchor: { x: 0.5, y: 0.67 },
      });
      guard.scale.x = -1;
      guard.position.set(2.5 * 16, 1.5 * 16);
      diorama.addChild(guard);

      diorama.x = i * (diorama.width + 24);
      dioramaRow.addChild(diorama);
      if (!iconNames[i]) return;

      const icon = new Sprite(ICONS_SHEET.textures[iconNames[i]]);
      icon.anchor.set(0.5);
      icon.position.set(guard.x, guard.y - 16);
      diorama.addChild(icon);
    });
    content.addChild(dioramaRow);

    const textBelow = createBitmapText(
      getMimicProperties(TileTagName.DeskChair).name.toUpperCase() +
        "S normally face the CONSOLES",
    );
    textBelow.anchor.set(0.5, 0);
    textBelow.position.set(
      dioramaRow.width / 2,
      dioramaRow.y + dioramaRow.height + 4,
    );
    content.addChild(textBelow);

    dialog.show(content);
  },
};
