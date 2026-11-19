import { Mrpas } from "mrpas";
import { Graphics, Sprite, type Texture } from "pixi.js";
import {
  findLoopedFrameAt,
  getDirection,
  getTagFrames,
  isAngleWestward,
  loadSpritesheet,
} from "./animation";
import { RED } from "./colors";
import { Sound } from "@pixi/sound";
import { Walker } from "./walker";
import { Dart } from "./dart";
import guardSheetData from "../assets/generated/guard.json";
import guardSheetUrl from "../assets/generated/guard.png?url";
import iconsSheetData from "../assets/generated/icons.json";
import iconsSheetUrl from "../assets/generated/icons.png?url";
import gunshotUrl from "../assets/gunshot.wav?url";
import clickUrl from "../assets/click.wav?url";
import clatterUrl from "../assets/clatter.wav?url";
import hitUrl from "../assets/hit.wav?url";
import beepUrl from "../assets/beep.wav?url";
import type { Player } from "./player";
import type { Room } from "./room";

export const VIEW_TILE_RADIUS = 30;
export const VIEW_ANGLE = Math.PI * 0.2;
const NEAR_TILE_RADIUS = 3;
const NEAR_EXPOSURE = 0.85;
const FAR_EXPOSURE = 1e-15;
export const MIN_TARGET_P = 1e-4;
const AIM_REACHABLE_TILE_RANGE = 3;
const AIM_PLAYER_DETECTED_TIME = 30;
const RECOGNIZE_TIME = 12;
const AIM_TIME = 60;
const BEEP_INTERVAL = 6;
const BEEP_MAX_PITCH_OFFSET = 2;

const GUARD_SHEET = await loadSpritesheet(guardSheetUrl, guardSheetData);
export const ICONS_SHEET = await loadSpritesheet(iconsSheetUrl, iconsSheetData);

const GUNSHOT_SOUND = Sound.from({ url: gunshotUrl, preload: true });
const CLICK_SOUND = Sound.from({ url: clickUrl, preload: true });
const CLATTER_SOUND = Sound.from({ url: clatterUrl, preload: true });
const HIT_SOUND = Sound.from({ url: hitUrl, preload: true });
const BEEP_SOUND = Sound.from({ url: beepUrl, preload: true, volume: 0.01 });

export enum AlertState {
  Idle = 0,
  Sus = 1,
  Alert = 2,
}

const ALERT_ICONS: Record<AlertState, Texture> = {
  [AlertState.Idle]: ICONS_SHEET.textures["idle-0"],
  [AlertState.Sus]: ICONS_SHEET.textures["sus-0"],
  [AlertState.Alert]: ICONS_SHEET.textures["alert-0"],
};

interface Target {
  x: number;
  y: number;
  anchor: { x: number; y: number };
  visibleCellCenters: Set<string>;
}

const ALERT_BEHAVIORS: Record<
  AlertState,
  {
    speed: number;
    stopTileRange: number;
    stopPause: number;
    turnPause: number;
    enterPause: number;
    turnRate: number;
  }
> = {
  [AlertState.Idle]: {
    speed: 0.3,
    stopTileRange: 0,
    stopPause: 240,
    turnPause: 240,
    enterPause: 90,
    turnRate: 0.003,
  },
  [AlertState.Sus]: {
    speed: 0.7,
    stopTileRange: 12,
    stopPause: 0,
    turnPause: 60,
    enterPause: 30,
    turnRate: 0.003,
  },
  [AlertState.Alert]: {
    speed: 1.1,
    stopTileRange: 6,
    stopPause: 0,
    turnPause: 15,
    enterPause: 15,
    turnRate: 0.005,
  },
};

export class Guard extends Walker {
  protected readonly dampenFactor = 0.8;
  protected readonly moveFactor = 0.1;
  readonly view = new Sprite({
    texture: GUARD_SHEET.textures["idle-south-0"],
    anchor: { x: 0.5, y: 0.67 },
  });
  readonly aimLineView = new Graphics();
  readonly alertIcon = new AlertIcon();
  private los: { x: number; y: number; exposure: number; fov: boolean }[] = [];
  private alertState = AlertState.Idle;
  private target: Target | null = null;
  private path: { x: number; y: number }[] | null = null;
  private pause = 0;
  private faceAngle: number;
  private faceVelocity = 0;
  private isWalking = false;
  private walkDistance = 0;
  private readonly beepPitchOffset =
    (Math.random() * 2 - 1) * BEEP_MAX_PITCH_OFFSET;
  private isAiming = false;
  private aimTime = 0;
  private playerDetectedTime = 0;
  private lastDetectedPlayerPosition: { x: number; y: number } | null = null;

  constructor(
    x: number,
    y: number,
    width: number,
    height: number,
    private readonly facing: { x: number; y: number }[],
    private readonly patrol: { x: number; y: number }[],
  ) {
    super(x, y, width, height);
    const initialFacing = facing[0] ?? patrol[0];
    this.faceAngle = Math.atan2(initialFacing.y - y, initialFacing.x - x);
  }

  update(room: Room) {
    super.update(room);
    const player = room.player;

    this.faceAngle += this.faceVelocity;
    this.faceVelocity *= 0.92;
    this.isWalking = false;
    this.isAiming = false;

    this.renderLineOfSights(room);
    if (this.detectsPlayer(room, player)) {
      this.playerDetectedTime++;
      this.lastDetectedPlayerPosition = { x: player.x, y: player.y };
    } else if (!this.isInFov(room, player.x, player.y)) {
      this.playerDetectedTime = 0;
    }
    this.updateAlertState(room);
    this.alertIcon.update();
    if (!this.target) this.acquireTarget(room);

    if (this.pause > 0) {
      this.pause--;
      if (this.alertState === AlertState.Idle) {
        const faceTarget = this.facing.at(-1);
        if (faceTarget) this.turnTo(faceTarget.x, faceTarget.y);
      } else if (this.alertState === AlertState.Sus) {
        if (this.target) this.turnTo(this.target.x, this.target.y);
      }
      return;
    }

    if (
      player.alive &&
      !player.won &&
      this.alertState === AlertState.Alert &&
      this.playerDetectedTime > 0 &&
      (this.aimTime > 0 ||
        this.playerDetectedTime > AIM_PLAYER_DETECTED_TIME ||
        this.playerCantEscapeAim(room, player))
    ) {
      this.isAiming = true;
      this.turnTo(player.x, player.y);
      if (this.aimTime === 0) CLICK_SOUND.play();
      if (this.aimTime % BEEP_INTERVAL === 0) {
        BEEP_SOUND.play({ speed: 2 ** (this.beepPitchOffset / 12) });
      }
      this.aimTime++;
      if (this.aimTime >= AIM_TIME) {
        player.alive = false;
        this.shoot(room, player.x, player.y, true);
        HIT_SOUND.play();
        this.aimTime = 0;
      }
      return;
    }
    // player lost, missed shot
    if (this.aimTime > 0 && this.aimTime >= AIM_TIME * 0.5) {
      const lastDetected = this.lastDetectedPlayerPosition!;
      let awayX = lastDetected.x - player.x;
      let awayY = lastDetected.y - player.y;
      if (!awayX && !awayY) {
        awayX = lastDetected.x - this.x;
        awayY = lastDetected.y - this.y;
      }
      const awayDist = Math.hypot(awayX, awayY);
      const x = lastDetected.x + (awayX / awayDist) * room.tileSize * 0.65;
      const y = lastDetected.y + (awayY / awayDist) * room.tileSize * 0.65;
      this.shoot(room, x, y, false);
      room.particles.addSparks(x, y);
      CLATTER_SOUND.play();
    }
    this.aimTime = 0;

    if (this.target) {
      this.followTarget(room, this.target);
    }
  }

  getAlertState() {
    return this.alertState;
  }

  isDetectingPlayer() {
    return this.playerDetectedTime > 0;
  }

  isPlayerRecognized() {
    return this.playerDetectedTime > RECOGNIZE_TIME;
  }

  getTargetAnchor() {
    return this.target?.anchor ?? null;
  }

  getFaceAngle() {
    return this.faceAngle;
  }

  getFov(): { x: number; y: number; exposure: number }[] {
    return this.los
      .filter(({ fov }) => fov)
      .map(({ x, y, exposure }) => ({ x, y, exposure }));
  }

  render(room: Room) {
    const spriteAngle = this.faceAngle + this.faceVelocity * 15;
    const direction = getDirection(spriteAngle);
    const walkMs =
      ((this.walkDistance / ALERT_BEHAVIORS[AlertState.Sus].speed) * 1000) / 60;
    const { frame: walkFrame, progress: walkFrameProgress } = findLoopedFrameAt(
      getTagFrames(GUARD_SHEET, `walk-${direction}`),
      walkMs,
    );

    const bobDown =
      this.isWalking &&
      walkFrameProgress >= 0.15 &&
      walkFrameProgress < 0.7 - this.alertState * 0.1;
    this.view.position.set(
      Math.round(this.x),
      Math.round(this.y) + (bobDown ? 1 : 0),
    );

    if (this.isAiming) {
      this.view.texture = GUARD_SHEET.textures[`aim-${direction}-0`];
    } else {
      this.view.texture = this.isWalking
        ? walkFrame.texture
        : GUARD_SHEET.textures[`idle-${direction}-0`];
    }
    const isWestward = isAngleWestward(spriteAngle);
    this.view.scale.x = isWestward ? -1 : 1;

    this.alertIcon.render(this.x, this.y - 16);

    this.aimLineView.clear();
    if (this.isAiming) {
      const { player } = room;
      const dx = player.x - this.x;
      const dy = player.y - this.y;
      const pixelCount = Math.round(Math.max(Math.abs(dx), Math.abs(dy)));
      const startT = (0.5 * room.tileSize) / Math.hypot(dx, dy);
      for (let i = 0; i <= pixelCount; i++) {
        const t = i / pixelCount;
        if (t < startT || Math.random() > 0.8) continue;
        this.aimLineView
          .rect(Math.round(this.x + dx * t), Math.round(this.y + dy * t), 1, 1)
          .fill({ color: RED, alpha: Math.random() });
      }
    }
  }

  private updateAlertState(room: Room) {
    const alertState = this.getNextAlertState(room);
    if (alertState === this.alertState) return;

    this.alertState = alertState;
    this.pause = ALERT_BEHAVIORS[alertState].enterPause;
    this.alertIcon.show(alertState);

    this.acquireTarget(room);
    this.path = this.target
      ? room.findPath(this.x, this.y, this.target.x, this.target.y)
      : null;
  }

  private getNextAlertState(room: Room): AlertState {
    const maxProb = room.field.getMaxProbability();
    if (maxProb < MIN_TARGET_P * 0.9) return AlertState.Idle;
    if (
      (this.alertState === AlertState.Alert && maxProb >= 0.03) ||
      this.isPlayerRecognized()
    ) {
      return AlertState.Alert;
    } else {
      return AlertState.Sus;
    }
  }

  private shoot(room: Room, x: number, y: number, isAttached: boolean) {
    GUNSHOT_SOUND.play();
    room.addDart(new Dart(x, y, this.x, this.y, isAttached));
    room.breakGlassInTrajectory(this.x, this.y, x, y);
    room.particles.addTrail(this.x, this.y, x, y);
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

  private playerCantEscapeAim(room: Room, player: Player): boolean {
    const isReachable = createReachableCheck(
      room,
      player.x,
      player.y,
      AIM_REACHABLE_TILE_RANGE,
    );
    const fovCellCenters = new Set(
      this.getFov().map(({ x, y }) => `${x},${y}`),
    );
    const cellSize = room.field.cellSize;
    const tileCenter = room.getTileCenter(player.x, player.y);
    const halfSize = (AIM_REACHABLE_TILE_RANGE + 0.5) * room.tileSize;
    for (
      let y = tileCenter.y - halfSize + cellSize / 2;
      y < tileCenter.y + halfSize;
      y += cellSize
    ) {
      for (
        let x = tileCenter.x - halfSize + cellSize / 2;
        x < tileCenter.x + halfSize;
        x += cellSize
      ) {
        if (isReachable(x, y) && !fovCellCenters.has(`${x},${y}`)) {
          return false;
        }
      }
    }
    return true;
  }

  private isInFov(room: Room, x: number, y: number): boolean {
    const cellCenter = getCellCenterAt(room, x, y);
    return this.getFov().some(
      (c) => c.x === cellCenter.x && c.y === cellCenter.y,
    );
  }

  private acquireTarget(room: Room) {
    if (this.alertState === AlertState.Idle) {
      this.target = createTarget(room, this.patrol[0].x, this.patrol[0].y);
    } else {
      const cellCenter = findHighestScoringCell(
        room,
        0,
        (p) => p,
        (x, y) => !this.isVisibleFromCloserGuardTargets(room, x, y),
      );
      this.target =
        cellCenter && createTarget(room, cellCenter.x, cellCenter.y);
    }
  }

  private retarget(room: Room, target: Target) {
    const isReachable = createReachableCheck(
      room,
      target.anchor.x,
      target.anchor.y,
      4,
    );

    const betterTarget = findHighestScoringCell(
      room,
      room.field.getProbabilityAt(target.x, target.y) * 1.1,
      (p, x, y) => p,
      (x, y) =>
        isReachable(x, y) && !this.isVisibleFromCloserGuardTargets(room, x, y),
    );
    if (!betterTarget) return;

    target.x = betterTarget.x;
    target.y = betterTarget.y;
    target.visibleCellCenters = getVisibleCellCenters(room, target.x, target.y);
    this.path = null;
  }

  private isVisibleFromCloserGuardTargets(
    room: Room,
    x: number,
    y: number,
  ): boolean {
    const key = `${x},${y}`;
    const dist = Math.hypot(x - this.x, y - this.y);
    const guards = room.getGuards();
    const index = guards.indexOf(this);
    return guards.some((guard, guardIndex) => {
      if (!guard.target?.visibleCellCenters.has(key)) return false;
      const guardDist = Math.hypot(x - guard.x, y - guard.y);
      return guardDist < dist || (guardDist === dist && guardIndex < index);
    });
  }

  private followTarget(room: Room, target: Target) {
    const { stopTileRange, stopPause, turnPause } =
      ALERT_BEHAVIORS[this.alertState];

    const isTargetStale =
      room.field.getProbabilityAt(target.x, target.y) < MIN_TARGET_P;

    if (this.alertState !== AlertState.Idle && !isTargetStale) {
      this.retarget(room, target);
    }

    const isNewPath = !this.path;
    this.path ??= room.findPath(this.x, this.y, target.x, target.y);

    const isInStopRange =
      Math.hypot(target.x - this.x, target.y - this.y) <=
      stopTileRange * room.tileSize;

    const tileCenter = room.getTileCenter(this.x, this.y);
    const targetTileCenter = room.getTileCenter(target.x, target.y);
    const isInTargetTile =
      tileCenter.x === targetTileCenter.x && tileCenter.y === targetTileCenter.y;

    // reached target?
    if (
      (!this.path.length && isInTargetTile) ||
      (isTargetStale && isInStopRange && this.isInFov(room, target.x, target.y))
    ) {
      this.target = null;
      this.path = null;
      if (this.alertState === AlertState.Idle) {
        this.patrol.push(this.patrol.shift()!);
        if (this.facing.length) this.facing.push(this.facing.shift()!);
      }
      this.pause = Math.max(this.pause, stopPause);
      return;
    }

    if (!this.path.length) {
      this.turnTo(target.x, target.y);
      return;
    }

    const targetCellCenter = getCellCenterAt(room, target.x, target.y);
    const isInLosRange =
      isInStopRange &&
      this.los.some(
        (c) => c.x === targetCellCenter.x && c.y === targetCellCenter.y,
      );

    const next = isInLosRange
      ? target
      : getPointAlongPath(this, this.path, 1.3 * room.tileSize);

    const turnAmount = Math.abs(
      deltaAngle(this.faceAngle, Math.atan2(next.y - this.y, next.x - this.x)),
    );

    if (isNewPath && turnAmount > Math.PI * 0.3) {
      this.pause = Math.max(this.pause, turnPause);
      return;
    }

    this.turnTo(next.x, next.y);
    if (
      Math.abs(turnAmount) < 0.35 * Math.PI &&
      !(isInLosRange && !room.player.alive)
    ) {
      this.followPath(this.path);
    }
  }

  private turnTo(x: number, y: number) {
    const d = deltaAngle(
      this.faceAngle + this.faceVelocity * 8,
      Math.atan2(y - this.y, x - this.x),
    );
    if (Math.abs(d) >= 0.005) {
      const { turnRate } = ALERT_BEHAVIORS[this.alertState];
      this.faceVelocity += Math.min(turnRate, Math.max(-turnRate, d));
    }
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

  private followPath(path: { x: number; y: number }[]) {
    while (path.length) {
      const n = path[0];
      if (Math.hypot(n.x - this.x, n.y - this.y) >= 1) break;
      path.shift();
    }
    if (!path.length) return;

    this.moveToward(path[0].x, path[0].y);
  }

  private moveToward(targetX: number, targetY: number) {
    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const speed = Math.min(ALERT_BEHAVIORS[this.alertState].speed, len);
    this.move((dx / len) * speed, (dy / len) * speed);

    this.isWalking = true;
    this.walkDistance += speed;
  }
}

function getPointAlongPath(
  from: { x: number; y: number },
  path: { x: number; y: number }[],
  distance: number,
): { x: number; y: number } {
  let point = { x: from.x, y: from.y };
  for (const node of path) {
    const segment = Math.hypot(node.x - point.x, node.y - point.y);
    if (segment >= distance) {
      return {
        x: point.x + ((node.x - point.x) * distance) / segment,
        y: point.y + ((node.y - point.y) * distance) / segment,
      };
    }
    distance -= segment;
    point = node;
  }
  return point;
}

function getCellCenterAt(room: Room, x: number, y: number) {
  const cellSize = room.field.cellSize;
  return {
    x: (Math.floor(x / cellSize) + 0.5) * cellSize,
    y: (Math.floor(y / cellSize) + 0.5) * cellSize,
  };
}

function createReachableCheck(
  room: Room,
  x: number,
  y: number,
  maxSteps: number,
) {
  const reachableTileCenters = new Set(
    room.findPathsWithinSteps(x, y, maxSteps).map(({ path }) => {
      const tileCenter = path[path.length - 1];
      return `${tileCenter.x},${tileCenter.y}`;
    }),
  );
  return (x: number, y: number) => {
    const tileCenter = room.getTileCenter(x, y);
    return reachableTileCenters.has(`${tileCenter.x},${tileCenter.y}`);
  };
}

function findHighestScoringCell(
  room: Room,
  minScore: number,
  getScore: (p: number, x: number, y: number) => number,
  isCandidate: (x: number, y: number) => boolean = () => true,
): { x: number; y: number } | null {
  let highestScore = minScore;
  let cellCenter: { x: number; y: number } | null = null;
  room.field.forEachProbability((p, x, y) => {
    if (p <= MIN_TARGET_P || !isCandidate(x, y)) return;
    const score = getScore(p, x, y);
    if (score <= highestScore) return;
    highestScore = score;
    cellCenter = { x, y };
  });
  return cellCenter;
}

function createTarget(room: Room, x: number, y: number): Target {
  return {
    x,
    y,
    anchor: { x, y },
    visibleCellCenters: getVisibleCellCenters(room, x, y),
  };
}

function getVisibleCellCenters(room: Room, x: number, y: number): Set<string> {
  const cellCenters = new Set<string>();
  forEachVisibleCellCenter(room, x, y, (cellCenter) =>
    cellCenters.add(`${cellCenter.x},${cellCenter.y}`),
  );
  return cellCenters;
}

function forEachVisibleCellCenter(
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

function deltaAngle(a: number, b: number): number {
  let delta = b - a;
  while (delta < -Math.PI) delta += Math.PI * 2;
  while (delta > Math.PI) delta -= Math.PI * 2;
  return delta;
}

class AlertIcon {
  readonly view = new Sprite({ anchor: 0.5, visible: false });
  private height = 0;
  private velocity = 0;
  private timeout = 0;

  show(alertState: AlertState) {
    this.view.texture = ALERT_ICONS[alertState];
    this.height = 0;
    this.velocity = 1.5;
    this.timeout = 60;
  }

  update() {
    if (this.timeout > 0) this.timeout--;

    this.velocity -= 0.15;
    this.height += this.velocity;
    if (this.height < 0) {
      this.height = 0;
      this.velocity *= -0.4;
    }
  }

  render(x: number, y: number) {
    this.view.visible = this.timeout > 0;
    this.view.position.set(Math.round(x), Math.round(y - this.height));
  }
}
