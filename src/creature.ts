import type { Container } from "pixi.js";
import type { Room } from "./room";
import { Walker } from "./walker";

export abstract class Creature extends Walker {
  abstract readonly view: Container;
  alive = true;

  abstract isTargetable(): boolean;

  abstract getDetectionTileRadius(): number;

  abstract isMoving(): boolean;

  abstract onShot(room: Room): void;
}
