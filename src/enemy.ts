import { Mrpas } from "mrpas";
import type { Sprite } from "pixi.js";
import { DARK_RED, RED, VISION, VISION_LIGHT } from "./colors";
import type { Creature } from "./creature";
import { Glow } from "./glow";
import type { Room } from "./room";
import { forEachVisibleCellPos } from "./vision";
import { Walker } from "./walker";

export const VIEW_ANGLE = Math.PI * 0.2;
export const CIRCLE_TILE_RADIUS = 0.75;
const NEAR_TILE_RADIUS = 8;
const FAR_TILE_RADIUS = 30;
const NEAR_EXPOSURE = 1.0;
const FAR_EXPOSURE = 1e-18;
export abstract class Enemy extends Walker {
  abstract readonly view: Sprite;
  readonly glow = new Glow(RED, DARK_RED, 128, 0.5);
  protected los: { x: number; y: number }[] = [];
  private losKey: string | null = null;
  private fov: { x: number; y: number; exposure: number }[] = [];
  private fovKey: string | null = null;
  protected faceAngle = 0;
  protected recognitionProgress = 0;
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
    return this.recognitionProgress > 0;
  }

  isCreatureRecognized(room: Room, creature: Creature) {
    return (
      this.recognitionProgress >= 1 &&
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
    return this.fov;
  }

  override onTileChange() {
    this.losKey = null;
    this.fovKey = null;
  }

  protected updateVision(room: Room) {
    this.renderLineOfSights(room);
    const detectedCreatures = room.creatures.filter((creature) =>
      this.detectsCreature(room, creature),
    );
    if (detectedCreatures.length) {
      const { creature, distance } = detectedCreatures
        .map((creature) => ({
          creature,
          distance: Math.hypot(creature.x - this.x, creature.y - this.y),
        }))
        .reduce((a, b) => (b.distance < a.distance ? b : a));

      if (creature.isRecognizable(room, distance)) {
        this.recognitionProgress += 0.04;
      }

      const detectionDepth =
        creature.getDetectionTileRadius() - distance / room.tileSize;
      this.recognitionProgress += 0.002 + 0.003 * detectionDepth;

      this.detectedCreatures = detectedCreatures;
      this.nearestDetectedCreature = creature;
      for (const detectedCreature of detectedCreatures) {
        this.lastDetectedCreaturePositions.set(detectedCreature, {
          x: detectedCreature.x,
          y: detectedCreature.y,
        });
      }
    } else if (this.recognitionProgress < 1) {
      this.recognitionProgress = Math.max(0, this.recognitionProgress - 0.004);
    } else if (!this.isAnyCreatureInVision(room)) {
      this.recognitionProgress = 0;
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

  protected clearVision() {
    this.los = [];
    this.losKey = null;
    this.fov = [];
    this.fovKey = null;
  }

  private renderLineOfSights(room: Room) {
    const s = room.tileSize;
    const cellSize = room.field.cellSize;
    const originCellPos = getCellPosAt(room, this.x, this.y);

    const losKey = `${originCellPos.x},${originCellPos.y}`;
    if (losKey !== this.losKey) {
      this.losKey = losKey;
      this.los = [];
      forEachVisibleCellPos(room, this.x, this.y, Infinity, (cellPos) =>
        this.los.push(cellPos),
      );
    }

    const faceAngleStep = Math.round(this.faceAngle / (Math.PI / 90));
    const faceAngle = (faceAngleStep * Math.PI) / 90;
    const direction = { x: Math.cos(faceAngle), y: Math.sin(faceAngle) };
    const apexOffset = (CIRCLE_TILE_RADIUS / Math.sin(VIEW_ANGLE / 2)) * s;
    const apexCellPos = getCellPosAt(
      room,
      this.x - direction.x * apexOffset,
      this.y - direction.y * apexOffset,
    );

    const fovKey = `${apexCellPos.x},${apexCellPos.y},${faceAngleStep}`;
    if (fovKey === this.fovKey) return;
    this.fovKey = fovKey;

    const originPos = {
      x: apexCellPos.x + direction.x * apexOffset,
      y: apexCellPos.y + direction.y * apexOffset,
    };
    const getTileDist = ({ x, y }: { x: number; y: number }) =>
      Math.hypot(x - originPos.x, y - originPos.y) / s;
    const fovCellPositions = this.los.filter(
      (cellPos) => getTileDist(cellPos) <= CIRCLE_TILE_RADIUS,
    );
    const padding = Math.ceil(apexOffset / cellSize);
    const getPaddedCellPos = (cx: number, cy: number) => ({
      x: (cx - padding + 0.5) * cellSize,
      y: (cy - padding + 0.5) * cellSize,
    });
    const isBehindStartLine = (cellPos: { x: number; y: number }) =>
      (cellPos.x - originPos.x) * direction.x +
        (cellPos.y - originPos.y) * direction.y <
      0;
    const isTransparentRoomCell = (cellPos: { x: number; y: number }) =>
      cellPos.x >= 0 &&
      cellPos.y >= 0 &&
      cellPos.x < room.level.pxWid &&
      cellPos.y < room.level.pxHei &&
      room.isTransparent(cellPos.x, cellPos.y);

    const mrpas = new Mrpas(
      room.level.pxWid / cellSize + padding * 2,
      room.level.pxHei / cellSize + padding * 2,
      (cx, cy) => {
        const cellPos = getPaddedCellPos(cx, cy);
        return isBehindStartLine(cellPos) || isTransparentRoomCell(cellPos);
      },
    );
    mrpas.compute(
      Math.floor(apexCellPos.x / cellSize) + padding,
      Math.floor(apexCellPos.y / cellSize) + padding,
      Infinity,
      (cx, cy) => {
        const cellPos = getPaddedCellPos(cx, cy);
        if (!isTransparentRoomCell(cellPos) || isBehindStartLine(cellPos)) {
          return;
        }

        const angle = Math.atan2(
          cellPos.y - apexCellPos.y,
          cellPos.x - apexCellPos.x,
        );
        if (Math.abs(deltaAngle(faceAngle, angle)) > VIEW_ANGLE / 2) return;

        if (getTileDist(cellPos) <= CIRCLE_TILE_RADIUS) return;

        fovCellPositions.push(cellPos);
      },
    );

    this.fov = fovCellPositions.map((cellPos) => ({
      ...cellPos,
      exposure: getExposure(getTileDist(cellPos)),
    }));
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
    (1 / tileDist - 1 / FAR_TILE_RADIUS) /
    (1 / NEAR_TILE_RADIUS - 1 / FAR_TILE_RADIUS);
  return FAR_EXPOSURE + (NEAR_EXPOSURE - FAR_EXPOSURE) * t;
}

export function deltaAngle(a: number, b: number): number {
  let delta = b - a;
  while (delta < -Math.PI) delta += Math.PI * 2;
  while (delta > Math.PI) delta -= Math.PI * 2;
  return delta;
}
