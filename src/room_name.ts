import { AnimatedSprite, Container, Texture } from "pixi.js";
import { getTagFrames, getTagRepeat } from "./animation";
import { RED, WHITE } from "./colors";
import { LevelFieldName } from "./constants";
import type { MimicIndicator } from "./mimic";
import { MIMIC_OVERLAY_SHEET, getIndicatorIcon } from "./mimic_overlay";
import { Preconditions } from "./preconditions";
import type { Room } from "./room";
import { createBitmapText } from "./text";

export class RoomName {
  readonly view = new Container();
  private readonly text = createBitmapText("");
  private readonly icon = new AnimatedSprite({
    textures: [Texture.EMPTY],
    anchor: 0.5,
  });
  private shownIconName: string | undefined;

  constructor() {
    this.text.anchor.set(0, 0.5);
    this.icon.visible = false;
    this.view.addChild(this.text, this.icon);
  }

  fit(room: Room) {
    this.text.text = Preconditions.require(
      room.level.fieldInstances.find(
        (f) => f.__identifier === LevelFieldName.Name,
      ),
    ).__value as string;
    this.icon.x = this.text.width;
  }

  render(indicator: MimicIndicator | undefined) {
    this.text.tint = indicator?.type === "block" ? RED : WHITE;

    const iconName = indicator && getIndicatorIcon(indicator);
    if (iconName === this.shownIconName) return;

    this.shownIconName = iconName;
    this.icon.visible = !!iconName;
    if (iconName) {
      this.icon.y = indicator.type === "block" ? -this.text.height / 2 : 0;
      this.icon.textures = getTagFrames(MIMIC_OVERLAY_SHEET, iconName, "overlay");
      this.icon.loop = getTagRepeat(MIMIC_OVERLAY_SHEET, iconName) == null;
      this.icon.play();
    } else {
      this.icon.stop();
    }
  }
}
