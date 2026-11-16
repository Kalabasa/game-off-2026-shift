import { Container, Sprite } from "pixi.js";
import { EntityName, Facing, TileTagName } from "./constants";
import { debugOverlay } from "./debug";
import { Entity } from "./entity";
import { getEntityTexture } from "./ldtk";
import { Input, type Direction } from "./input";
import { calcDetectTileRadius, canMove } from "./mimic_rules";
import { Projectile } from "./projectile";
import { findTileIdWithFacing, getTileTexture, hasTileTag, type Room } from "./room";

export const PLAYER_SIZE = 10;
export const PLAYER_SPEED = 1.1;
const EAT_DURATION = 60;

export class Player extends Entity {
  readonly view = new Container();
  private readonly body = new Sprite({ texture: getEntityTexture(EntityName.Player), anchor: { x: 0.5, y: 0.75 } });
  private readonly mimicSprite = new Sprite({ anchor: 0.5 });

  constructor(x: number, y: number, mimicMemory: number[]) {
    super(x, y, PLAYER_SIZE, PLAYER_SIZE);
    this.view.addChild(this.body, this.mimicSprite);
    mimicMemory.forEach((tileId, i) => (this.mimicMemory[i] = tileId));
  }

  private readonly mimicMemory: (number | undefined)[] = new Array(8).fill(undefined);
  private selectedSlot: number | undefined;
  private eatenMimicTarget: number | undefined;
  private radialMenuOpen = false;
  private menuDirectionPresses: Direction[] = [];
  private mimicTarget: number | undefined;
  private cooldown = 0;
  private lastMovedFacing = Facing.East;
  private eating: { startX: number; startY: number; tileCenter: { x: number; y: number }; frames: number } | undefined;

  update(room: Room) {
    if (this.eatenMimicTarget !== undefined) {
      this.updateReplaceMenu();
      return;
    }
    if (this.radialMenuOpen) {
      this.updateTransformMenu(room);
      return;
    }
    if (this.cooldown > 0) this.cooldown--;
    const directionPressed = getDirectionJustPressed();
    const isTurned = directionPressed !== undefined && getFacing(directionPressed) !== this.lastMovedFacing;
    if (directionPressed) this.lastMovedFacing = getFacing(directionPressed);
    if (this.eating && (!Input.Eat.isPressed || isTurned)) this.stopEating();
    if ((Input.Eat.isJustPressed || (isTurned && Input.Eat.isPressed)) && !this.isMimicking()) this.startEating(room);
    if (this.eating) {
      this.updateEating(room);
      return;
    }
    if (Input.Mimic.isJustPressed) {
      this.pressMimic();
    } else if (directionPressed && this.mimicTarget !== undefined) {
      this.mimicTarget = findTileIdWithFacing(this.mimicTarget, this.lastMovedFacing);
      if (hasTileTag(this.mimicTarget, TileTagName.Launcher) && this.cooldown === 0) {
        room.projectiles.push(new Projectile(this.x, this.y, this.lastMovedFacing));
        this.cooldown = 120;
      }
    }
    if (this.mimicTarget !== undefined && !canMove(this.mimicTarget)) return;
    const d = Input.getDirection();
    this.move(room, d.x * PLAYER_SPEED, d.y * PLAYER_SPEED);
  }

  render(room: Room) {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    this.body.visible = this.mimicTarget === undefined;
    this.mimicSprite.visible = this.mimicTarget !== undefined;
    if (this.mimicTarget !== undefined) {
      this.mimicSprite.texture = getTileTexture(this.mimicTarget);
      const tileRadius = this.getDetectionTileRadius(room);
      debugOverlay.circle(this.x, this.y, tileRadius * room.tileSize, {
        label: `detection radius ${tileRadius}`,
        color: tileRadius === 1 ? "#40FF40" : "#FF4040",
      });
    }
  }

  isMimicking() {
    return this.mimicTarget !== undefined;
  }

  getMimicTarget() {
    return this.mimicTarget;
  }

  getDetectionTileRadius(room: Room) {
    if (this.mimicTarget === undefined) return Infinity;
    return calcDetectTileRadius(room, this.x, this.y, this.mimicTarget);
  }

  isRadialMenuOpen() {
    return this.radialMenuOpen || this.eatenMimicTarget !== undefined;
  }

  getMimicMemory() {
    return this.mimicMemory;
  }

  getSelectedSlot() {
    return this.selectedSlot;
  }

  protected override canWalk(room: Room, x: number, y: number): boolean {
    if (this.mimicTarget === undefined || !hasTileTag(this.mimicTarget, TileTagName.Foldable)) {
      return super.canWalk(room, x, y);
    }
    if (room.hasTag(x, y, TileTagName.Tunnel)) return true;
    if (room.hasTag(x, y, TileTagName.TunnelExit)) {
      return room
        .getTileCentersInRect(this.x - this.width / 2, this.y - this.height / 2, this.width, this.height)
        .some((c) => (c.x === x && c.y === y) || room.hasTag(c.x, c.y, TileTagName.Tunnel));
    }
    return super.canWalk(room, x, y);
  }

  private pressMimic() {
    if (this.isMimicking()) {
      this.stopMimic();
    } else if (this.mimicMemory.some((t) => t !== undefined)) {
      this.radialMenuOpen = true;
      this.menuDirectionPresses = [];
    }
  }

  private updateTransformMenu(room: Room) {
    this.selectSlotByDirectionPress();
    if (Input.Mimic.isPressed) return;
    this.radialMenuOpen = false;
    if (this.selectedSlot === undefined) return;
    this.mimicTarget = findTileIdWithFacing(this.mimicMemory[this.selectedSlot]!, this.lastMovedFacing);
    const center = room.getTileCenter(this.x, this.y);
    this.x = center.x;
    this.y = center.y;
  }

  private updateReplaceMenu() {
    this.selectSlotByDirectionPress();
    if (!Input.Mimic.isJustPressed || this.selectedSlot === undefined) return;
    this.mimicMemory[this.selectedSlot] = this.eatenMimicTarget;
    this.eatenMimicTarget = undefined;
  }

  private selectSlotByDirectionPress() {
    const direction = getDirectionJustPressed();
    if (!direction) return;
    this.menuDirectionPresses = [...this.menuDirectionPresses.slice(-1), direction];
    const slot = getSlot(this.menuDirectionPresses);
    if (this.mimicMemory[slot] !== undefined) this.selectedSlot = slot;
  }

  private startEating(room: Room) {
    const tileCenter = room.getTileCenterInFront(this.x, this.y, this.lastMovedFacing);
    if (!room.isMimicTarget(tileCenter.x, tileCenter.y)) return;
    this.eating = { startX: this.x, startY: this.y, tileCenter, frames: 0 };
  }

  private updateEating(room: Room) {
    const { startX, startY, tileCenter } = this.eating!;
    const progress = ++this.eating!.frames / EAT_DURATION;
    this.x = startX + (tileCenter.x - startX) * progress;
    this.y = startY + (tileCenter.y - startY) * progress;
    if (progress < 1) return;
    this.eating = undefined;
    this.eatMimicTarget(room, tileCenter);
  }

  private stopEating() {
    this.x = this.eating!.startX;
    this.y = this.eating!.startY;
    this.eating = undefined;
  }

  private eatMimicTarget(room: Room, tileCenter: { x: number; y: number }) {
    const mimicTarget = findTileIdWithFacing(room.getTileIdAt(tileCenter.x, tileCenter.y), room.getFacingAt(tileCenter.x, tileCenter.y));
    const isInMemory = this.mimicMemory.some(
      (t) => t !== undefined && findTileIdWithFacing(t, Facing.East) === findTileIdWithFacing(mimicTarget, Facing.East),
    );
    room.removeTile(tileCenter.x, tileCenter.y);
    if (isInMemory) return;
    const emptySlots = [...this.mimicMemory.keys()].filter((i) => this.mimicMemory[i] === undefined);
    if (emptySlots.length === 0) {
      this.eatenMimicTarget = mimicTarget;
      this.menuDirectionPresses = [];
      return;
    }
    this.selectedSlot = emptySlots[Math.floor(Math.random() * emptySlots.length)];
    this.mimicMemory[this.selectedSlot] = mimicTarget;
  }

  private stopMimic() {
    this.mimicTarget = undefined;
  }
}

function getFacing(direction: Direction): Facing {
  return { right: Facing.East, down: Facing.South, left: Facing.West, up: Facing.North }[direction];
}

function getSlot(directionPresses: Direction[]): number {
  const last = getFacing(directionPresses.at(-1)!);
  const previous = getFacing(directionPresses[0]);
  const turn = (previous - last + 4) % 4;
  if (turn === 1) return last * 2 + 1;
  if (turn === 3) return (last * 2 + 7) % 8;
  return last * 2;
}

function getDirectionJustPressed(): Direction | undefined {
  if (Input.Down.isJustPressed) return "down";
  if (Input.Up.isJustPressed) return "up";
  if (Input.Right.isJustPressed) return "right";
  if (Input.Left.isJustPressed) return "left";
  return undefined;
}
