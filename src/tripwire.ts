import type { Container } from "pixi.js";
import { TileTagName } from "./constants";
import type { Entity } from "./entity";
import type { Player } from "./player";
import { hasTileTag, type Room } from "./room";

export class Tripwires {
  private disabled = new Set<Container>();
  private active = false;

  constructor(private readonly sprites: Container[]) {}

  update(room: Room, player: Player) {
    this.disabled = findDisabledTripwires(room, player);
    const sprite = room.findFurnitureSprite(player.x, player.y);
    const active = !!sprite && room.isTripwire(player.x, player.y) && !this.disabled.has(sprite);
    if (active && !this.active) room.field.collapse(player.x, player.y);
    this.active = active;
  }

  render() {
    for (const sprite of this.sprites) {
      sprite.visible = !this.disabled.has(sprite);
    }
  }
}

function findDisabledTripwires(room: Room, player: Player) {
  const disabled = new Set<Container>();
  const entities: Entity[] = [...room.enemies];
  const mimicTarget = player.getMimicTarget();
  if (mimicTarget !== undefined && hasTileTag(mimicTarget, TileTagName.Suit)) entities.push(player);
  const s = room.tileSize;
  const queue: { x: number; y: number }[] = [];
  for (const entity of entities) {
    for (let tileDy = -1; tileDy <= 1; tileDy++) {
      for (let tileDx = -1; tileDx <= 1; tileDx++) {
        const center = room.getTileCenter(entity.x + tileDx * s, entity.y + tileDy * s);
        if (Math.hypot(center.x - entity.x, center.y - entity.y) <= s) {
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
