import { CanvasSource, Container, Sprite, Texture } from "pixi.js";
import mimicMenuSheetData from "../assets/generated/mimic_menu.json";
import mimicMenuSheetUrl from "../assets/generated/mimic_menu.png?url";
import { findFrameAt, getTagFrames, loadSpritesheet } from "./animation";
import { BLACK, PLAYER } from "./colors";
import { Facing, FPS, TileTagName } from "./constants";
import { Input } from "./input";
import { findTileIdWithFacing, getTileTexture, hasTileTag, Room } from "./room";

const MIMIC_MENU_SHEET = await loadSpritesheet(
  mimicMenuSheetUrl,
  mimicMenuSheetData,
);
const MIMIC_MENU_START_FRAMES = getTagFrames(MIMIC_MENU_SHEET, "start");
const outlinedTexturesByKey = new Map<string, Texture>();

type Menu = {
  body: Sprite;
  facing: Facing;
  mimicMemory: readonly (number | undefined)[];
  isReplaceMenu: boolean;
  onSelect: (slot: number) => void;
};

export class MimicMenu {
  readonly view = new Container();
  private readonly slotSprites = Array.from(
    { length: 8 },
    () => new Sprite({ anchor: 0.5 }),
  );
  private readonly ring = new Sprite({ anchor: 0.5 });
  private readonly bodyCopy = new Sprite();
  private menu: Menu | undefined;
  private selectedSlot: number | undefined;
  private menuFrames = 0;
  private readonly cursor = { x: 0, y: 0 };

  constructor() {
    this.view.addChild(this.ring, ...this.slotSprites, this.bodyCopy);
  }

  openTransformMenu(
    body: Sprite,
    facing: Facing,
    mimicMemory: readonly (number | undefined)[],
    onSelect: (slot: number) => void,
  ) {
    this.openMenu({
      body,
      facing,
      mimicMemory,
      isReplaceMenu: false,
      onSelect,
    });
  }

  openReplaceMenu(
    body: Sprite,
    facing: Facing,
    mimicMemory: readonly (number | undefined)[],
    onSelect: (slot: number) => void,
  ) {
    this.openMenu({
      body,
      facing,
      mimicMemory,
      isReplaceMenu: true,
      onSelect,
    });
  }

  isMenuOpen() {
    return !!this.menu;
  }

  getSelectedSlot() {
    return this.selectedSlot;
  }

  selectEmptySlot(mimicMemory: readonly (number | undefined)[]) {
    const emptySlot = findEmptySlot(mimicMemory);
    if (emptySlot == null) return undefined;
    this.selectedSlot = emptySlot;
    return this.selectedSlot;
  }

  update() {
    const menu = this.menu!;
    this.menuFrames++;
    this.moveCursorByDirectionPress();
    this.selectSlotByDirectionPress(menu);
    this.resetCursorWhenDirectionReleased();

    const isMenuDone = menu.isReplaceMenu
      ? (Input.Mimic.isJustPressed || Input.Confirm.isJustPressed) &&
        this.selectedSlot != null
      : !Input.Mimic.isPressed;
    if (!isMenuDone) return;

    this.menu = undefined;
    if (this.selectedSlot != null) menu.onSelect(this.selectedSlot);
  }

  render(room: Room) {
    this.view.visible = this.isMenuOpen();
    if (!this.view.visible) return;

    const { body, facing, mimicMemory: mimicTargets } = this.menu!;
    const bodyPosition = body.getGlobalPosition();
    const bodyCenterY = bodyPosition.y + (0.5 - body.anchor.y) * body.height;
    const { pxWid, pxHei } = room.level;
    this.view.position.set(
      Math.round(Math.min(Math.max(bodyPosition.x, 33), pxWid - 33)),
      Math.round(Math.min(Math.max(bodyCenterY, 33), pxHei - 33)),
    );

    this.bodyCopy.texture = body.texture;
    const { width, height } = body.texture.frame;
    this.bodyCopy.anchor.set(
      Math.round(body.anchor.x * width) / width,
      Math.round(body.anchor.y * height) / height,
    );
    this.bodyCopy.scale.x = body.scale.x;
    this.bodyCopy.position.set(0, bodyPosition.y - Math.round(bodyCenterY));

    const startFrame = findFrameAt(
      MIMIC_MENU_START_FRAMES,
      (this.menuFrames * 1000) / FPS,
    );
    this.ring.texture = startFrame
      ? startFrame.texture
      : this.selectedSlot == null
        ? MIMIC_MENU_START_FRAMES.at(-1)!.texture
        : MIMIC_MENU_SHEET.textures[`selected-${this.selectedSlot}`];

    const startDurationMs = MIMIC_MENU_START_FRAMES.reduce(
      (sum, { time }) => sum + time,
      0,
    );
    const revealedItemCount =
      this.menuFrames - startDurationMs * 0.5 * (FPS / 1000) + 1;
    this.slotSprites.forEach((sprite, i) => {
      const mimicTarget = mimicTargets[i];
      const itemIndex = mimicTargets
        .slice(0, i)
        .filter((target) => target != null).length;
      sprite.visible = mimicTarget != null && itemIndex < revealedItemCount;
      if (mimicTarget != null) {
        const tileId = findTileIdWithFacing(mimicTarget, facing);
        sprite.texture = getOutlinedTexture(
          getTileTexture(tileId),
          i === this.selectedSlot ? PLAYER : BLACK,
        );
        const isFlippedEast =
          facing === Facing.West &&
          hasTileTag(tileId, TileTagName.Facing + Facing[Facing.East]);
        sprite.scale.x = isFlippedEast ? -1 : 1;
      }
      const angle = (i * Math.PI) / 4;
      sprite.position.set(
        Math.round(Math.cos(angle) * 28),
        Math.round(Math.sin(angle) * 28),
      );
    });
  }

  private openMenu(menu: Menu) {
    this.menu = menu;
    this.menuFrames = 0;
    this.cursor.x = 0;
    this.cursor.y = 0;
  }

  private selectSlotByDirectionPress(menu: Menu) {
    if (Input.getFacingJustPressed() == null) return;

    const slot = getSlotAtAngle(this.cursor);
    const nearestSlot = findNearestFilledSlot(
      slot,
      menu.mimicMemory,
      this.selectedSlot,
    );
    if (nearestSlot != null) this.selectedSlot = nearestSlot;
  }

  private moveCursorByDirectionPress() {
    if (Input.Left.isJustPressed) this.moveCursorTowards(-1, 0);
    if (Input.Right.isJustPressed) this.moveCursorTowards(1, 0);
    if (Input.Up.isJustPressed) this.moveCursorTowards(0, -1);
    if (Input.Down.isJustPressed) this.moveCursorTowards(0, 1);
  }

  private moveCursorTowards(x: number, y: number) {
    this.cursor.x = lerp(this.cursor.x, x, 0.6);
    this.cursor.y = lerp(this.cursor.y, y, 0.6);

    const length = Math.hypot(this.cursor.x, this.cursor.y);
    this.cursor.x /= length;
    this.cursor.y /= length;
  }

  private resetCursorWhenDirectionReleased() {
    if (
      Input.Left.isPressed ||
      Input.Right.isPressed ||
      Input.Up.isPressed ||
      Input.Down.isPressed
    ) {
      return;
    }

    this.cursor.x = 0;
    this.cursor.y = 0;
  }
}

function getOutlinedTexture(texture: Texture, outlineColor: string) {
  const key = `${texture.uid}-${outlineColor}`;
  const outlinedTexture = outlinedTexturesByKey.get(key);
  if (outlinedTexture) return outlinedTexture;

  const { source, frame } = texture;
  const canvas = new OffscreenCanvas(frame.width + 2, frame.height + 2);
  const context = canvas.getContext("2d")!;
  const drawTextureAt = (x: number, y: number) =>
    context.drawImage(
      source.resource as CanvasImageSource,
      frame.x,
      frame.y,
      frame.width,
      frame.height,
      x,
      y,
      frame.width,
      frame.height,
    );

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      drawTextureAt(1 + dx, 1 + dy);
    }
  }
  context.globalCompositeOperation = "source-in";
  context.fillStyle = outlineColor;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = "source-over";
  drawTextureAt(1, 1);

  const newOutlinedTexture = new Texture({
    source: new CanvasSource({ resource: canvas, scaleMode: "nearest" }),
  });
  outlinedTexturesByKey.set(key, newOutlinedTexture);
  return newOutlinedTexture;
}

export function findEmptySlot(mimicMemory: readonly (number | undefined)[]) {
  return [4, 0, 6, 2, 5, 7, 3, 1].find((i) => mimicMemory[i] == null);
}

function findNearestFilledSlot(
  slot: number,
  mimicMemory: readonly (number | undefined)[],
  selectedSlot: number | undefined,
): number | undefined {
  if (mimicMemory[slot] != null) return slot;

  for (const slotDist of [1, 2]) {
    const filledSlots = [slot + slotDist, slot - slotDist]
      .map((neighbor) => (neighbor + 8) % 8)
      .filter((neighbor) => mimicMemory[neighbor] != null);
    if (filledSlots.length === 0) continue;

    if (selectedSlot == null) return filledSlots[0];
    return filledSlots.sort(
      (a, b) => getSlotDist(b, selectedSlot) - getSlotDist(a, selectedSlot),
    )[0];
  }
  return undefined;
}

function getSlotDist(a: number, b: number) {
  const slotDist = Math.abs(a - b);
  return Math.min(slotDist, 8 - slotDist);
}

function getSlotAtAngle(point: { x: number; y: number }) {
  // slot index is arranged in increasing angle
  const angle = Math.atan2(point.y, point.x);
  return (Math.round(angle / (Math.PI / 4)) + 8) % 8;
}

function lerp(from: number, to: number, t: number) {
  return from + (to - from) * t;
}
