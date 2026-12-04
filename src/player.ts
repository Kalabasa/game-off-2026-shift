import { Container, Graphics, Sprite, Texture } from "pixi.js";
import { BLACK, RED, STEALTH } from "./colors";
import { Glow } from "./glow";
import { drawCircle } from "./graphics";
import { Preconditions } from "./preconditions";
import {
  EAT_PROMPT_SOUND,
  EAT_SOUND,
  ERROR_SOUND,
  GET_SOUND,
  HIT_SOUND,
  LAUNCHER_SOUND,
  MORPH_SOUND,
  PLAYER_FOOTSTEP_SOUNDS,
  REVERSE_MORPH_SOUND,
  SPEW_SOUND,
  SWALLOW_SOUND,
  playSound,
} from "./sound";
import {
  findFrameAt,
  getDirection,
  getTagFrames,
  isAngleWestward,
  loadSpritesheet,
} from "./animation";
import { Facing, FPS, CINEMATIC, TileTagName } from "./constants";
import { Creature } from "./creature";
import { Dart } from "./dart";
import { Decoy } from "./decoy";
import { findEmptySlot, type MimicMenu } from "./mimic_menu";
import type { Dialog } from "./dialog";
import { createBitmapText } from "./text";
import playerSheetData from "../assets/generated/player.json";
import playerSheetUrl from "../assets/generated/player.png?url";
import { Input } from "./input";
import { findInteractableTilePos } from "./interact";
import { findLevel } from "./ldtk";
import { getMimicProperties, type MimicEvaluation } from "./mimic";
import { MimicGraphics } from "./mimic_graphics";
import { findSpecimenTexture } from "./specimen";
import { LAUNCHER_FIRING_DURATION, Projectile } from "./launcher";
import {
  findLauncherFiringTileId,
  findTileIdWithFacing,
  getTileFacing,
  getTileTexture,
  hasTileTag,
  type Room,
} from "./room";

export const PLAYER_SPEED = 1.1;
const EAT_DURATION = 45;
const LAUNCHER_COOLDOWN = 60;

export enum EggState {
  Pending,
  Got,
}

export type PlayerSaveData = {
  mimicMemory: (number | null)[];
  eatenMimicTargets: number[];
  eggs: TileTagName[];
  rescuedSpecimens: number[];
  isMemoryFullDialogShown: boolean;
};

const PLAYER_SHEET = await loadSpritesheet(playerSheetUrl, playerSheetData);
const DIE_FRAMES = getTagFrames(PLAYER_SHEET, "die");
const TRANSFORM_FRAMES = getTagFrames(PLAYER_SHEET, "transform");

export class Player extends Creature {
  protected readonly mass = 1;
  readonly radius = 6;
  readonly view = new Container();
  private readonly body = new Sprite({
    texture: PLAYER_SHEET.textures["idle-south-0"],
    anchor: { x: 0.5, y: 0.67 },
  });
  private readonly specimenSprite = new Sprite({ anchor: { x: 0.5, y: 1 } });
  private readonly reticle = new Graphics();
  readonly glow = new Glow(BLACK, STEALTH, 48, 0);
  readonly mimicGraphics: MimicGraphics;
  won = false;
  private deadFrames = 0;

  private readonly mimicMemory: (number | undefined)[] = new Array(8).fill(
    undefined,
  );
  private mimicTarget: number | undefined;
  mimicEvaluation: MimicEvaluation | undefined;
  private mimicHoldFrames: number | undefined;
  private isMimicHoldAfterStopMimic = false;
  private launcherCooldown = 0;
  private faceAngle = Math.PI / 2;
  private walkFrame = { texture: Texture.EMPTY, progress: 0 };
  private isInTunnel = false;
  private detectionTileRadius = 24;
  private detectionTileRadiusSpeed = 0;
  private turnMovingFrames = 0;
  private lastState: {
    x: number;
    y: number;
    mimicFacing: Facing | undefined;
    launcherCooldown: number;
  } = {
    x: 0,
    y: 0,
    mimicFacing: undefined,
    launcherCooldown: 0,
  };
  private lastUnseenPos = { x: 0, y: 0 };
  private eating:
    | {
        startX: number;
        startY: number;
        tilePos: { x: number; y: number };
        frames: number;
        sound: ReturnType<typeof playSound>;
      }
    | undefined;
  private interactableTile:
    { tilePos: { x: number; y: number }; frames: number } | undefined;
  private readonly eatenMimicTargets = new Set<number>();
  private readonly eggs = new Map<TileTagName, EggState>();
  private carriedSpecimen: { id: number; tileId: number } | undefined;
  private readonly rescuedSpecimens = new Set<number>();
  private lastMimicMemoryAddId = 0;
  private isMemoryFullDialogShown = false;

  constructor(
    x: number,
    y: number,
    mimicMemory: number[],
    eggs: TileTagName[],
    private readonly mimicMenu: MimicMenu,
    private readonly dialog: Dialog,
  ) {
    super(x, y);
    this.mimicGraphics = new MimicGraphics(this.body, TRANSFORM_FRAMES);
    this.specimenSprite.y = -2;
    this.view.addChild(
      this.body,
      this.mimicGraphics.view,
      this.specimenSprite,
      this.reticle,
    );
    mimicMemory.forEach((tileId) => {
      this.mimicMemory[Preconditions.require(findEmptySlot(this.mimicMemory))] =
        tileId;
      this.eatenMimicTargets.add(findTileIdWithFacing(tileId, Facing.East));
    });
    for (const egg of eggs) this.eggs.set(egg, EggState.Got);
  }

  protected get dampenFactor() {
    const d = Input.getDirection();
    if (this.isMimicking() && (d.x != 0 || d.y !== 0)) {
      return 0.85;
    }
    return 0.12;
  }

  update(room: Room) {
    if (this.won) return;
    this.mimicGraphics.update();
    const mimicFacing =
      this.mimicTarget == null ? undefined : this.getMimicFacing();
    if (mimicFacing !== this.lastState.mimicFacing) {
      this.turnMovingFrames = 6;
    } else if (this.turnMovingFrames > 0) {
      this.turnMovingFrames--;
    }
    this.lastState = {
      x: this.x,
      y: this.y,
      mimicFacing,
      launcherCooldown: this.launcherCooldown,
    };

    const isInVision = room.enemies.some(
      (enemy) =>
        enemy.isProvidingVision() &&
        room.vision.isCreatureInVision(room, enemy, this),
    );
    if (!isInVision) this.lastUnseenPos = { x: this.x, y: this.y };

    const isOverlappingTunnel = room
      .getTilePositionsInRect(
        this.x - this.radius,
        this.y - this.radius,
        this.radius * 2,
        this.radius * 2,
      )
      .some((c) => room.isTunnel(c.x, c.y));
    if (room.hasTag(this.x, this.y, TileTagName.Tunnel)) {
      this.isInTunnel = true;
    } else if (!isOverlappingTunnel) {
      this.isInTunnel = false;
    }

    super.update(room);

    const direction = getDirection(this.faceAngle);
    let walkTagName = `walk-${direction}`;
    if (this.mimicTarget != null) {
      const { moveAnimationName } = getMimicProperties(this.mimicTarget);
      const mimicFacing = this.getMimicFacing();
      const mimicDirection = hasTileTag(this.mimicTarget, TileTagName.Suit)
        ? direction
        : mimicFacing === Facing.West
          ? "east"
          : Facing[mimicFacing].toLowerCase();
      if (moveAnimationName)
        walkTagName = `${moveAnimationName}-${mimicDirection}`;
    }
    this.walkFrame = this.updateWalk(
      PLAYER_SHEET,
      walkTagName,
      PLAYER_SPEED,
      PLAYER_FOOTSTEP_SOUNDS,
    );

    const tierDetectionTileRadius =
      [this.isMimicking() ? 9.5 : 24, 5.5, 2.5, 0.75, 0][
        this.mimicEvaluation?.tier ?? 0
      ] *
      (this.eggs.has(TileTagName.EggCamo) ? 0.75 : 1) *
      (this.carriedSpecimen ? 1.33 : 1);
    if (tierDetectionTileRadius < this.detectionTileRadius) {
      this.detectionTileRadius = tierDetectionTileRadius;
      this.detectionTileRadiusSpeed = 0;
    } else if (tierDetectionTileRadius > this.detectionTileRadius) {
      this.detectionTileRadiusSpeed += 0.1;
      this.detectionTileRadius = Math.min(
        this.detectionTileRadius + this.detectionTileRadiusSpeed,
        tierDetectionTileRadius,
      );
    } else {
      this.detectionTileRadiusSpeed = 0;
    }

    if (!this.alive) {
      this.deadFrames++;
      this.eating = undefined;
      this.interactableTile = undefined;
      this.stopMimic();
      for (const [tag, state] of this.eggs) {
        if (state === EggState.Pending) this.eggs.delete(tag);
      }
      this.carriedSpecimen = undefined;
      return;
    }
    this.deadFrames = 0;

    if (this.launcherCooldown > 0) this.launcherCooldown--;

    const isDecoyPressed =
      Input.Decoy.isJustPressed && this.eggs.has(TileTagName.EggDecoy);
    if (isDecoyPressed && this.mimicTarget == null) {
      const decoy = new Decoy(this.x, this.y);
      decoy.addVelocityForDistance(
        Math.cos(this.faceAngle) * room.tileSize,
        Math.sin(this.faceAngle) * room.tileSize,
      );
      room.addDecoy(decoy);
      playSound(REVERSE_MORPH_SOUND);
    } else if (isDecoyPressed && this.mimicTarget != null) {
      const tilePos = room.getTilePosInFront(
        this.x,
        this.y,
        getNearestFacing(this.faceAngle),
      );
      if (room.isWalkable(tilePos.x, tilePos.y)) {
        room.addTile(
          tilePos.x,
          tilePos.y,
          this.mimicTarget,
          this.getMimicFacing(),
        );
        playSound(REVERSE_MORPH_SOUND);
      } else {
        playSound(ERROR_SOUND);
      }
    }

    const facingPressed = Input.getFacingJustPressed();
    const d = Input.getDirection();
    const isTurned =
      (d.x !== 0 || d.y !== 0) &&
      getNearestFacing(Math.atan2(d.y, d.x)) !==
        getNearestFacing(this.faceAngle);

    const wasEating = this.eating;
    if (this.eating && this.eating.frames < EAT_DURATION / 2 && isTurned) {
      this.stopEating();
    }
    if (!this.eating && (d.x || d.y)) this.faceAngle = Math.atan2(d.y, d.x);
    if (Input.Eat.isJustPressed && !wasEating && !this.isMimicking()) {
      const tilePos = findInteractableTilePos(
        room,
        this.x,
        this.y,
        getNearestFacing(this.faceAngle),
      );
      const frontTilePos = room.getTilePosInFront(
        this.x,
        this.y,
        getNearestFacing(this.faceAngle),
      );
      if (
        this.carriedSpecimen &&
        room.isWalkable(frontTilePos.x, frontTilePos.y)
      ) {
        room.addTile(
          frontTilePos.x,
          frontTilePos.y,
          this.carriedSpecimen.tileId,
          Facing.East,
        );
        this.carriedSpecimen = undefined;
      } else if (!tilePos) {
        playSound(ERROR_SOUND);
      } else if (room.isEatable(tilePos.x, tilePos.y)) {
        this.startEating(tilePos);
      } else if (room.hasTag(tilePos.x, tilePos.y, TileTagName.MechSwitch)) {
        room.toggleMechSwitch(tilePos.x, tilePos.y);
      } else if (
        room.hasTag(tilePos.x, tilePos.y, TileTagName.Specimen) &&
        !this.carriedSpecimen
      ) {
        this.carriedSpecimen = {
          id: room.level.uid,
          tileId: room.getTileIdAt(tilePos.x, tilePos.y),
        };
        room.removeTile(tilePos.x, tilePos.y);
      }
    }

    const interactableTilePos =
      this.eating || this.isMimicking()
        ? undefined
        : findInteractableTilePos(
            room,
            this.x,
            this.y,
            getNearestFacing(this.faceAngle),
          );
    const lastInteractableTile = this.interactableTile;
    const isSameInteractableTile =
      interactableTilePos &&
      lastInteractableTile &&
      interactableTilePos.x === lastInteractableTile.tilePos.x &&
      interactableTilePos.y === lastInteractableTile.tilePos.y;
    this.interactableTile = interactableTilePos && {
      tilePos: interactableTilePos,
      frames: isSameInteractableTile ? lastInteractableTile.frames + 1 : 0,
    };
    if (
      !CINEMATIC &&
      interactableTilePos &&
      !isSameInteractableTile &&
      room.isMimicTarget(interactableTilePos.x, interactableTilePos.y)
    ) {
      playSound(EAT_PROMPT_SOUND);
    }

    if (this.eating) {
      this.updateEating(room);
      return;
    }

    const facing = getNearestFacing(this.faceAngle);
    if (Input.Action.isJustPressed) {
      this.toggleMimic(room);
    } else if (this.mimicHoldFrames != null) {
      if (!Input.Action.isPressed) {
        this.mimicHoldFrames = undefined;
        const selectedSlot = this.mimicMenu.getSelectedSlot();
        if (selectedSlot != null && !this.isMimicHoldAfterStopMimic) {
          this.startMimic(selectedSlot);
        }
      } else if (
        ++this.mimicHoldFrames >= (this.isMimicHoldAfterStopMimic ? 22 : 10)
      ) {
        this.mimicHoldFrames = undefined;
        this.mimicMenu.openTransformMenu(
          this.body,
          facing,
          this.mimicMemory,
          (slot) => this.startMimic(slot),
        );
      }
    } else if (this.mimicTarget != null) {
      if (isTurned) {
        this.mimicTarget = findTileIdWithFacing(this.mimicTarget, facing);
      }
      if (
        facingPressed != null &&
        hasTileTag(this.mimicTarget, TileTagName.Launcher) &&
        this.launcherCooldown === 0
      ) {
        room.addProjectile(new Projectile(this.x, this.y, facing, true));
        playSound(LAUNCHER_SOUND);
        playSound(SPEW_SOUND);
        this.launcherCooldown = LAUNCHER_COOLDOWN;
      }
    }

    this.mimicEvaluation =
      this.mimicTarget == null
        ? undefined
        : getMimicProperties(this.mimicTarget).evaluate(
            room,
            this,
            this.mimicEvaluation,
          );

    const speed =
      this.mimicTarget == null || this.isInTunnel
        ? PLAYER_SPEED
        : PLAYER_SPEED * getMimicProperties(this.mimicTarget).moveSpeedFactor;
    this.move(d.x * speed, d.y * speed);
  }

  render(room: Room) {
    this.view.visible = !this.won;
    this.glow.view.visible = !this.won;
    this.glow.view.alpha = 0.5 - 0.05 * (this.mimicEvaluation?.tier ?? 0);
    this.glow.render(this.x, this.y);

    let offsetY = 0;
    if (this.eating) {
      offsetY = this.eating.frames < 4 ? -1 : 0;
    } else if (this.isWalking) {
      offsetY = this.mimicTarget
        ? performance.now() % 300 >= 150
          ? -1
          : 0
        : this.walkFrame.progress >= 0.5
          ? 1
          : 0;
    }
    this.view.position.set(
      Math.round(this.x),
      Math.round(this.y) + Math.round(offsetY),
    );
    const scale = this.alive
      ? this.mimicGraphics.getSquashScale()
      : { x: 1, y: 1 };
    this.view.scale.set(scale.x, scale.y);

    this.specimenSprite.visible = !!this.carriedSpecimen;
    if (this.specimenSprite.visible) {
      this.specimenSprite.texture = findSpecimenTexture(performance.now());
    }

    let aimProgress: number | undefined;
    for (const guard of room.getGuards()) {
      const aim = guard.getAim(room);
      if (aim?.creature === this) {
        aimProgress = Math.max(aimProgress ?? 0, aim.progress);
      }
    }
    this.reticle.clear();
    if (aimProgress != null) {
      drawCircle(this.reticle, 0, 0, 16 - 15 * aimProgress ** 2, {
        color: RED,
      });
    }

    if (!this.alive) {
      const dieFrame = findFrameAt(DIE_FRAMES, (this.deadFrames * 1000) / FPS);
      this.body.texture = dieFrame?.texture ?? PLAYER_SHEET.textures["dead-0"];
    } else if (this.eating) {
      const facing = getNearestFacing(this.faceAngle);
      const eatDirection =
        facing === Facing.West ? "east" : Facing[facing].toLowerCase();
      const eatFrames = getTagFrames(PLAYER_SHEET, `eat-${eatDirection}`);
      const eatMs = eatFrames.reduce((sum, { time }) => sum + time, 0);
      const progress = this.eating.frames / EAT_DURATION;
      const eatFrame = findFrameAt(eatFrames, progress * eatMs);
      if (eatFrame) this.body.texture = eatFrame.texture;
    } else {
      const direction = getDirection(this.faceAngle);
      this.body.texture = this.isWalking
        ? this.walkFrame.texture
        : PLAYER_SHEET.textures[`idle-${direction}-0`];
    }

    const isWestward = isAngleWestward(this.faceAngle);
    this.body.scale.x = isWestward ? -1 : 1;
    this.body.visible =
      this.mimicTarget == null && !this.mimicGraphics.isTransforming();

    if (this.mimicTarget == null) {
      this.mimicGraphics.render();
      return;
    }

    const isLauncherFiring =
      hasTileTag(this.mimicTarget, TileTagName.Launcher) &&
      this.launcherCooldown > LAUNCHER_COOLDOWN - LAUNCHER_FIRING_DURATION;
    const tileId = isLauncherFiring
      ? findLauncherFiringTileId(this.mimicTarget)
      : this.mimicTarget;
    const isSuit = hasTileTag(this.mimicTarget, TileTagName.Suit);
    const mimicFacing = this.getMimicFacing();
    const isMimicFlipped = isSuit ? isWestward : mimicFacing === Facing.West;
    const { moveAnimationName, showsTileWhenNotMoving } = getMimicProperties(
      this.mimicTarget,
    );
    const showsMoveFrame =
      moveAnimationName && (this.isWalking || !showsTileWhenNotMoving);
    this.mimicGraphics.render({
      texture: showsMoveFrame ? this.walkFrame.texture : getTileTexture(tileId),
      isFlipped: isMimicFlipped,
      tier: this.mimicEvaluation?.tier ?? 0,
    });
  }

  isTargetable() {
    return this.alive && !this.won;
  }

  override collides() {
    return !this.won;
  }

  onShot(room: Room, fromX: number, fromY: number) {
    this.alive = false;
    const dart = new Dart(this.x, this.y, fromX, fromY, true);
    room.addDart(dart);
    this.view.addChild(dart.view);
    playSound(HIT_SOUND);
  }

  isMimicking() {
    return this.mimicTarget != null;
  }

  isEating() {
    return !!this.eating;
  }

  getInteractableTile() {
    return this.interactableTile;
  }

  getSaveData(): PlayerSaveData {
    return {
      mimicMemory: this.mimicMemory.map((mimicTarget) => mimicTarget ?? null),
      eatenMimicTargets: [...this.eatenMimicTargets],
      eggs: [...this.eggs.keys()],
      rescuedSpecimens: [...this.rescuedSpecimens],
      isMemoryFullDialogShown: this.isMemoryFullDialogShown,
    };
  }

  restoreSaveData(data: Partial<PlayerSaveData>) {
    if (data.mimicMemory) {
      for (let i = 0; i < this.mimicMemory.length; i++) {
        const mimicTarget = data.mimicMemory[i];
        this.mimicMemory[i] =
          mimicTarget != null &&
          hasTileTag(mimicTarget, TileTagName.MimicTarget)
            ? mimicTarget
            : undefined;
      }
    }

    if (data.eatenMimicTargets) {
      this.eatenMimicTargets.clear();
      for (const mimicTarget of data.eatenMimicTargets) {
        if (hasTileTag(mimicTarget, TileTagName.MimicTarget)) {
          this.eatenMimicTargets.add(mimicTarget);
        }
      }
    }

    if (data.eggs) {
      this.eggs.clear();
      for (const egg of data.eggs) {
        if (Object.values(TileTagName).includes(egg)) {
          this.eggs.set(egg, EggState.Got);
        }
      }
    }

    if (data.rescuedSpecimens) {
      this.rescuedSpecimens.clear();
      for (const uid of data.rescuedSpecimens) {
        if (findLevel(uid)) this.rescuedSpecimens.add(uid);
      }
    }

    if (data.isMemoryFullDialogShown != null) {
      this.isMemoryFullDialogShown = data.isMemoryFullDialogShown;
    }
  }

  getMimicMemory(): readonly (number | undefined)[] {
    return this.mimicMemory;
  }

  getLastMimicMemoryAddId() {
    return this.lastMimicMemoryAddId;
  }

  getEatenMimicTargets(): ReadonlySet<number> {
    return this.eatenMimicTargets;
  }

  getEggs(): ReadonlyMap<TileTagName, EggState> {
    return this.eggs;
  }

  unlockPendingEggs() {
    for (const [tag, state] of this.eggs) {
      if (state === EggState.Pending) this.eggs.set(tag, EggState.Got);
    }
  }

  isCarryingSpecimen() {
    return !!this.carriedSpecimen;
  }

  hasFiredRecently() {
    return LAUNCHER_COOLDOWN - this.launcherCooldown < 40;
  }

  rescueCarriedSpecimen() {
    if (!this.carriedSpecimen) return;
    this.rescuedSpecimens.add(this.carriedSpecimen.id);
    this.carriedSpecimen = undefined;
  }

  getRescuedSpecimens(): ReadonlySet<number> {
    return this.rescuedSpecimens;
  }

  getMimicTarget() {
    return this.mimicTarget;
  }

  setMimicTarget(mimicTarget: number | undefined) {
    this.mimicTarget = mimicTarget;
  }

  getMimicFacing() {
    const { mimicTarget } = this;
    if (mimicTarget == null || hasTileTag(mimicTarget, TileTagName.Suit)) {
      return getNearestFacing(this.faceAngle);
    }

    const isFlippedEast =
      getNearestFacing(this.faceAngle) === Facing.West &&
      hasTileTag(mimicTarget, TileTagName.Facing + Facing[Facing.East]);
    return isFlippedEast ? Facing.West : getTileFacing(mimicTarget);
  }

  isMoving(room: Room) {
    const { x, y, mimicFacing, launcherCooldown } = this.lastState;
    const hasFired = this.launcherCooldown > launcherCooldown;
    return (
      Math.hypot(this.x - x, this.y - y) >= 0.15 ||
      Math.hypot(
        this.x - this.lastUnseenPos.x,
        this.y - this.lastUnseenPos.y,
      ) >=
        0.125 * room.tileSize ||
      (this.mimicTarget == null ? undefined : this.getMimicFacing()) !==
        mimicFacing ||
      this.turnMovingFrames > 0 ||
      hasFired
    );
  }

  isRecognizable(room: Room, distance: number) {
    return (
      !this.isMimicking() ||
      distance <= room.tileSize * 1.0 ||
      this.isMoving(room) ||
      this.hasFiredRecently()
    );
  }

  getDetectionTileRadius() {
    return this.detectionTileRadius;
  }

  resetDetectionTileRadius() {
    this.detectionTileRadius = 24;
    this.detectionTileRadiusSpeed = 0;
  }

  protected override canWalk(room: Room, x: number, y: number): boolean {
    if (room.getTileIndex(x, y) == null) return true;
    if (
      this.mimicTarget == null ||
      !hasTileTag(this.mimicTarget, TileTagName.Foldable)
    ) {
      return super.canWalk(room, x, y);
    }

    if (room.hasTag(x, y, TileTagName.Tunnel)) return true;
    if (room.hasTag(x, y, TileTagName.TunnelExit)) return this.isInTunnel;
    return super.canWalk(room, x, y);
  }

  private toggleMimic(room: Room) {
    if (room.isTunnel(this.x, this.y)) return;

    if (this.isMimicking()) {
      this.stopMimic();
      this.mimicGraphics.startReverseMorph();
      playSound(REVERSE_MORPH_SOUND);
      if (this.mimicMemory.filter((t) => t != null).length > 1) {
        this.mimicHoldFrames = 0;
        this.isMimicHoldAfterStopMimic = true;
      }
    } else if (this.mimicMemory.filter((t) => t != null).length === 1) {
      this.startMimic(this.mimicMemory.findIndex((t) => t != null));
    } else if (this.mimicMemory.some((t) => t != null)) {
      this.mimicHoldFrames = 0;
      this.isMimicHoldAfterStopMimic = false;
    }
  }

  private startMimic(slot: number) {
    const mimicTarget = this.mimicMemory[slot];
    if (mimicTarget == null) return;

    this.mimicTarget = findTileIdWithFacing(
      mimicTarget,
      getNearestFacing(this.faceAngle),
    );
    this.mimicGraphics.startMorph();
    playSound(MORPH_SOUND);
  }

  private startEating(tilePos: { x: number; y: number }) {
    this.eating = {
      startX: this.x,
      startY: this.y,
      tilePos,
      frames: 0,
      sound: playSound(EAT_SOUND),
    };
  }

  private updateEating(room: Room) {
    const { eating } = this;
    if (!eating) return;

    const { startX, startY, tilePos } = eating;
    const progress = ++eating.frames / EAT_DURATION;
    // don't end at exact tile so T4 is not easy
    const posProgress =
      Math.min(1, progress / 0.2) ** 0.5 * -0.2 + progress ** 2 * 1.3;
    this.x = startX + (tilePos.x - startX) * posProgress;
    this.y = startY + (tilePos.y - startY) * posProgress;

    if (progress < 1) return;
    this.eating = undefined;
    const dirX = Math.cos(this.faceAngle);
    const dirY = Math.sin(this.faceAngle);
    room.particles.addEatParticles(
      this.x + dirX * room.tileSize * 0.3,
      this.y + dirY * room.tileSize * 0.3,
      dirX,
      dirY,
    );
    const eggTag = [
      TileTagName.EggMap,
      TileTagName.EggCamo,
      TileTagName.EggDecoy,
    ].find((tag) => room.hasTag(tilePos.x, tilePos.y, tag));
    if (eggTag) {
      this.eggs.set(eggTag, EggState.Pending);
      room.removeTile(tilePos.x, tilePos.y);
      playSound(SWALLOW_SOUND);
      return;
    }
    this.eatMimicTarget(room, tilePos);
  }

  private stopEating() {
    if (!this.eating) return;

    const { startX, startY, sound } = this.eating;
    this.x = startX;
    this.y = startY;
    if (sound) Promise.resolve(sound).then((instance) => instance.stop());
    this.eating = undefined;
  }

  private eatMimicTarget(room: Room, tilePos: { x: number; y: number }) {
    const mimicTarget = findTileIdWithFacing(
      room.getTileIdAt(tilePos.x, tilePos.y),
      room.getFacingAt(tilePos.x, tilePos.y),
    );
    this.eatenMimicTargets.add(findTileIdWithFacing(mimicTarget, Facing.East));
    room.removeTile(tilePos.x, tilePos.y);
    playSound(SWALLOW_SOUND);
    if (this.isInMemory(mimicTarget)) return;

    const emptySlot = this.mimicMenu.selectEmptySlot(this.mimicMemory);
    if (emptySlot == null) {
      const openReplaceMenu = () =>
        this.mimicMenu.openReplaceMenu(
          this.body,
          getNearestFacing(this.faceAngle),
          this.mimicMemory,
          (slot) => {
            this.mimicMemory[slot] = mimicTarget;
            this.lastMimicMemoryAddId++;
            if (!CINEMATIC) playSound(GET_SOUND);
          },
        );
      if (this.isMemoryFullDialogShown) {
        openReplaceMenu();
      } else {
        this.isMemoryFullDialogShown = true;
        this.dialog.show(
          {
            mode: "player",
            content: createBitmapText(
              "i can't hold any more morphs\ni will FORGET one to make room",
            ),
          },
          openReplaceMenu,
        );
      }
      return;
    }
    this.mimicMemory[emptySlot] = mimicTarget;
    this.lastMimicMemoryAddId++;
    if (!CINEMATIC) playSound(GET_SOUND);
  }

  isInMemory(tileId: number) {
    return this.mimicMemory.some(
      (t) =>
        t != null &&
        findTileIdWithFacing(t, Facing.East) ===
          findTileIdWithFacing(tileId, Facing.East),
    );
  }

  private stopMimic() {
    this.mimicTarget = undefined;
    this.mimicGraphics.stopMorph();
  }
}

function getNearestFacing(angle: number): Facing {
  const absAngle = Math.abs(angle);
  if (absAngle <= Math.PI / 4) return Facing.East;
  if (absAngle >= (Math.PI * 3) / 4) return Facing.West;
  return angle > 0 ? Facing.South : Facing.North;
}
