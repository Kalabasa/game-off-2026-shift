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
import type { Creature } from "./creature";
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

  getSprites(): readonly Container[] {
    return this.sprites;
  }

  update(room: Room, player: Player) {
    const lastDisabled = this.disabled;
    this.disabled = findDisabledTripwires(room, player);
    if (lastDisabled) {
      const disabled = this.disabled;
      const turnedOffSprites = [...disabled].filter(
        (sprite) => !lastDisabled.has(sprite),
      );
      if (turnedOffSprites.length) playSound(TRIPWIRE_OFF_SOUND);
      for (const sprite of turnedOffSprites) addLineParticles(room, sprite, 0);

      const turnedOnSprites = [...lastDisabled].filter(
        (sprite) => !disabled.has(sprite),
      );
      if (turnedOnSprites.length) playSound(TRIPWIRE_ON_SOUND);
      for (const sprite of turnedOnSprites) addLineParticles(room, sprite, 0.3);
    }

    const triggeringCreatures: Creature[] = [];
    for (const creature of room.creatures) {
      const sprite = room.findFurnitureSprite(creature.x, creature.y);
      if (
        sprite &&
        room.isTripwire(creature.x, creature.y) &&
        !this.disabled.has(sprite)
      ) {
        triggeringCreatures.push(creature);
      }
    }
    const active = triggeringCreatures.length > 0;
    if (active) room.field.collapse(triggeringCreatures);
    for (const creature of triggeringCreatures) {
      const tilePos = room.getTilePos(creature.x, creature.y);
      const angle = Math.random() * Math.PI * 2;
      room.particles.addTripwireParticles(
        tilePos.x,
        tilePos.y,
        1 * Math.cos(angle),
        1 * Math.sin(angle),
      );
    }
    if (active && !this.wasActive) playSound(TRIPWIRE_SOUND);
    this.wasActive = active;
  }

  render() {
    for (const sprite of this.sprites) {
      sprite.visible = !this.disabled?.has(sprite);
    }
  }
}

function addLineParticles(room: Room, sprite: Container, spread: number) {
  if (!room.hasFacingAt(sprite.x, sprite.y)) return;
  const angle = (room.getFacingAt(sprite.x, sprite.y) * Math.PI) / 2;
  const dirX = Math.round(Math.cos(angle));
  const dirY = Math.round(Math.sin(angle));
  for (let d = -room.tileSize / 2; d < room.tileSize / 2; d++) {
    room.particles.addTripwireParticles(
      sprite.x + dirX * d - Math.random(),
      sprite.y + dirY * d - Math.random(),
      0.2 * dirX + (Math.random() * 2 - 1) * spread,
      0.2 * dirY + (Math.random() * 2 - 1) * spread,
    );
  }
}

function findDisabledTripwires(room: Room, player: Player) {
  const disabled = new Set<Container>();
  const walkers: Walker[] = [...room.enemies];
  const mimicTarget = player.getMimicTarget();
  if (mimicTarget !== undefined && hasTileTag(mimicTarget, TileTagName.Suit))
    walkers.push(player);
  const s = room.tileSize;
  const queue: { x: number; y: number }[] = [];
  for (const walker of walkers) {
    for (let tileDy = -1; tileDy <= 1; tileDy++) {
      for (let tileDx = -1; tileDx <= 1; tileDx++) {
        const center = room.getTilePos(
          walker.x + tileDx * s,
          walker.y + tileDy * s,
        );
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
    queue.push(
      { x: x + s, y },
      { x: x - s, y },
      { x, y: y + s },
      { x, y: y - s },
    );
  }
  return disabled;
}
