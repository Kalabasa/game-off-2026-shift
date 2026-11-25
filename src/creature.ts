import type { Container } from "pixi.js";
import type { Room } from "./room";
import { Walker } from "./walker";

export abstract class Creature extends Walker {
  abstract readonly view: Container;
  alive = true;

  abstract isTargetable(): boolean;

  // detect = notice the creature/something, become suspicious
  abstract getDetectionTileRadius(): number;

  // recognize = know the creature, confirm suspicion
  abstract isRecognizable(room: Room, distance: number): boolean;

  abstract onShot(room: Room, fromX: number, fromY: number): void;
}
