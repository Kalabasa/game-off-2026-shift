import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { getDirection, isAngleWestward, loadSpritesheet } from "./animation";
import { RED, WHITE } from "./colors";
import { runDelayed } from "./clock";
import { FPS } from "./constants";
import { Preconditions } from "./preconditions";
import {
  BEEP_SOUND,
  CLATTER_SOUND,
  CLICK_SOUND,
  FOOTSTEP_SOUNDS,
  GUARD_VOX_SIGH_SOUND,
  GUNSHOT_SOUND,
  playSound,
} from "./sound";
import { GuardVoice } from "./guard_voice";
import { deltaAngle, Enemy, getCellPosAt } from "./enemy";
import type { Creature } from "./creature";
import { Dart } from "./dart";
import { debugOverlay, isDebugMode } from "./debug";
import guardSheetData from "../assets/generated/guard.json";
import guardSheetUrl from "../assets/generated/guard.png?url";
import iconsSheetData from "../assets/generated/icons.json";
import iconsSheetUrl from "../assets/generated/icons.png?url";
import type { Room } from "./room";
import { forEachVisibleCellPos } from "./vision";

export const MIN_TARGET_P = 1e-4;
const AIM_REACHABLE_TILE_RANGE = 3;
const AIM_MIN_RECOGNITION = 1.4;
const AIM_TIME_FAR = 50;
const AIM_TIME_CLOSE = 15;
const AIM_CLOSE_RANGE = 2;
const BEEP_INTERVAL = 6;
const BEEP_MAX_SPEED_OFFSET = 0.12;
const ALERT_STATE_UP_COOLDOWN = 12;
const ALERT_STATE_DOWN_COOLDOWN = 150;
const FACE_VELOCITY_FRICTION = 0.89;

export const GUARD_SHEET = await loadSpritesheet(guardSheetUrl, guardSheetData);
export const ICONS_SHEET = await loadSpritesheet(iconsSheetUrl, iconsSheetData);

export enum AlertState {
  Idle = 0,
  Sus = 1,
  Alert = 2,
}

const ALERT_ICONS: Record<AlertState, Texture> = {
  [AlertState.Idle]: ICONS_SHEET.textures["idle-0"],
  [AlertState.Sus]: ICONS_SHEET.textures["sus-1"],
  [AlertState.Alert]: ICONS_SHEET.textures["alert-0"],
};

export const ESCAPE_BARK_SOUNDS = [GUARD_VOX_SIGH_SOUND];

interface Target {
  x: number;
  y: number;
  anchor: { x: number; y: number };
  distFromAnchor: number;
  initialProbability: number;
  visibleCellPositions: Set<string>;
  staleness: number;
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
    speed: 0.4,
    stopTileRange: 0,
    stopPause: 300,
    turnPause: 0,
    enterPause: 180,
    turnRate: 0.003,
  },
  [AlertState.Sus]: {
    speed: 0.7,
    stopTileRange: 12,
    stopPause: 0,
    turnPause: 60,
    enterPause: 30,
    turnRate: 0.006,
  },
  [AlertState.Alert]: {
    speed: 1.1,
    stopTileRange: 6,
    stopPause: 0,
    turnPause: 15,
    enterPause: 15,
    turnRate: 0.007,
  },
};

export class Guard extends Enemy {
  protected readonly dampenFactor = 0.72;
  protected readonly mass = 2 + Math.random();
  readonly radius = 4;
  readonly view = new Sprite({
    texture: GUARD_SHEET.textures["idle-south-0"],
    anchor: { x: 0.5, y: 0.67 },
  });
  readonly aimLineView = new Graphics();
  private readonly voice = new GuardVoice();
  readonly alertEffect = new AlertEffect(this.voice);
  private alertState = AlertState.Idle;
  private framesSinceAlertStateSwitch = Infinity;
  private target: Target | null = null;
  private path: { x: number; y: number }[] | null = null;
  private pause = 0;
  private pauseType: "enterPause" | "stopPause" | "turnPause" | null = null;
  private faceVelocity = 0;
  private walkFrame = { texture: Texture.EMPTY, progress: 0 };
  private readonly beepSpeed =
    1 + (Math.random() * 2 - 1) * BEEP_MAX_SPEED_OFFSET;
  private isAiming = false;
  private aimTime = 0;
  private aimedCreature: Creature | null = null;
  private z = 0;
  private zSpeed = 0;

  constructor(
    x: number,
    y: number,
    private readonly facing: { x: number; y: number }[],
    private readonly patrol: { x: number; y: number }[],
  ) {
    super(x, y);
    const initialFacing = facing[0] ?? patrol[0];
    this.faceAngle = Math.atan2(initialFacing.y - y, initialFacing.x - x);
  }

  update(room: Room) {
    super.update(room);
    this.walkFrame = this.updateWalk(
      GUARD_SHEET,
      `walk-${getDirection(this.getSpriteAngle())}`,
      ALERT_BEHAVIORS[AlertState.Sus].speed,
      FOOTSTEP_SOUNDS,
    );
    let creature =
      this.aimTime > 0 ? this.aimedCreature : this.nearestDetectedCreature;
    if (!creature?.alive) creature = null;

    this.faceAngle += this.faceVelocity;
    this.faceVelocity *= FACE_VELOCITY_FRICTION;
    if (Math.abs(this.faceVelocity) < 1e-6) {
      this.faceVelocity = 0;
    }

    this.zSpeed -= 0.15;
    this.z += this.zSpeed;
    if (this.z < 0) {
      this.z = 0;
      this.zSpeed *= -0.2;
    }

    this.isAiming = false;

    if (!this.target) this.acquireTarget(room);

    const lastRecognitionProgress = this.recognitionProgress;
    this.updateVision(room);
    this.updateAlertState(room);
    if (lastRecognitionProgress === 0 && this.recognitionProgress > 0) {
      if (creature && this.alertState === AlertState.Alert) {
        const creatureProb = room.field.getProbabilityAt(
          creature.x,
          creature.y,
        );
        if (
          creatureProb > 0 &&
          creatureProb < room.field.getMaxProbability() * 1e-9
        ) {
          this.alertEffect.show(AlertState.Alert, this.alertState, 0);
          this.zSpeed = 1;
          this.target = null;
          this.path = null;
        }
      } else if (
        this.alertState === AlertState.Sus &&
        this.framesSinceAlertStateSwitch > 0
      ) {
        this.alertEffect.show(AlertState.Sus, this.alertState, 0);
        this.zSpeed = 0.5;
        this.target = null;
        this.path = null;
      }
    }
    this.alertEffect.update();

    const isCloseRange =
      !!creature &&
      Math.hypot(this.x - creature.x, this.y - creature.y) <
        room.tileSize * AIM_CLOSE_RANGE;

    if (this.pause > 0) {
      this.pause--;
      if (this.alertState === AlertState.Idle) {
        const faceTarget = this.facing.at(-1);
        if (faceTarget && this.pauseType !== "enterPause") {
          this.turnTo(faceTarget.x, faceTarget.y);
        }

        if (this.pauseType === "enterPause" && this.pause <= 150) {
          const enemiesInLos = room.enemies.filter(
            (enemy) => enemy !== this && this.isInLos(room, enemy.x, enemy.y),
          );
          if (enemiesInLos.length) {
            const nearestEnemy = enemiesInLos.reduce((a, b) =>
              Math.hypot(b.x - this.x, b.y - this.y) <
              Math.hypot(a.x - this.x, a.y - this.y)
                ? b
                : a,
            );
            this.turnTo(nearestEnemy.x, nearestEnemy.y);
          }
        }
      } else {
        if (this.pauseType === "enterPause") {
          if (this.target) this.turnTo(this.target.x, this.target.y);
        }
        if (isCloseRange) this.pause = 0;
      }
      return;
    }

    if (
      creature &&
      creature.isTargetable() &&
      this.alertState === AlertState.Alert &&
      this.recognitionProgress > 0 &&
      room.vision.isCreatureInVision(room, this, creature) &&
      (this.aimTime > 0 ||
        this.recognitionProgress > AIM_MIN_RECOGNITION ||
        this.creatureCantEscapeAim(room, creature) ||
        isCloseRange)
    ) {
      this.isAiming = true;
      this.turnTo(creature.x, creature.y);
      if (this.aimTime === 0) {
        playSound(CLICK_SOUND);
        this.aimedCreature = creature;
      }

      const aimDuration = this.calcAimDuration(creature, room);
      const shotImminent = aimDuration - this.aimTime <= 0.2 * FPS;
      if (
        this.aimTime % (shotImminent ? BEEP_INTERVAL >> 2 : BEEP_INTERVAL) ===
        0
      ) {
        playSound(BEEP_SOUND, { speed: this.beepSpeed });
      }

      this.aimTime++;
      if (this.aimTime >= aimDuration) {
        creature.onShot(room, this.x, this.y);
        this.shoot(room, creature.x, creature.y);
        this.aimTime = 0;
        this.isAiming = false;
      }
      return;
    }
    // player was lost, missed shot
    if (
      this.aimTime > 0 &&
      this.aimedCreature &&
      this.aimTime >= this.calcAimDuration(this.aimedCreature, room) * 0.5
    ) {
      const lastDetected = Preconditions.require(
        this.lastDetectedCreaturePositions.get(this.aimedCreature),
      );
      // point slightly away from player
      let awayDirX = lastDetected.x - this.aimedCreature.x;
      let awayDirY = lastDetected.y - this.aimedCreature.y;
      if (awayDirX === 0 && awayDirY === 0) {
        awayDirX = lastDetected.x - this.x;
        awayDirY = lastDetected.y - this.y;
      }
      const awayLen = Math.hypot(awayDirX, awayDirY);
      awayDirX /= awayLen;
      awayDirY /= awayLen;

      let aimDirX = lastDetected.x + awayDirX * 6 - this.x;
      let aimDirY = lastDetected.y + awayDirY * 6 - this.y;
      const aimLen = Math.hypot(aimDirX, aimDirY);
      if (aimLen > 0) {
        aimDirX /= aimLen;
        aimDirY /= aimLen;
        // hitscan
        const stepX = aimDirX * 4;
        const stepY = aimDirY * 4;
        let x = this.x;
        let y = this.y;
        while (
          room.getTileIndex(x + stepX, y + stepY) != null &&
          !room.isWall(x + stepX, y + stepY)
        ) {
          x += stepX;
          y += stepY;
        }
        const dartX = x - aimDirX * 3;
        const dartY = y - aimDirY * 3;
        this.shoot(room, dartX, dartY);
        room.addDart(new Dart(dartX, dartY, this.x, this.y, false));
        room.particles.addShotSparks(x, y);
        playSound(CLATTER_SOUND);
      }
    }
    this.aimTime = 0;

    if (this.target) {
      this.followTarget(room, this.target);
    }
  }

  private calcAimDuration(creature: Creature, room: Room) {
    const distance = Math.hypot(this.x - creature.x, this.y - creature.y);
    return distance <= AIM_CLOSE_RANGE * room.tileSize &&
      creature.isRecognizable(room, distance)
      ? AIM_TIME_CLOSE
      : AIM_TIME_FAR;
  }

  getAlertState() {
    return this.alertState;
  }

  getAim(room: Room) {
    if (!this.isAiming || !this.aimedCreature) return null;
    return {
      creature: this.aimedCreature,
      progress: this.aimTime / this.calcAimDuration(this.aimedCreature, room),
    };
  }

  getTargetAnchor() {
    return this.target?.anchor ?? null;
  }

  override onTileChange() {
    super.onTileChange();
    this.path = null;
  }

  render(room: Room) {
    const spriteAngle = this.getSpriteAngle();
    const direction = getDirection(spriteAngle);

    const walkBob =
      this.isWalking &&
      this.walkFrame.progress >= 0.15 &&
      this.walkFrame.progress < 0.7 - this.alertState * 0.1;
    this.view.position.set(
      Math.round(this.x),
      Math.round(this.y) + (walkBob ? 1 : 0) - Math.round(this.z),
    );

    if (this.isAiming) {
      this.view.texture = GUARD_SHEET.textures[`aim-${direction}-0`];
    } else {
      this.view.texture = this.isWalking
        ? this.walkFrame.texture
        : GUARD_SHEET.textures[`idle-${direction}-0`];
    }
    const isWestward = isAngleWestward(spriteAngle);
    this.view.scale.x = isWestward ? -1 : 1;

    this.alertEffect.render(this.x, this.y - 19, this.recognitionProgress);
    this.glow.render(this.x, this.y);

    this.aimLineView.clear();
    if (this.isAiming && this.aimedCreature) {
      const creature = this.aimedCreature;
      const dx = creature.x - this.x;
      const dy = creature.y - this.y;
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

    if (isDebugMode() && this.target) {
      debugOverlay.line(this.x, this.y, this.target.x, this.target.y, {
        color: RED,
      });
      debugOverlay.line(
        this.target.anchor.x,
        this.target.anchor.y,
        this.target.x,
        this.target.y,
        { color: RED },
      );
    }
    if (isDebugMode()) {
      debugOverlay.text(
        this.x,
        this.y - 8,
        `${this.pauseType?.[0].toUpperCase()} ${(this.pause / FPS).toFixed(1)}`,
        { color: RED },
      );
    }
  }

  private getSpriteAngle() {
    return (
      this.faceAngle +
      Math.sign(this.faceVelocity) *
        Math.min(0.1, Math.abs(this.faceVelocity) * 30)
    );
  }

  private updateAlertState(room: Room) {
    this.framesSinceAlertStateSwitch++;

    const alertState = this.getNextAlertState(room);
    if (alertState === this.alertState) return;
    const cooldown =
      alertState > this.alertState
        ? ALERT_STATE_UP_COOLDOWN
        : ALERT_STATE_DOWN_COOLDOWN;
    if (this.framesSinceAlertStateSwitch < cooldown) return;

    this.setAlertState(room, alertState);
    if (alertState === AlertState.Alert) this.alertOtherGuards(room);
  }

  private alertOtherGuards(room: Room) {
    const alertedGuards = room
      .getGuards()
      .filter(
        (guard) =>
          guard !== this &&
          guard.alertState !== AlertState.Alert &&
          (this.isInLos(room, guard.x, guard.y) ||
            Math.hypot(guard.x - this.x, guard.y - this.y) <
              5.25 * room.tileSize),
      );
    runDelayed(15, () => {
      for (const guard of alertedGuards) {
        if (!room.enemies.includes(guard)) continue;
        if (guard.alertState === AlertState.Alert) continue;
        guard.setAlertState(room, AlertState.Alert);
      }
    });
  }

  private setAlertState(room: Room, alertState: AlertState) {
    const lastAlertState = this.alertState;
    this.alertState = alertState;
    this.framesSinceAlertStateSwitch = 0;
    this.startPause("enterPause");

    const postTileDist =
      Math.hypot(this.patrol[0].x - this.x, this.patrol[0].y - this.y) /
      room.tileSize;
    let iconDelay = 0;
    if (alertState === AlertState.Idle) {
      iconDelay = postTileDist * 10 + Math.random() * 30;
    } else if (
      alertState === AlertState.Sus &&
      !this.isAnyCreatureInVision(room)
    ) {
      iconDelay = 5 + Math.random() * 30;
    }
    this.alertEffect.show(alertState, lastAlertState, iconDelay);
    if (alertState === AlertState.Sus) this.zSpeed = 0.5;
    if (alertState === AlertState.Alert) this.zSpeed = 1;

    // recalculate next frame
    this.target = null;
    this.path = null;
  }

  private getNextAlertState(room: Room): AlertState {
    const maxProb = room.field.getMaxProbability();
    const minProb =
      this.alertState === AlertState.Idle ? MIN_TARGET_P * 10 : MIN_TARGET_P;
    if (maxProb < minProb) return AlertState.Idle;
    if (
      (this.alertState === AlertState.Alert && maxProb >= 0.081) ||
      (this.nearestDetectedCreature &&
        this.isCreatureRecognized(room, this.nearestDetectedCreature))
    ) {
      return AlertState.Alert;
    } else {
      return AlertState.Sus;
    }
  }

  private shoot(room: Room, x: number, y: number) {
    playSound(GUNSHOT_SOUND);
    room.breakGlassInTrajectory(this.x, this.y, x, y);
    room.particles.addShotTrail(this.x, this.y, x, y);
  }

  private creatureCantEscapeAim(room: Room, creature: Creature): boolean {
    const isReachable = createReachableCheck(
      room,
      creature.x,
      creature.y,
      AIM_REACHABLE_TILE_RANGE,
    );
    const fovCellPositions = new Set(
      this.getFov().map(({ x, y }) => `${x},${y}`),
    );
    const cellSize = room.field.cellSize;
    const tilePos = room.getTilePos(creature.x, creature.y);
    const halfSize = (AIM_REACHABLE_TILE_RANGE + 0.5) * room.tileSize;
    for (
      let y = tilePos.y - halfSize + cellSize / 2;
      y < tilePos.y + halfSize;
      y += cellSize
    ) {
      for (
        let x = tilePos.x - halfSize + cellSize / 2;
        x < tilePos.x + halfSize;
        x += cellSize
      ) {
        if (isReachable(x, y) && !fovCellPositions.has(`${x},${y}`)) {
          return false;
        }
      }
    }
    return true;
  }

  private acquireTarget(room: Room) {
    if (this.alertState === AlertState.Idle) {
      this.target = createTarget(room, this.patrol[0].x, this.patrol[0].y);
    } else {
      const cellPos = this.findHighestScoringCell(room, MIN_TARGET_P);
      this.target = cellPos && createTarget(room, cellPos.x, cellPos.y);
    }
  }

  private retarget(room: Room, target: Target) {
    const { cellSize } = room.field;
    const faceDir = {
      x: Math.cos(this.faceAngle),
      y: Math.sin(this.faceAngle),
    };
    let bestScore = -Infinity;
    let cellPos: { x: number; y: number } | null = null;
    const neighbors =
      target.distFromAnchor + cellSize <= 6 * room.tileSize
        ? [
            { x: target.x + cellSize, y: target.y },
            { x: target.x - cellSize, y: target.y },
            { x: target.x, y: target.y + cellSize },
            { x: target.x, y: target.y - cellSize },
          ]
        : [];
    for (const { x, y } of [{ x: target.x, y: target.y }, ...neighbors]) {
      const p = room.field.getProbabilityAt(x, y);
      if (p <= MIN_TARGET_P || p <= target.initialProbability * 0.01) {
        continue;
      }
      const lateralDist = Math.abs(
        (x - this.x) * faceDir.y - (y - this.y) * faceDir.x,
      );
      const forwardDist = (x - this.x) * faceDir.x + (y - this.y) * faceDir.y;
      const score = lateralDist - 0.2 * forwardDist;
      if (score <= bestScore) continue;
      bestScore = score;
      cellPos = { x, y };
    }
    if (!cellPos) return;
    if (cellPos.x === target.x && cellPos.y === target.y) return;

    target.x = cellPos.x;
    target.y = cellPos.y;
    target.distFromAnchor += cellSize;
    target.visibleCellPositions = getVisibleCellPositions(
      room,
      target.x,
      target.y,
    );
    this.path = null;
  }

  private findHighestScoringCell(
    room: Room,
    minProbability: number,
    isCandidate: (x: number, y: number) => boolean = () => true,
  ): { x: number; y: number } | null {
    let highestScore = -Infinity;
    let cellPos: { x: number; y: number } | null = null;
    room.field.forEachProbability((p, x, y) => {
      if (p <= minProbability || !isCandidate(x, y)) return;
      const score = this.getCellScore(room, p, x, y);
      if (score <= highestScore) return;
      highestScore = score;
      cellPos = { x, y };
    });
    return cellPos;
  }

  private getCellScore(room: Room, p: number, x: number, y: number): number {
    const behindCost = this.calcBehindCost(room, x, y);
    const closerGuardCost = this.calcCloserGuardCost(room, x, y);
    const distCost =
      Math.hypot(this.x - x, this.y - y) * (0.02 / room.tileSize);
    return p * 0.0001 ** (behindCost + closerGuardCost + distCost);
  }

  private calcBehindCost(room: Room, x: number, y: number) {
    if (this.alertState === AlertState.Idle) return 0;
    const angle = Math.atan2(y - this.y, x - this.x);
    const tileDist = Math.hypot(x - this.x, y - this.y) / room.tileSize;
    const behindCost =
      Math.abs(deltaAngle(this.faceAngle, angle)) > Math.PI * 0.5
        ? 1.5 + 0.5 * Math.max(0, 1 - (tileDist / 4) ** 2)
        : 0;
    return behindCost;
  }

  private calcCloserGuardCost(room: Room, x: number, y: number): number {
    const key = `${x},${y}`;
    const dist = Math.hypot(x - this.x, y - this.y);
    const guards = room.getGuards();
    const index = guards.indexOf(this);
    const hasCloserGuard = guards.some((guard, guardIndex) => {
      if (this === guard || !guard.target) return false;
      const isNearTarget =
        Math.hypot(x - guard.target.x, y - guard.target.y) <= 2 * room.tileSize;
      if (!isNearTarget && !guard.target.visibleCellPositions.has(key)) {
        return false;
      }
      const guardDist = Math.hypot(x - guard.x, y - guard.y);
      return guardDist < dist || (guardDist === dist && guardIndex < index);
    });
    return hasCloserGuard ? 8 : 0;
  }

  private followTarget(room: Room, target: Target) {
    const { stopTileRange } = ALERT_BEHAVIORS[this.alertState];

    if (room.field.getProbabilityAt(target.x, target.y) < MIN_TARGET_P * 0.05) {
      target.staleness += 0.05;
    }
    const isTargetStale = target.staleness >= 1;

    if (
      this.alertState > AlertState.Idle &&
      this.path &&
      this.path.length > 0
    ) {
      const nextPos = getPointAlongPath(this, this.path, 2 * room.tileSize);
      const nextCellPos = getCellPosAt(room, nextPos.x, nextPos.y);
      if (
        target.visibleCellPositions.has(`${nextCellPos.x},${nextCellPos.y}`)
      ) {
        this.retarget(room, target);
      }
    }

    if (this.path?.length && !room.isWalkable(this.path[0].x, this.path[0].y)) {
      this.path = null;
    }

    const isNewPath = !this.path;
    this.path ??= room.pathfinder.findPath(
      this.x,
      this.y,
      target.x,
      target.y,
      (x, y) => this.calcBehindCost(room, x, y),
    );

    const isInStopRange =
      Math.hypot(target.x - this.x, target.y - this.y) <=
      stopTileRange * room.tileSize;
    const isInFov = this.isInFov(room, target.x, target.y);

    const tilePos = room.getTilePos(this.x, this.y);
    const targetTilePos = room.getTilePos(target.x, target.y);
    const isInTargetTile =
      tilePos.x === targetTilePos.x && tilePos.y === targetTilePos.y;

    // reached target?
    if (
      (this.alertState > AlertState.Idle && isTargetStale && isInFov) ||
      (!this.path.length && isInTargetTile) ||
      (isTargetStale && isInStopRange && isInFov)
    ) {
      this.target = null;
      this.path = null;
      if (this.alertState === AlertState.Idle) {
        this.patrol.push(Preconditions.require(this.patrol.shift()));
        if (this.facing.length) {
          this.facing.push(Preconditions.require(this.facing.shift()));
        }
      }
      this.startPause("stopPause");
      return;
    }

    if (!this.path.length) {
      this.turnTo(target.x, target.y);
      return;
    }

    const targetCellPos = getCellPosAt(room, target.x, target.y);
    const isInLosRange =
      isInStopRange &&
      [-room.field.cellSize, room.field.cellSize].every((dy) =>
        [-room.field.cellSize, room.field.cellSize].every((dx) => {
          const cellPos = getCellPosAt(room, this.x + dx, this.y + dy);
          return target.visibleCellPositions.has(`${cellPos.x},${cellPos.y}`);
        }),
      ) &&
      this.los.some((c) => c.x === targetCellPos.x && c.y === targetCellPos.y);

    const next = isInLosRange
      ? target
      : getPointAlongPath(this, this.path, 2.5 * room.tileSize);

    const turnAmount = Math.abs(
      deltaAngle(this.faceAngle, Math.atan2(next.y - this.y, next.x - this.x)),
    );

    if (
      isNewPath &&
      turnAmount > 0.5 * Math.PI &&
      !(
        this.pause > 0 ||
        this.pauseType === "enterPause" ||
        this.pauseType === "turnPause"
      )
    ) {
      this.startPause("turnPause");
      return;
    }

    this.turnTo(next.x, next.y);
    if (
      room.player.alive &&
      (!isInLosRange || this.recognitionProgress >= 0.2) &&
      turnAmount < 0.4 * Math.PI
    ) {
      this.followPath(room, this.path);
    }
  }

  private startPause(pauseType: "enterPause" | "stopPause" | "turnPause") {
    const pause = ALERT_BEHAVIORS[this.alertState][pauseType];
    this.pause =
      this.alertState === AlertState.Idle &&
      pauseType === "stopPause" &&
      this.patrol.length === 1
        ? pause * 1.2
        : pause;
    this.pauseType = pauseType;
  }

  private turnTo(x: number, y: number) {
    const d = deltaAngle(
      this.faceAngle + this.faceVelocity / (1 - FACE_VELOCITY_FRICTION),
      Math.atan2(y - this.y, x - this.x),
    );
    if (Math.abs(d) >= 0.001) {
      const { turnRate } = ALERT_BEHAVIORS[this.alertState];
      const rate = Math.min(
        turnRate,
        0.00001 +
          turnRate * 100 * Math.abs(this.faceVelocity) +
          (this.isAiming ? 0.1 : 0),
      );
      this.faceVelocity += Math.min(rate, Math.max(-rate, d));
    }
  }

  private followPath(room: Room, path: { x: number; y: number }[]) {
    while (path.length) {
      const n = path[0];
      if (Math.hypot(n.x - this.x, n.y - this.y) >= 1) break;
      path.shift();
    }
    if (!path.length) return;

    this.moveToward(room, path[0].x, path[0].y);
  }

  private moveToward(room: Room, targetX: number, targetY: number) {
    const dx = targetX - this.x;
    const dy = targetY - this.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    let directionX = dx / len;
    let directionY = dy / len;

    const { player } = room;
    const aheadX = this.x + directionX * 0.25 * room.tileSize;
    const aheadY = this.y + directionY * 0.25 * room.tileSize;
    if (
      player.isMimicking() &&
      Math.hypot(player.x - aheadX, player.y - aheadY) <= 0.75 * room.tileSize
    ) {
      const awayX = this.x - player.x;
      const awayY = this.y - player.y;
      const awayDist = Math.hypot(awayX, awayY);
      const pushedX = directionX + (awayX / awayDist) * 0.6;
      const pushedY = directionY + (awayY / awayDist) * 0.6;
      const pushedLen = Math.hypot(pushedX, pushedY);
      if (pushedLen) {
        directionX = pushedX / pushedLen;
        directionY = pushedY / pushedLen;
      }
    }

    const speed = Math.min(this.getWalkSpeed(), len);
    this.move(directionX * speed, directionY * speed);
  }

  private getWalkSpeed() {
    const { speed } = ALERT_BEHAVIORS[this.alertState];
    if (this.alertState !== AlertState.Sus) return speed;

    const speedFactor = this.isDetectingCreature()
      ? this.recognitionProgress < 1
        ? 0.75
        : 0.5
      : 1;
    return speed * speedFactor;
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

function createReachableCheck(
  room: Room,
  x: number,
  y: number,
  maxSteps: number,
) {
  const reachableTilePositions = new Set(
    room.pathfinder.findPathsWithinSteps(x, y, maxSteps).map(({ path }) => {
      const tilePos = path[path.length - 1];
      return `${tilePos.x},${tilePos.y}`;
    }),
  );
  return (x: number, y: number) => {
    const tilePos = room.getTilePos(x, y);
    return reachableTilePositions.has(`${tilePos.x},${tilePos.y}`);
  };
}

function createTarget(room: Room, x: number, y: number): Target {
  return {
    x,
    y,
    anchor: { x, y },
    distFromAnchor: 0,
    initialProbability: room.field.getProbabilityAt(x, y),
    visibleCellPositions: getVisibleCellPositions(room, x, y),
    staleness: 0,
  };
}

function getVisibleCellPositions(
  room: Room,
  x: number,
  y: number,
): Set<string> {
  const cellPositions = new Set<string>();
  forEachVisibleCellPos(room, x, y, Infinity, (cellPos) =>
    cellPositions.add(`${cellPos.x},${cellPos.y}`),
  );
  return cellPositions;
}

class AlertEffect {
  private readonly icon = new AlertIcon();
  readonly view = this.icon.view;
  private readonly sprite = new Sprite({ anchor: 0.5 });
  private readonly unfilledSprite = new Sprite({
    texture: ICONS_SHEET.textures["sus-0"],
    anchor: 0.5,
  });
  private readonly unfilledMask = new Graphics();
  private alertState = AlertState.Idle;
  private lastAlertState = AlertState.Idle;
  private timeout = 0;
  private delay = 0;

  constructor(private readonly voice: GuardVoice) {
    this.view.visible = false;
    this.unfilledSprite.mask = this.unfilledMask;
    this.view.addChild(this.sprite, this.unfilledSprite, this.unfilledMask);
  }

  show(alertState: AlertState, lastAlertState: AlertState, delay: number) {
    this.sprite.texture = ALERT_ICONS[alertState];
    this.alertState = alertState;
    this.lastAlertState = lastAlertState;
    this.icon.bounce();
    this.timeout = 60;
    this.delay = delay;
  }

  update() {
    if (this.delay > 0) {
      this.delay--;
      return;
    }
    if (this.timeout === 60) {
      this.voice.bark(this.lastAlertState, this.alertState);
    }
    if (this.timeout > 0) this.timeout--;

    this.icon.update();
  }

  render(x: number, y: number, recognitionProgress: number) {
    const isSus = this.alertState === AlertState.Sus;
    const isSusInProgress = isSus && recognitionProgress > 0;
    this.view.visible =
      this.delay <= 0 &&
      (this.timeout > 0 || (this.view.visible && isSusInProgress));
    this.icon.render(x, y);

    this.unfilledSprite.visible = isSus;
    const { frame } = this.sprite.texture;
    const filledRows = Math.floor(
      Math.min(recognitionProgress, 1) * frame.height,
    );
    this.unfilledMask
      .clear()
      .rect(
        -frame.width / 2,
        -frame.height / 2,
        frame.width,
        frame.height - filledRows,
      )
      .fill(WHITE);
  }
}

export class AlertIcon {
  readonly view = new Container();
  private height = 0;
  private velocity = 0;

  bounce() {
    this.height = 0;
    this.velocity = 1.5;
  }

  update() {
    this.velocity -= 0.15;
    this.height += this.velocity;
    if (this.height < 0) {
      this.height = 0;
      this.velocity *= -0.4;
    }
  }

  render(x: number, y: number) {
    this.view.position.set(Math.round(x), Math.round(y - this.height));
  }
}
