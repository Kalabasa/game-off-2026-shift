import { Sprite } from "pixi.js";
import type { Player } from "./player";
import { getTileTexture } from "./room";

export class Hud {
  readonly view = new Sprite();

  constructor(private readonly player: Player) {}

  render(viewHeight: number) {
    const mimicTarget = this.player.getRememberedMimicTarget();
    this.view.visible = mimicTarget !== undefined;
    if (mimicTarget !== undefined) {
      this.view.texture = getTileTexture(mimicTarget.tile)!;
      this.view.setSize(32, 32);
    }
    this.view.position.set(0, viewHeight - 32);
  }
}
