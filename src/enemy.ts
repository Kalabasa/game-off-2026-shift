import { Mrpas } from "mrpas";
import type { Sprite } from "pixi.js";
import type { Player } from "./player";
import type { Room } from "./room";
import { Walker } from "./walker";

export const VIEW_TILE_RADIUS = 30;
export const VIEW_ANGLE = Math.PI * 0.2;
const NEAR_TILE_RADIUS = 3;
const NEAR_EXPOSURE = 0.85;
const FAR_EXPOSURE = 1e-15;
const RECOGNIZE_TIME = 12;

export abstract class Enemy extends Walker {
  abstract readonly view: Sprite;
  protected los: { x: number; y: number; exposure: number; fov: boolean }[] = [];
  protected faceAngle = 0;
  protected playerDetectedTime = 0;
  protected lastDetectedPlayerPosition: { x: number; y: number } | null = null;

  abstract render(room: Room): void;

  isProvidingVision() {
    return true;
  }

  isDetectingPlayer() {
    return this.playerDetectedTime > 0;
  }

  isPlayerRecognized() {
    return this.playerDetectedTime > RECOGNIZE_TIME;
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
    const { player } = room;
    this.renderLineOfSights(room);
    if (this.detectsPlayer(room, player)) {
      this.playerDetectedTime++;
      this.lastDetectedPlayerPosition = { x: player.x, y: player.y };
    } else if (!this.isInFov(room, player.x, player.y)) {
      this.playerDetectedTime = 0;
    }
  }

  protected isInFov(room: Room, x: number, y: number): boolean {
    const cellCenter = getCellCenterAt(room, x, y);
    return this.getFov().some(
      (c) => c.x === cellCenter.x && c.y === cellCenter.y,
    );
  }

  private detectsPlayer(room: Room, player: Player): boolean {
    if (player.won) return false;
    const detectionRadius = player.getDetectionTileRadius(room) * room.tileSize;
    if (Math.hypot(player.x - this.x, player.y - this.y) > detectionRadius) {
      return false;
    }

    if (!this.isInFov(room, player.x, player.y)) return false;

    const detectionPoint = player.getDetectionPoint();
    return room.vision.isVisibleToEnemy(room, this, detectionPoint.x, detectionPoint.y);
  }

  private renderLineOfSights(room: Room) {
    const s = room.tileSize;
    this.los = [];
    forEachVisibleCellCenter(room, this.x, this.y, ({ x, y }) => {
      const tileDx = (x - this.x) / s;
      const tileDy = (y - this.y) / s;
      const tileDist = Math.hypot(tileDx, tileDy);
      this.los.push({
        x,
        y,
        exposure: getExposure(tileDist),
        fov: tileDist <= 1 || this.isInViewCone(tileDx, tileDy),
      });
    });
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
    const offset = 0.75 / Math.sin(VIEW_ANGLE / 2);
    const angle = Math.atan2(
      tileDy + Math.sin(this.faceAngle) * offset,
      tileDx + Math.cos(this.faceAngle) * offset,
    );
    return Math.abs(deltaAngle(this.faceAngle, angle)) <= VIEW_ANGLE / 2;
  }
}

export function getCellCenterAt(room: Room, x: number, y: number) {
  const cellSize = room.field.cellSize;
  return {
    x: (Math.floor(x / cellSize) + 0.5) * cellSize,
    y: (Math.floor(y / cellSize) + 0.5) * cellSize,
  };
}

export function forEachVisibleCellCenter(
  room: Room,
  x: number,
  y: number,
  callback: (cellCenter: { x: number; y: number }) => void,
) {
  const cellSize = room.field.cellSize;
  const isTransparentCell = (cx: number, cy: number) =>
    room.isTransparent((cx + 0.5) * cellSize, (cy + 0.5) * cellSize);
  const mrpas = new Mrpas(
    room.level.pxWid / cellSize,
    room.level.pxHei / cellSize,
    isTransparentCell,
  );
  mrpas.compute(
    Math.floor(x / cellSize),
    Math.floor(y / cellSize),
    (VIEW_TILE_RADIUS * room.tileSize) / cellSize,
    (cx, cy) => {
      if (!isTransparentCell(cx, cy)) return;
      callback({ x: (cx + 0.5) * cellSize, y: (cy + 0.5) * cellSize });
    },
  );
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
