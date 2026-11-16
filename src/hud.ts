import { Container, Graphics, Sprite } from "pixi.js";
import { Facing } from "./constants";
import { Input } from "./input";
import { getTileTexture } from "./room";

type Menu = {
  mimicMemory: readonly (number | undefined)[];
  isReplaceMenu: boolean;
  onSelect: (slot: number) => void;
};

export class Hud {
  readonly view = new Container();
  private readonly slotSprites = Array.from(
    { length: 8 },
    () => new Sprite({ anchor: 0.5 }),
  );
  private readonly selection = new Graphics();
  private menu: Menu | undefined;
  private selectedSlot: number | undefined;
  private menuDirectionPresses: Facing[] = [];

  constructor() {
    this.view.addChild(...this.slotSprites, this.selection);
  }

  openTransformMenu(
    x: number,
    y: number,
    mimicMemory: readonly (number | undefined)[],
    onSelect: (slot: number) => void,
  ) {
    this.openMenu(x, y, { mimicMemory, isReplaceMenu: false, onSelect });
  }

  openReplaceMenu(
    x: number,
    y: number,
    mimicMemory: readonly (number | undefined)[],
    onSelect: (slot: number) => void,
  ) {
    this.openMenu(x, y, { mimicMemory, isReplaceMenu: true, onSelect });
  }

  isMenuOpen() {
    return !!this.menu;
  }

  selectEmptySlot(mimicMemory: readonly (number | undefined)[]) {
    const emptySlots = [...mimicMemory.keys()].filter(
      (i) => mimicMemory[i] == null,
    );
    if (emptySlots.length === 0) return undefined;
    this.selectedSlot =
      emptySlots[Math.floor(Math.random() * emptySlots.length)];
    return this.selectedSlot;
  }

  update() {
    const menu = this.menu!;
    this.selectSlotByDirectionPress(menu);

    const isMenuDone = menu.isReplaceMenu
      ? Input.Mimic.isJustPressed && this.selectedSlot != null
      : !Input.Mimic.isPressed;
    if (!isMenuDone) return;

    this.menu = undefined;
    if (this.selectedSlot != null) menu.onSelect(this.selectedSlot);
  }

  render() {
    this.view.visible = this.isMenuOpen();
    if (!this.view.visible) return;

    const mimicTargets = this.menu!.mimicMemory;
    this.slotSprites.forEach((sprite, i) => {
      const mimicTarget = mimicTargets[i];
      sprite.visible = mimicTarget != null;
      if (mimicTarget != null) sprite.texture = getTileTexture(mimicTarget);
      const angle = (i * Math.PI) / 4;
      sprite.position.set(
        Math.round(Math.cos(angle) * 24),
        Math.round(Math.sin(angle) * 24),
      );
    });

    this.selection.clear();
    if (this.selectedSlot == null) return;
    const selected = this.slotSprites[this.selectedSlot];
    this.selection
      .rect(selected.x - 9, selected.y - 9, 18, 18)
      .stroke("#FFFFFF");
  }

  private openMenu(x: number, y: number, menu: Menu) {
    this.view.position.set(Math.round(x), Math.round(y));
    this.menu = menu;
    this.menuDirectionPresses = [];
  }

  private selectSlotByDirectionPress(menu: Menu) {
    const facing = Input.getFacingJustPressed();
    if (facing == null) return;

    this.menuDirectionPresses = [
      ...this.menuDirectionPresses.slice(-1),
      facing,
    ];
    const slot = getSlot(this.menuDirectionPresses);
    if (menu.mimicMemory[slot] != null) this.selectedSlot = slot;
  }
}

function getSlot(directionPresses: Facing[]): number {
  const last = directionPresses.at(-1)!;
  const previous = directionPresses[0];
  const turn = (previous - last + 4) % 4;

  if (turn === 1) {
    return last * 2 + 1;
  } else if (turn === 3) {
    return (last * 2 + 7) % 8;
  } else {
    return last * 2;
  }
}
