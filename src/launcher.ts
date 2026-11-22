import { Sprite } from "pixi.js";
import { Sound } from "@pixi/sound";
import projectileSheetData from "../assets/generated/projectile.json";
import projectileSheetUrl from "../assets/generated/projectile.png?url";
import ballBounceUrl from "../assets/ball_bounce.wav?url";
import eggSplatUrl from "../assets/egg_splat.wav?url";
import { loadSpritesheet } from "./animation";
import { TileTagName, type Facing } from "./constants";
import {
  findLauncherFiringTileId,
  getTileTexture,
  type Room,
} from "./room";

export const LAUNCHER_FIRE_INTERVAL = 120;
export const LAUNCHER_FIRING_DURATION = 15;

const PROJECTILE_SHEET = await loadSpritesheet(
  projectileSheetUrl,
  projectileSheetData,
);
const BALL_BOUNCE_SOUND = Sound.from({ url: ballBounceUrl, preload: true });
const EGG_SPLAT_SOUND = Sound.from({ url: eggSplatUrl, preload: true });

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
        new Projectile((sprite.x + front.x) / 2, (sprite.y + front.y) / 2, facing, false),
      );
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
    if (this.x < 0 || this.y < 0 || this.x >= pxWid || this.y >= pxHei)
      return true;

    const nx = this.x + this.dx;
    const ny = this.y + this.dy;
    const isHittingEnemy =
      this.isEgg &&
      room.enemies.some(
        (enemy) =>
          Math.abs(nx - enemy.x) < enemy.radius &&
          Math.abs(ny - enemy.y) < enemy.radius,
      );
    if (
      isHittingEnemy ||
      (!room.isWalkable(nx, ny) && !room.hasTag(nx, ny, TileTagName.Table))
    ) {
      if (this.isEgg) {
        EGG_SPLAT_SOUND.play();
        if (isHittingEnemy || room.field.getExposureAt(this.x, this.y) > 0) {
          let { x, y } = this;
          while (
            x >= 0 &&
            y >= 0 &&
            x < pxWid &&
            y < pxHei &&
            (room.isWalkable(x, y) || room.hasTag(x, y, TileTagName.Table))
          ) {
            room.field.add(x, y, 0.05);
            x -= Math.sign(this.dx) * room.field.cellSize;
            y -= Math.sign(this.dy) * room.field.cellSize;
          }
        } else {
          room.field.add(this.x, this.y, 0.05);
        }
      } else {
        BALL_BOUNCE_SOUND.play();
      }
      return true;
    }
    this.x = nx;
    this.y = ny;
    this.time++;
    return false;
  }

  render() {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    this.view.rotation = Math.floor(this.time / 6) * (Math.PI / 2);
  }
}
