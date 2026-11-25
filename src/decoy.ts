import { Assets, Sprite, type Texture } from "pixi.js";
import decoyUrl from "../assets/decoy.png?url";
import { Creature } from "./creature";
import type { Room } from "./room";

const DECOY_TEXTURE = await Assets.load<Texture>({
  src: decoyUrl,
  data: { scaleMode: "nearest" },
});

export class Decoy extends Creature {
  protected readonly dampenFactor = 0.8;
  protected readonly moveFactor = 0.7;
  protected readonly mass = 0.1;
  readonly radius = 4;
  readonly view = new Sprite({
    texture: DECOY_TEXTURE,
    anchor: { x: 0.5, y: 0.67 },
  });

  override update(room: Room) {
    super.update(room);
    this.view.position.set(Math.round(this.x), Math.round(this.y));
  }

  isTargetable() {
    return true;
  }

  getDetectionTileRadius() {
    return 24;
  }

  isRecognizable() {
    return true;
  }

  onShot(room: Room) {
    this.alive = false;
    room.field.clearAt(this.x, this.y);
    room.removeCreature(this);
  }
}
