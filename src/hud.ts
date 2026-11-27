import { Container, Sprite, Texture } from "pixi.js";
import { findRepeatedFrameAt, getTagFrames, getTagRepeat } from "./animation";
import { BLACK, RED, WHITE } from "./colors";
import { LevelFieldName } from "./constants";
import { getMimicProperties } from "./mimic";
import { MIMIC_OVERLAY_SHEET, getIndicatorIcon } from "./mimic_overlay";
import { Preconditions } from "./preconditions";
import { Room } from "./room";
import { createBitmapText } from "./text";

export const HUD_STRIP_HEIGHT = 24;

export class HudStrip {
  readonly view = new Container();
  private readonly background = new Sprite({
    texture: Texture.WHITE,
    tint: BLACK,
  });
  private readonly roomNameText = createBitmapText("");
  private readonly roomNameIcon = new Sprite({
    anchor: { x: 0, y: 0.5 },
    y: HUD_STRIP_HEIGHT / 2,
  });
  private shownRoomNameIconName: string | undefined;
  private roomNameIconStartMs = 0;

  constructor() {
    this.roomNameText.anchor.set(0, 0.5);
    this.roomNameText.position.set(4, HUD_STRIP_HEIGHT / 2);
    this.view.addChild(
      this.background,
      this.roomNameText,
      this.roomNameIcon,
    );
  }

  fit(room: Room) {
    this.background.setSize(room.level.pxWid, HUD_STRIP_HEIGHT);
    this.roomNameText.text = Preconditions.require(
      room.level.fieldInstances.find(
        (f) => f.__identifier === LevelFieldName.Name,
      ),
    ).__value as string;
  }

  render(room: Room) {
    const { player } = room;
    const mimicTarget = player.getMimicTarget();
    const roomNameIndicator =
      !player.won && mimicTarget != null
        ? getMimicProperties(mimicTarget).evaluate(room, undefined, undefined)
            .worldIndicator
        : undefined;
    const roomIndicator = roomNameIndicator?.room
      ? roomNameIndicator
      : undefined;
    this.roomNameText.tint = roomIndicator?.type === "block" ? RED : WHITE;

    const roomNameIconName = roomIndicator && getIndicatorIcon(roomIndicator);
    if (roomNameIconName !== this.shownRoomNameIconName) {
      this.shownRoomNameIconName = roomNameIconName;
      this.roomNameIconStartMs = performance.now();
    }
    this.roomNameIcon.visible = !!roomNameIconName;
    if (roomNameIconName) {
      const frames = getTagFrames(
        MIMIC_OVERLAY_SHEET,
        roomNameIconName,
        "overlay",
      );
      this.roomNameIcon.texture = (
        findRepeatedFrameAt(
          frames,
          getTagRepeat(MIMIC_OVERLAY_SHEET, roomNameIconName),
          performance.now() - this.roomNameIconStartMs,
        ) ?? Preconditions.require(frames.at(-1))
      ).texture;

      const roomNameTextRight = this.roomNameText.x + this.roomNameText.width;
      this.roomNameIcon.anchor.set(0.5, 0.5);
      this.roomNameIcon.position.set(roomNameTextRight, HUD_STRIP_HEIGHT / 2);
    }
  }
}
