import { Container, Sprite, Texture } from "pixi.js";
import { BLACK } from "./colors";
import { getMimicProperties } from "./mimic";
import { Room } from "./room";
import { RoomName } from "./room_name";

export const HUD_STRIP_HEIGHT = 24;

export class HudStrip {
  readonly view = new Container();
  private readonly background = new Sprite({
    texture: Texture.WHITE,
    tint: BLACK,
  });
  private readonly roomName = new RoomName();

  constructor() {
    this.roomName.view.position.set(4, HUD_STRIP_HEIGHT / 2);
    this.view.addChild(this.background, this.roomName.view);
  }

  fit(room: Room) {
    this.background.setSize(room.level.pxWid, HUD_STRIP_HEIGHT);
    this.roomName.fit(room);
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
    this.roomName.render(roomIndicator);
  }
}
