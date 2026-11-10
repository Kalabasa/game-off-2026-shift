import { Graphics } from "pixi.js";
import type { Player } from "./player";
import { getTileColor } from "./room";

export class Hud {
  readonly view = new Graphics().rect(0, 0, 32, 32).fill("#FFFFFF");

  constructor(private readonly player: Player) {}

  render(viewHeight: number) {
    const prop = this.player.getRememberedProp();
    this.view.visible = prop !== undefined;
    if (prop !== undefined) this.view.tint = getTileColor(prop);
    this.view.position.set(0, viewHeight - 32);
  }
}
