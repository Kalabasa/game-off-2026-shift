import { Graphics } from "pixi.js";
import { PLAYER } from "./colors";
import { Creature } from "./creature";
import type { Room } from "./room";

export class Decoy extends Creature {
  protected readonly dampenFactor = 0.4;
  protected readonly moveFactor = 0.7;
  protected readonly mass = 1;
  readonly radius = 6;
  readonly view = new Graphics().rect(-8, -8, 16, 16).fill(PLAYER);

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
