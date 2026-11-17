import { Mrpas } from "mrpas";
import { Rectangle, Sprite, Texture } from "pixi.js";
import { EntityName } from "./constants";
import { debugOverlay } from "./debug";
import { Walker } from "./walker";
import { getEntityTexture } from "./ldtk";
import type { Player } from "./player";
import type { Room } from "./room";

const VIEW_TILE_RADIUS = 30;
const VIEW_ANGLE = Math.PI * 0.2;
const NEAR_TILE_RADIUS = 3;
const NEAR_EXPOSURE = 0.85;
const FAR_EXPOSURE = 1e-15;
const MIN_TARGET_P = 1e-4;
const WALK_FRAME_DISTANCE = 18;

const STANDING_TEXTURES = getDirectionTextures(
  getEntityTexture(EntityName.Enemy),
  0,
);
const STEP_TEXTURES = getDirectionTextures(
  getEntityTexture(EntityName.Enemy),
  1,
);

enum AlertState {
  Idle,
  Sus,
  Alert,
}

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
    enterAnimationTime: number;
    turnRate: number;
  }
> = {
  [AlertState.Idle]: {
    speed: 0.3,
    stopTileRange: 0,
    stopPause: 240,
    turnPause: 240,
    enterAnimationTime: 90,
    turnRate: 0.003,
  },
  [AlertState.Sus]: {
    speed: 0.5,
    stopTileRange: 12,
    stopPause: 0,
    turnPause: 60,
    enterAnimationTime: 60,
    turnRate: 0.003,
  },
  [AlertState.Alert]: {
    speed: 1.1,
    stopTileRange: 6,
    stopPause: 0,
    turnPause: 30,
    enterAnimationTime: 30,
    turnRate: 0.004,
  },
};

export class Enemy extends Walker {
  protected readonly dampenFactor = 0.9;
  protected readonly moveFactor = 0.1;
  readonly view = new Sprite({
    texture: STANDING_TEXTURES[0],
    anchor: { x: 0.5, y: 0.67 },
  });
  private los: { x: number; y: number; exposure: number; fov: boolean }[] = [];
  private alertState = AlertState.Idle;
  private animationTime = 0;
  private target: Target | null = null;
  private path: { x: number; y: number }[] | null = null;
  private pause = 0;
  private faceAngle: number;
  private faceVelocity = 0;
  private isWalking = false;
  private walkDistance = 0;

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

    this.renderLineOfSights(room);
    this.updateAlertState(room, player);
    if (!this.target) this.acquireTarget(room);

    if (this.animationTime > 0) {
      this.animationTime--;
      if (this.pause > 0) {
        this.pause--;
      }
      return;
    }

    if (this.pause > 0) {
      this.pause--;
      if (this.alertState === AlertState.Idle) {
        const faceTarget = this.facing.at(-1);
        if (faceTarget) this.turnTo(faceTarget.x, faceTarget.y);
      }
      return;
    }

    if (this.target) {
      this.followTarget(room, this.target);
    }
  }

  getFov(): { x: number; y: number; exposure: number }[] {
    return this.los
      .filter(({ fov }) => fov)
      .map(({ x, y, exposure }) => ({ x, y, exposure }));
  }

  render(room: Room) {
    const walkFrameProgress =
      (this.walkDistance % WALK_FRAME_DISTANCE) / WALK_FRAME_DISTANCE;
    const isBobbing =
      this.isWalking && walkFrameProgress >= 0.1 && walkFrameProgress < 0.6;
    this.view.position.set(
      Math.round(this.x),
      Math.round(this.y) + (isBobbing ? 1 : 0),
    );

    const spriteAngle = this.faceAngle + this.faceVelocity * 15;
    const eastwardAngle = Math.atan2(
      Math.sin(spriteAngle),
      Math.abs(Math.cos(spriteAngle)),
    );
    const isStepFrame =
      this.isWalking &&
      Math.floor(this.walkDistance / WALK_FRAME_DISTANCE) % 2 === 1;
    const textures = isStepFrame ? STEP_TEXTURES : STANDING_TEXTURES;
    this.view.texture =
      textures[Math.round((Math.PI / 2 - eastwardAngle) / (Math.PI / 4))];
    const isWestward = Math.cos(spriteAngle) < -Math.sin(Math.PI / 8);
    this.view.scale.x = isWestward ? -1 : 1;

    if (this.target) {
      const { x, y } = this.target;
      const { stopTileRange } = ALERT_BEHAVIORS[this.alertState];
      const dist = Math.hypot(x - this.x, y - this.y);
      const lineStartDist = 0.5 * room.tileSize;
      if (dist > lineStartDist) {
        debugOverlay.line(
          this.x + ((x - this.x) * lineStartDist) / dist,
          this.y + ((y - this.y) * lineStartDist) / dist,
          x,
          y,
        );
      }
      if (stopTileRange)
        debugOverlay.circle(x, y, stopTileRange * room.tileSize);
    }

    for (const { x, y } of this.path ?? []) debugOverlay.point(x, y);

    if (this.animationTime > 0) {
      const isAlert = this.alertState === AlertState.Alert;
      debugOverlay.point(this.x, this.y - 12, {
        label: isAlert ? "!" : "?",
        color: isAlert ? "#FF4040" : "#FFFF00",
      });
    }
  }

  private updateAlertState(room: Room, player: Player) {
    const alertState = this.getNextAlertState(room, player);
    if (alertState === this.alertState) return;

    this.alertState = alertState;
    this.pause = 0;
    this.animationTime = ALERT_BEHAVIORS[alertState].enterAnimationTime;

    this.acquireTarget(room);
    this.path = this.target
      ? room.findPath(this.x, this.y, this.target.x, this.target.y)
      : null;
  }

  private getNextAlertState(room: Room, player: Player): AlertState {
    if (room.field.getMaxProbability() < MIN_TARGET_P) return AlertState.Idle;
    if (this.alertState === AlertState.Alert || this.seesPlayer(room, player)) {
      return AlertState.Alert;
    } else {
      return AlertState.Sus;
    }
  }

  private seesPlayer(room: Room, player: Player): boolean {
    const detectionRadius = player.getDetectionTileRadius(room) * room.tileSize;
    if (Math.hypot(player.x - this.x, player.y - this.y) > detectionRadius) {
      return false;
    }

    return this.canSee(room, player.x, player.y);
  }

  private canSee(room: Room, x: number, y: number): boolean {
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
        (x, y) => !this.isVisibleFromCloserEnemyTargets(room, x, y),
      );
      this.target =
        cellCenter && createTarget(room, cellCenter.x, cellCenter.y);
    }
  }

  private retarget(room: Room, target: Target) {
    const isTargetStale =
      room.field.getProbabilityAt(target.x, target.y) < MIN_TARGET_P;
    let isReachable = (_x: number, _y: number) => true;
    if (!isTargetStale) {
      const isReachableFromAnchor = room.createReachableCheck(
        target.anchor.x,
        target.anchor.y,
        6,
      );
      const isReachableFromTarget = room.createReachableCheck(
        target.x,
        target.y,
        2,
      );
      isReachable = (x, y) =>
        isReachableFromAnchor(x, y) || isReachableFromTarget(x, y);
    }

    const betterTarget = findHighestScoringCell(
      room,
      room.field.getProbabilityAt(target.x, target.y) * 1.05,
      (p, x, y) => p,
      (x, y) =>
        isReachable(x, y) && !this.isVisibleFromCloserEnemyTargets(room, x, y),
    );
    if (!betterTarget) return;

    target.x = betterTarget.x;
    target.y = betterTarget.y;
    target.visibleCellCenters = getVisibleCellCenters(room, target.x, target.y);
    this.path = null;
  }

  private isVisibleFromCloserEnemyTargets(
    room: Room,
    x: number,
    y: number,
  ): boolean {
    const key = `${x},${y}`;
    const dist = Math.hypot(x - this.x, y - this.y);
    const index = room.enemies.indexOf(this);
    return room.enemies.some((enemy, enemyIndex) => {
      if (!enemy.target?.visibleCellCenters.has(key)) return false;
      const enemyDist = Math.hypot(x - enemy.x, y - enemy.y);
      return enemyDist < dist || (enemyDist === dist && enemyIndex < index);
    });
  }

  private followTarget(room: Room, target: Target) {
    const { stopTileRange, stopPause, turnPause } =
      ALERT_BEHAVIORS[this.alertState];

    if (this.alertState !== AlertState.Idle) this.retarget(room, target);

    const isNewPath = !this.path;
    this.path ??= room.findPath(this.x, this.y, target.x, target.y);

    const isInStopRange =
      Math.hypot(target.x - this.x, target.y - this.y) <=
      stopTileRange * room.tileSize;
    const isTargetStale =
      room.field.getProbabilityAt(target.x, target.y) < MIN_TARGET_P;

    // reached?
    if (
      !this.path.length ||
      (isInStopRange && isTargetStale && this.canSee(room, target.x, target.y))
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

    const targetCellCenter = getCellCenterAt(room, target.x, target.y);
    const isInLosRange =
      isInStopRange &&
      this.los.some(
        (c) => c.x === targetCellCenter.x && c.y === targetCellCenter.y,
      );

    const next = isInLosRange
      ? target
      : getPointAlongPath(this, this.path, 1.5 * room.tileSize);

    const turnAmount = Math.abs(
      deltaAngle(this.faceAngle, Math.atan2(next.y - this.y, next.x - this.x)),
    );

    if (isNewPath && turnAmount > Math.PI * 0.5) {
      this.pause = Math.max(this.pause, turnPause);
      return;
    }

    this.turnTo(next.x, next.y);
    if (Math.abs(turnAmount) < 0.35 * Math.PI) {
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

function getDirectionTextures(southTexture: Texture, row: number): Texture[] {
  const { x, y, width, height } = southTexture.frame;
  return Array.from(
    { length: 5 },
    (_, i) =>
      new Texture({
        source: southTexture.source,
        frame: new Rectangle(x + i * width, y + row * height, width, height),
      }),
  );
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
  const mrpas = new Mrpas(
    room.level.pxWid / cellSize,
    room.level.pxHei / cellSize,
    (cx, cy) =>
      room.isTransparent((cx + 0.5) * cellSize, (cy + 0.5) * cellSize),
  );
  mrpas.compute(
    Math.floor(x / cellSize - 0.5),
    Math.floor(y / cellSize - 0.5),
    (VIEW_TILE_RADIUS * room.tileSize) / cellSize,
    (cx, cy) =>
      callback({ x: (cx + 0.5) * cellSize, y: (cy + 0.5) * cellSize }),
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
