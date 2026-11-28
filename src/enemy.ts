import type { Sprite } from "pixi.js";
import { VISION, VISION_LIGHT } from "./colors";
import type { Creature } from "./creature";
import { Glow } from "./glow";
import type { Room } from "./room";
import { forEachVisibleCellPos } from "./vision";
import { Walker } from "./walker";

export const VIEW_TILE_RADIUS = 30;
export const VIEW_ANGLE = Math.PI * 0.2;
export const CIRCLE_TILE_RADIUS = 0.75;
const NEAR_TILE_RADIUS = 6;
const NEAR_EXPOSURE = 1.0;
const FAR_EXPOSURE = 1e-9;
const RECOGNIZE_TIME = 18;
export abstract class Enemy extends Walker {
  abstract readonly view: Sprite;
  readonly glow = new Glow(VISION_LIGHT, VISION, 64, 0.02);
  protected los: { x: number; y: number; exposure: number; fov: boolean }[] =
    [];
  protected faceAngle = 0;
  protected creatureDetectedTime = 0;
  protected readonly lastDetectedCreaturePositions = new Map<
    Creature,
    { x: number; y: number }
  >();
  protected detectedCreatures: Creature[] = [];
  protected nearestDetectedCreature: Creature | null = null;

  abstract render(room: Room): void;

  isProvidingVision() {
    return true;
  }

  isDetectingCreature() {
    return this.creatureDetectedTime > 0;
  }

  isCreatureRecognized(room: Room, creature: Creature) {
    return (
      this.creatureDetectedTime > RECOGNIZE_TIME &&
      creature.alive &&
      creature.isRecognizable(
        room,
        Math.hypot(creature.x - this.x, creature.y - this.y),
      )
    );
  }

  getDetectedCreatures() {
    return this.detectedCreatures.filter((creature) => creature.alive);
  }

  getFaceAngle() {
    return this.faceAngle;
  }

  getFov(): { x: number; y: number; exposure: number }[] {
    return this.los
      .filter(({ fov }) => fov)
      .map(({ x, y, exposure }) => ({ x, y, exposure }));
  }

  protected updateVision(room: Room) {
    this.renderLineOfSights(room);
    const detectedCreatures = room.creatures.filter((creature) =>
      this.detectsCreature(room, creature),
    );
    if (detectedCreatures.length) {
      const creature = detectedCreatures.reduce((a, b) =>
        Math.hypot(b.x - this.x, b.y - this.y) <
        Math.hypot(a.x - this.x, a.y - this.y)
          ? b
          : a,
      );
      this.creatureDetectedTime++;
      this.detectedCreatures = detectedCreatures;
      this.nearestDetectedCreature = creature;
      for (const detectedCreature of detectedCreatures) {
        this.lastDetectedCreaturePositions.set(detectedCreature, {
          x: detectedCreature.x,
          y: detectedCreature.y,
        });
      }
    } else if (!this.isAnyCreatureInVision(room)) {
      this.creatureDetectedTime = 0;
    }
  }

  protected isAnyCreatureInVision(room: Room) {
    return room.creatures.some(
      (creature) =>
        creature.alive && room.vision.isCreatureInVision(room, this, creature),
    );
  }

  isInLos(room: Room, x: number, y: number): boolean {
    const cellPos = getCellPosAt(room, x, y);
    return this.los.some((c) => c.x === cellPos.x && c.y === cellPos.y);
  }

  isInFov(room: Room, x: number, y: number): boolean {
    const cellPos = getCellPosAt(room, x, y);
    return this.getFov().some((c) => c.x === cellPos.x && c.y === cellPos.y);
  }

  private detectsCreature(room: Room, creature: Creature): boolean {
    if (!creature.alive || !creature.isTargetable()) return false;
    const detectionRadius = creature.getDetectionTileRadius() * room.tileSize;
    if (
      Math.hypot(creature.x - this.x, creature.y - this.y) > detectionRadius
    ) {
      return false;
    }

    return room.vision.isCreatureInVision(room, this, creature);
  }

  private renderLineOfSights(room: Room) {
    const s = room.tileSize;
    this.los = [];
    forEachVisibleCellPos(
      room,
      this.x,
      this.y,
      VIEW_TILE_RADIUS * s,
      ({ x, y }) => {
        const tileDx = (x - this.x) / s;
        const tileDy = (y - this.y) / s;
        const tileDist = Math.hypot(tileDx, tileDy);
        this.los.push({
          x,
          y,
          exposure: getExposure(tileDist),
          fov:
            tileDist <= CIRCLE_TILE_RADIUS || this.isInViewCone(tileDx, tileDy),
        });
      },
    );
  }

  private isInViewCone(tileDx: number, tileDy: number): boolean {
    if (
      tileDx * tileDx + tileDy * tileDy >=
      VIEW_TILE_RADIUS * VIEW_TILE_RADIUS
    ) {
      return false;
    }
    if (
      tileDx * Math.cos(this.faceAngle) + tileDy * Math.sin(this.faceAngle) <
      0
    ) {
      return false;
    }
    const offset = CIRCLE_TILE_RADIUS / Math.sin(VIEW_ANGLE / 2);
    const angle = Math.atan2(
      tileDy + Math.sin(this.faceAngle) * offset,
      tileDx + Math.cos(this.faceAngle) * offset,
    );
    return Math.abs(deltaAngle(this.faceAngle, angle)) <= VIEW_ANGLE / 2;
  }
}

export function getCellPosAt(room: Room, x: number, y: number) {
  const cellSize = room.field.cellSize;
  return {
    x: (Math.floor(x / cellSize) + 0.5) * cellSize,
    y: (Math.floor(y / cellSize) + 0.5) * cellSize,
  };
}

function getExposure(tileDist: number): number {
  if (tileDist <= NEAR_TILE_RADIUS) return NEAR_EXPOSURE;
  const t =
    (1 / tileDist - 1 / VIEW_TILE_RADIUS) /
    (1 / NEAR_TILE_RADIUS - 1 / VIEW_TILE_RADIUS);
  return FAR_EXPOSURE + (NEAR_EXPOSURE - FAR_EXPOSURE) * t;
}

export function deltaAngle(a: number, b: number): number {
  let delta = b - a;
  while (delta < -Math.PI) delta += Math.PI * 2;
  while (delta > Math.PI) delta -= Math.PI * 2;
  return delta;
}
