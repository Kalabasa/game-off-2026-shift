import { Container, Graphics, Sprite } from "pixi.js";
import type { Player } from "./player";
import { getTileTexture } from "./room";

export class Hud {
  readonly view = new Container();
  private readonly slotSprites = Array.from({ length: 8 }, () => new Sprite({ anchor: 0.5 }));
  private readonly selection = new Graphics();

  constructor(private readonly player: Player) {
    this.view.addChild(...this.slotSprites, this.selection);
  }

  render() {
    this.view.visible = this.player.isRadialMenuOpen();
    if (!this.view.visible) return;
    this.view.position.set(Math.round(this.player.x), Math.round(this.player.y));
    const mimicTargets = this.player.getMimicMemory();
    this.slotSprites.forEach((sprite, i) => {
      const mimicTarget = mimicTargets[i];
      sprite.visible = mimicTarget !== undefined;
      if (mimicTarget !== undefined) sprite.texture = getTileTexture(mimicTarget);
      const angle = (i * Math.PI) / 4;
      sprite.position.set(Math.round(Math.cos(angle) * 24), Math.round(Math.sin(angle) * 24));
    });
    this.selection.clear();
    const selectedSlot = this.player.getSelectedSlot();
    if (selectedSlot === undefined) return;
    const selected = this.slotSprites[selectedSlot];
    this.selection.rect(selected.x - 9, selected.y - 9, 18, 18).stroke("#FFFFFF");
  }
}
