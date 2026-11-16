import { Container, Graphics, Sprite } from "pixi.js";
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
  }

  private selectSlotByDirectionPress(menu: Menu) {
    if (Input.getFacingJustPressed() == null) return;

    const slot = getSlotInDirection();
    if (slot == null) return;

    const nearestSlot = findNearestFilledSlot(slot, menu.mimicMemory);
    if (nearestSlot != null) this.selectedSlot = nearestSlot;
  }
}

function findNearestFilledSlot(
  slot: number,
  mimicMemory: readonly (number | undefined)[],
): number | undefined {
  for (const slotOffset of [0, 1, -1, 2, -2]) {
    const neighbor = (slot + slotOffset + 8) % 8;
    if (mimicMemory[neighbor] != null) return neighbor;
  }
  return undefined;
}

function getSlotInDirection(): number | undefined {
  const { x, y } = Input.getDirection();
  if (!x && !y) return undefined;

  // slot index is arranged in increasing angle
  const angle = Math.atan2(y, x);
  return (Math.round(angle / (Math.PI / 4)) + 8) % 8;
}
