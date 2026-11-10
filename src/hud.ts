import { Sprite } from "pixi.js";
import type { Player } from "./player";
import { getTileTexture } from "./room";

export class Hud {
  readonly view = new Sprite();

  constructor(private readonly player: Player) {}

  render(viewHeight: number) {
    const prop = this.player.getRememberedProp();
    this.view.visible = prop !== undefined;
    if (prop !== undefined) {
      this.view.texture = getTileTexture(prop.tile)!;
      this.view.setSize(32, 32);
    }
    this.view.position.set(0, viewHeight - 32);
  }
}
