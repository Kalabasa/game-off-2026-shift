import { Walker } from "./walker";

export abstract class Creature extends Walker {
  alive = true;

  abstract isTargetable(): boolean;

  abstract getDetectionTileRadius(): number;

  abstract isMoving(): boolean;

  abstract isMimicking(): boolean;

  abstract onShot(): void;
}
