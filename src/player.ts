import { Container, Sprite } from "pixi.js";
import { EntityName, Facing, TileTagName } from "./constants";
import { debugOverlay } from "./debug";
import { Entity } from "./entity";
import { getEntityTexture } from "./ldtk";
import { consumeDirectionPress, consumePress, getDirection, isHeld, type Direction } from "./input";
import { calcDetectRadius, canMove } from "./mimic_rules";
import { Projectile } from "./projectile";
import { findTileIdWithFacing, getTileTexture, hasTileTag, type Room } from "./room";

export const PLAYER_SIZE = 10;
export const PLAYER_SPEED = 1.1;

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
    const directionPressed = consumeDirectionPress();
    if (directionPressed) this.lastMovedFacing = getFacing(directionPressed);
    if (consumePress("mimic")) {
      this.pressMimic();
    } else if (directionPressed && this.mimicTarget !== undefined) {
      this.mimicTarget = findTileIdWithFacing(this.mimicTarget, this.lastMovedFacing);
      if (hasTileTag(this.mimicTarget, TileTagName.Launcher) && this.cooldown === 0) {
        room.projectiles.push(new Projectile(this.x, this.y, this.lastMovedFacing));
        this.cooldown = 120;
      }
    }
    if (this.mimicTarget !== undefined && !canMove(this.mimicTarget)) return;
    const d = getDirection();
    this.move(room, d.x * PLAYER_SPEED, d.y * PLAYER_SPEED);
    if (!this.isMimicking()) this.eatMimicTarget(room, d.x * PLAYER_SPEED, d.y * PLAYER_SPEED);
  }

  render(room: Room) {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    this.body.visible = this.mimicTarget === undefined;
    this.mimicSprite.visible = this.mimicTarget !== undefined;
    if (this.mimicTarget !== undefined) {
      this.mimicSprite.texture = getTileTexture(this.mimicTarget);
      const radius = this.getDetectionRadius(room);
      debugOverlay.circle(this.x, this.y, radius * room.gridSize, {
        label: `detection radius ${radius}`,
        color: radius === 1 ? "#40FF40" : "#FF4040",
      });
    }
  }

  isMimicking() {
    return this.mimicTarget !== undefined;
  }

  getMimicTarget() {
    return this.mimicTarget;
  }

  getDetectionRadius(room: Room) {
    if (this.mimicTarget === undefined) return Infinity;
    return calcDetectRadius(
      room,
      Math.floor(this.x / room.gridSize),
      Math.floor(this.y / room.gridSize),
      this.mimicTarget,
    );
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

  protected override canWalk(room: Room, cx: number, cy: number): boolean {
    if (this.mimicTarget === undefined || !hasTileTag(this.mimicTarget, TileTagName.Rat)) {
      return super.canWalk(room, cx, cy);
    }
    if (room.hasTag(cx, cy, TileTagName.RatTunnel)) return true;
    if (room.hasTag(cx, cy, TileTagName.RatTunnelExit)) {
      return this.getCellsAt(room, this.x - this.width / 2, this.y - this.height / 2).some(
        (c) => (c.cx === cx && c.cy === cy) || room.hasTag(c.cx, c.cy, TileTagName.RatTunnel),
      );
    }
    return super.canWalk(room, cx, cy);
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
    if (isHeld("mimic")) return;
    this.radialMenuOpen = false;
    if (this.selectedSlot === undefined) return;
    this.mimicTarget = findTileIdWithFacing(this.mimicMemory[this.selectedSlot]!, this.lastMovedFacing);
    const center = room.getTileCenter(
      Math.floor(this.x / room.gridSize),
      Math.floor(this.y / room.gridSize),
    );
    this.x = center.x;
    this.y = center.y;
  }

  private updateReplaceMenu() {
    this.selectSlotByDirectionPress();
    if (!consumePress("mimic") || this.selectedSlot === undefined) return;
    this.mimicMemory[this.selectedSlot] = this.eatenMimicTarget;
    this.eatenMimicTarget = undefined;
  }

  private selectSlotByDirectionPress() {
    const direction = consumeDirectionPress();
    if (!direction) return;
    this.menuDirectionPresses = [...this.menuDirectionPresses.slice(-1), direction];
    const slot = getSlot(this.menuDirectionPresses);
    if (this.mimicMemory[slot] !== undefined) this.selectedSlot = slot;
  }

  private eatMimicTarget(room: Room, dx: number, dy: number) {
    if (dx === 0 && dy === 0) return;
    const cell = this.getCellsAt(room, this.x - this.width / 2 + dx, this.y - this.height / 2 + dy).find((c) =>
      room.isMimicTarget(c.cx, c.cy),
    );
    if (!cell) return;
    const mimicTarget = findTileIdWithFacing(room.getTileIdAt(cell.cx, cell.cy), room.getFacingAt(cell.cx, cell.cy));
    const isInMemory = this.mimicMemory.some(
      (t) => t !== undefined && findTileIdWithFacing(t, Facing.East) === findTileIdWithFacing(mimicTarget, Facing.East),
    );
    if (isInMemory) return;
    room.removeTile(cell.cx, cell.cy);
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
