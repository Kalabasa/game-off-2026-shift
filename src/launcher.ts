import { Sprite } from "pixi.js";
import {
  BALL_BOUNCE_SOUND,
  EGG_SPLAT_SOUND,
  LAUNCHER_SOUND,
  playSound,
} from "./sound";
import projectileSheetData from "../assets/generated/projectile.json";
import projectileSheetUrl from "../assets/generated/projectile.png?url";
import { loadSpritesheet } from "./animation";
import { runDelayed } from "./clock";
import { TileTagName, type Facing } from "./constants";
import { findLauncherFiringTileId, getTileTexture, type Room } from "./room";

export const LAUNCHER_FIRE_INTERVAL = 120;
export const LAUNCHER_FIRING_DURATION = 15;

const PROJECTILE_SHEET = await loadSpritesheet(
  projectileSheetUrl,
  projectileSheetData,
);

export class Launchers {
  private time = 0;

  constructor(private readonly sprites: Sprite[]) {}

  update(room: Room) {
    this.time++;
    if (this.time % LAUNCHER_FIRE_INTERVAL !== 0) return;

    for (const sprite of this.sprites) {
      if (sprite.destroyed) continue;
      const facing = room.getFacingAt(sprite.x, sprite.y);
      const front = room.getTilePosInFront(sprite.x, sprite.y, facing);
      room.addProjectile(
        new Projectile(
          (sprite.x + front.x) / 2,
          (sprite.y + front.y) / 2,
          facing,
          false,
        ),
      );
      playSound(LAUNCHER_SOUND);
    }
  }

  render(room: Room) {
    const isLauncherFiring =
      this.time >= LAUNCHER_FIRE_INTERVAL &&
      this.time % LAUNCHER_FIRE_INTERVAL < LAUNCHER_FIRING_DURATION;
    for (const sprite of this.sprites) {
      if (sprite.destroyed) continue;
      const tileId = room.getTileIdAt(sprite.x, sprite.y);
      sprite.texture = getTileTexture(
        isLauncherFiring ? findLauncherFiringTileId(tileId) : tileId,
      );
    }
  }
}

export class Projectile {
  readonly view = new Sprite({ anchor: 0.5 });
  private readonly dx: number;
  private readonly dy: number;
  private time = 0;
  private seen = false;

  constructor(
    public x: number,
    public y: number,
    facing: Facing,
    private readonly isEgg: boolean,
  ) {
    this.view.texture = PROJECTILE_SHEET.textures[isEgg ? "egg-0" : "ball-0"];
    const angle = (facing * Math.PI) / 2;
    this.dx = Math.round(Math.cos(angle)) * 2;
    this.dy = Math.round(Math.sin(angle)) * 2;
  }

  update(room: Room): boolean {
    const { pxWid, pxHei } = room.level;
    if (this.x < 0 || this.y < 0 || this.x >= pxWid || this.y >= pxHei) {
      if (this.seen) {
        let { x, y } = this;
        runDelayed(60, () => {
          this.revealTrail(x - this.dx, y - this.dy, room);
        });
      }
      return true;
    }

    const nx = this.x + this.dx;
    const ny = this.y + this.dy;

    const isHittingEnemy =
      this.isEgg &&
      room.enemies.some(
        (enemy) =>
          Math.abs(nx - enemy.x) < enemy.radius &&
          Math.abs(ny - enemy.y) < enemy.radius,
      );

    const exposed = room.field.getExposureAt(this.x, this.y) > 0;
    if (!this.seen && (isHittingEnemy || exposed)) {
      this.seen = true;
    }

    if (isHittingEnemy || !canFlyThrough(room, nx, ny)) {
      if (this.isEgg) {
        playSound(EGG_SPLAT_SOUND);
        room.particles.addEggSplat(
          this.x,
          this.y,
          -Math.sign(this.dx),
          -Math.sign(this.dy),
        );
        room.field.add(this.x, this.y, 0.15);
        if (this.seen) {
          let { x, y } = this;
          runDelayed(isHittingEnemy ? 0 : 60, () => {
            this.revealTrail(x, y, room);
          });
        }
      } else {
        playSound(BALL_BOUNCE_SOUND);
      }
      return true;
    }

    if (this.isEgg && exposed) {
      runDelayed(6, () => {
        room.field.add(nx, ny, 0.1);
      });
    }

    this.x = nx;
    this.y = ny;
    this.time++;

    return false;
  }

  private revealTrail(x: number, y: number, room: Room) {
    const { pxWid, pxHei } = room.level;
    while (
      x >= 0 &&
      y >= 0 &&
      x < pxWid &&
      y < pxHei &&
      canFlyThrough(room, x, y)
    ) {
      room.field.add(x, y, 0.01);
      x -= Math.sign(this.dx) * room.field.cellSize;
      y -= Math.sign(this.dy) * room.field.cellSize;
    }
  }

  render() {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    this.view.rotation = Math.floor(this.time / 6) * (Math.PI / 2);
  }
}

function canFlyThrough(room: Room, x: number, y: number): boolean {
  return (
    room.getTileIndex(x, y) == null ||
    room.isWalkable(x, y) ||
    room.hasTag(x, y, TileTagName.LowObstacle)
  );
}
