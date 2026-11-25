import type { Container } from "pixi.js";
import { Preconditions } from "./preconditions";
import {
  TRIPWIRE_OFF_SOUND,
  TRIPWIRE_ON_SOUND,
  TRIPWIRE_SOUND,
  playSound,
} from "./sound";
import { TileTagName } from "./constants";
import type { Walker } from "./walker";
import type { Player } from "./player";
import { hasTileTag, type Room } from "./room";

export class Tripwires {
  private disabled: Set<Container> | null = null;
  private wasActive = false;

  constructor(private readonly sprites: Container[]) {}

  isEmpty() {
    return this.sprites.length === 0;
  }

  isActive() {
    return this.wasActive;
  }

  update(room: Room, player: Player) {
    const lastDisabled = this.disabled;
    this.disabled = findDisabledTripwires(room, player);
    if (lastDisabled) {
      const disabled = this.disabled;
      if ([...disabled].some((sprite) => !lastDisabled.has(sprite))) {
        playSound(TRIPWIRE_OFF_SOUND);
      }
      if ([...lastDisabled].some((sprite) => !disabled.has(sprite))) {
        playSound(TRIPWIRE_ON_SOUND);
      }
    }

    const sprite = room.findFurnitureSprite(player.x, player.y);
    const active = !!sprite && room.isTripwire(player.x, player.y) && !this.disabled.has(sprite);
    if (active) room.field.collapse([player]);
    if (active && !this.wasActive) playSound(TRIPWIRE_SOUND);
    this.wasActive = active;
  }

  render() {
    for (const sprite of this.sprites) {
      sprite.visible = !this.disabled?.has(sprite);
    }
  }
}

function findDisabledTripwires(room: Room, player: Player) {
  const disabled = new Set<Container>();
  const walkers: Walker[] = [...room.enemies];
  const mimicTarget = player.getMimicTarget();
  if (mimicTarget !== undefined && hasTileTag(mimicTarget, TileTagName.Suit)) walkers.push(player);
  const s = room.tileSize;
  const queue: { x: number; y: number }[] = [];
  for (const walker of walkers) {
    for (let tileDy = -1; tileDy <= 1; tileDy++) {
      for (let tileDx = -1; tileDx <= 1; tileDx++) {
        const center = room.getTilePos(walker.x + tileDx * s, walker.y + tileDy * s);
        if (Math.hypot(center.x - walker.x, center.y - walker.y) <= s) {
          queue.push(center);
        }
      }
    }
  }
  while (queue.length) {
    const { x, y } = Preconditions.require(queue.pop());
    const sprite = room.findFurnitureSprite(x, y);
    if (!sprite || disabled.has(sprite) || !room.isTripwire(x, y)) continue;
    disabled.add(sprite);
    queue.push({ x: x + s, y }, { x: x - s, y }, { x, y: y + s }, { x, y: y - s });
  }
  return disabled;
}
