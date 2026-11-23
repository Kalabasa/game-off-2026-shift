import type { Container } from "pixi.js";
import { Sound } from "@pixi/sound";
import tripwireUrl from "../assets/tripwire.wav?url";
import tripwireOnUrl from "../assets/tripwire_on.wav?url";
import tripwireOffUrl from "../assets/tripwire_off.wav?url";
import { TileTagName } from "./constants";
import type { Walker } from "./walker";
import type { Player } from "./player";
import { hasTileTag, type Room } from "./room";

const TRIPWIRE_SOUND = Sound.from({ url: tripwireUrl, preload: true });
const TRIPWIRE_ON_SOUND = Sound.from({ url: tripwireOnUrl, preload: true });
const TRIPWIRE_OFF_SOUND = Sound.from({ url: tripwireOffUrl, preload: true });

export class Tripwires {
  private disabled: Set<Container> | null = null;
  private wasActive = false;

  constructor(private readonly sprites: Container[]) {}

  update(room: Room, player: Player) {
    const previousDisabled = this.disabled;
    this.disabled = findDisabledTripwires(room, player);
    if (previousDisabled) {
      const disabled = this.disabled;
      if ([...disabled].some((sprite) => !previousDisabled.has(sprite))) {
        TRIPWIRE_OFF_SOUND.play();
      }
      if ([...previousDisabled].some((sprite) => !disabled.has(sprite))) {
        TRIPWIRE_ON_SOUND.play();
      }
    }

    const sprite = room.findFurnitureSprite(player.x, player.y);
    const active = !!sprite && room.isTripwire(player.x, player.y) && !this.disabled.has(sprite);
    if (active) room.field.collapse(player.x, player.y);
    if (active && !this.wasActive) TRIPWIRE_SOUND.play();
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
    const { x, y } = queue.pop()!;
    const sprite = room.findFurnitureSprite(x, y);
    if (!sprite || disabled.has(sprite) || !room.isTripwire(x, y)) continue;
    disabled.add(sprite);
    queue.push({ x: x + s, y }, { x: x - s, y }, { x, y: y + s }, { x, y: y - s });
  }
  return disabled;
}
