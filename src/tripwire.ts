import { Container, Sprite } from "pixi.js";
import { TileTagName } from "./constants";
import type { Entity } from "./entity";
import type { Player } from "./player";
import { findTileIdWithTag, getTileTexture, hasTileTag, type Room } from "./room";

export class Tripwires {
  readonly view = new Container();
  private readonly floorSprites = new Map<number, Sprite>();
  private disabled = new Set<number>();
  private active = false;

  constructor(room: Room) {
    for (let cy = 0; cy < room.rows; cy++) {
      for (let cx = 0; cx < room.cols; cx++) {
        if (!room.isTripwire(cx, cy)) continue;
        const floor = new Sprite({ texture: getTileTexture(findTileIdWithTag(TileTagName.Floor)), anchor: 0.5 });
        const center = room.getTileCenter(cx, cy);
        floor.position.set(center.x, center.y);
        floor.setSize(room.gridSize, room.gridSize);
        floor.visible = false;
        this.view.addChild(floor);
        this.floorSprites.set(cy * room.cols + cx, floor);
      }
    }
  }

  update(room: Room, player: Player) {
    this.disabled = findDisabledTripwires(room, player);
    const cx = Math.floor(player.x / room.gridSize);
    const cy = Math.floor(player.y / room.gridSize);
    const active = room.isTripwire(cx, cy) && !this.disabled.has(cy * room.cols + cx);
    if (active && !this.active) room.field.collapse(player.x, player.y);
    this.active = active;
  }

  render() {
    for (const [i, sprite] of this.floorSprites) {
      sprite.visible = this.disabled.has(i);
    }
  }
}

function findDisabledTripwires(room: Room, player: Player) {
  const disabled = new Set<number>();
  const entities: Entity[] = [...room.enemies];
  const mimicTarget = player.getMimicTarget();
  if (mimicTarget !== undefined && hasTileTag(mimicTarget, TileTagName.Suit)) entities.push(player);
  const s = room.gridSize;
  const queue: [number, number][] = [];
  for (const entity of entities) {
    const tx = Math.floor(entity.x / s);
    const ty = Math.floor(entity.y / s);
    for (let cy = ty - 1; cy <= ty + 1; cy++) {
      for (let cx = tx - 1; cx <= tx + 1; cx++) {
        const center = room.getTileCenter(cx, cy);
        if (Math.hypot(center.x - entity.x, center.y - entity.y) <= s) {
          queue.push([cx, cy]);
        }
      }
    }
  }
  while (queue.length) {
    const [cx, cy] = queue.pop()!;
    const i = cy * room.cols + cx;
    if (disabled.has(i) || !room.isTripwire(cx, cy)) continue;
    disabled.add(i);
    queue.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
  return disabled;
}
