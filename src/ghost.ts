import { Color, Graphics, type Texture } from "pixi.js";
import { AlertState, ICONS_SHEET, MIN_TARGET_P } from "./guard";
import { CINEMATIC } from "./constants";
import type { Room } from "./room";

const SHOW_ON_CINEMATIC = false;

const GHOST_ALERT_ICON = ICONS_SHEET.textures["ghost-alert-0"];
const GHOST_SUS_ICON = ICONS_SHEET.textures["ghost-sus-0"];
const FOOTSTEP_ICON = ICONS_SHEET.textures["ghost-footstep-0"];

interface Footstep {
  x: number;
  y: number;
  angle: number;
  steps: number;
}

interface Icon {
  texture: Texture;
  x: number;
  y: number;
  angle: number;
  steps: number;
  lastShownSeconds: number;
}

export class Ghosts {
  readonly view = new Graphics({ blendMode: "add" });
  private readonly footsteps = new WeakMap<
    { x: number; y: number },
    Footstep[]
  >();
  private readonly lastShownIcons = new Map<string, Icon>();

  render(room: Room) {
    if (
      (!SHOW_ON_CINEMATIC && CINEMATIC) ||
      !room.player.alive ||
      room.player.won
    ) {
      this.view.clear();
      return;
    }

    const ghosts = room.getGuards().flatMap((guard) => {
      const alertState = guard.getAlertState();
      const anchor = guard.getTargetAnchor();
      return anchor && alertState !== AlertState.Idle
        ? [{ alertState, anchor }]
        : [];
    });
    const footsteps = ghosts
      .flatMap(({ anchor }) =>
        this.getFootsteps(room, anchor).map((footstep) => ({
          ...footstep,
          dist: Math.hypot(footstep.x - anchor.x, footstep.y - anchor.y),
        })),
      )
      .sort((a, b) => a.dist - b.dist);

    const icons = [
      ...ghosts
        .filter(({ alertState }) => alertState === AlertState.Alert)
        .map(({ anchor }) => ({
          texture: GHOST_ALERT_ICON,
          ...room.getTilePos(anchor.x, anchor.y),
          angle: 0,
          steps: 0,
        })),
      ...ghosts
        .filter(({ alertState }) => alertState === AlertState.Sus)
        .map(({ anchor }) => ({
          texture: CINEMATIC ? GHOST_ALERT_ICON : GHOST_SUS_ICON,
          ...room.getTilePos(anchor.x, anchor.y),
          angle: 0,
          steps: 0,
        })),
      ...footsteps.map(({ x, y, angle, steps }) => ({
        texture: FOOTSTEP_ICON,
        x,
        y,
        angle,
        steps,
      })),
    ];

    const seconds = performance.now() / 1000;
    const occupiedTiles = new Set<string>();
    const playerTilePos = room.getTilePos(room.player.x, room.player.y);
    for (const icon of icons) {
      const tilePos = room.getTilePos(icon.x, icon.y);
      const tileKey = `${tilePos.x},${tilePos.y}`;
      if (
        occupiedTiles.has(tileKey) ||
        (tilePos.x === playerTilePos.x && tilePos.y === playerTilePos.y) ||
        room.field.getMaxProbabilityInTile(icon.x, icon.y) <= MIN_TARGET_P / 2
      ) {
        continue;
      }
      occupiedTiles.add(tileKey);
      this.lastShownIcons.set(tileKey, { ...icon, lastShownSeconds: seconds });
    }

    this.view.clear();
    for (const [tileKey, icon] of this.lastShownIcons) {
      const lingerDuration = 0.1;
      const lingerSeconds = seconds - icon.lastShownSeconds;
      if (lingerSeconds > lingerDuration) {
        this.lastShownIcons.delete(tileKey);
        continue;
      }

      const { texture, x, y, angle, steps } = icon;
      const wave =
        0.6 - 0.4 * Math.cos(Math.PI * seconds - (2 * Math.PI * steps) / 8);
      const fade = 1 - lingerSeconds / lingerDuration;
      const brightness = Math.round(wave * fade * 4) / 4;
      const tint = new Color([brightness, brightness, brightness]);
      this.view
        .save()
        .rotateTransform(angle)
        .translateTransform(x, y)
        .texture(texture, tint, -texture.width / 2, -texture.height / 2)
        .restore();
    }
  }

  private getFootsteps(room: Room, anchor: { x: number; y: number }) {
    const cachedFootsteps = this.footsteps.get(anchor);
    if (cachedFootsteps) return cachedFootsteps;

    const footsteps = new Map<string, Footstep>();
    for (const path of findPathsToEscapePoints(room, anchor.x, anchor.y, 4)) {
      for (let i = 1; i < Math.min(path.length, 4); i++) {
        const from = path[i - 1];
        const to = path[i];
        footsteps.set(`${to.x},${to.y}`, {
          x: to.x,
          y: to.y,
          angle: Math.atan2(to.y - from.y, to.x - from.x),
          steps: i,
        });
      }
    }
    const anchorFootsteps = [...footsteps.values()];
    this.footsteps.set(anchor, anchorFootsteps);
    return anchorFootsteps;
  }
}

function findPathsToEscapePoints(
  room: Room,
  x: number,
  y: number,
  maxSteps: number,
) {
  return room.pathfinder
    .findPathsWithinSteps(x, y, maxSteps)
    .filter(({ path, isAtEdge, hasUnreachedNeighbor }) => {
      const tilePos = path[path.length - 1];
      const s = room.tileSize;
      const isWallNorth = room.isWall(tilePos.x, tilePos.y - s);
      const isWallSouth = room.isWall(tilePos.x, tilePos.y + s);
      const isWallWest = room.isWall(tilePos.x - s, tilePos.y);
      const isWallEast = room.isWall(tilePos.x + s, tilePos.y);
      const isCorner =
        (isWallNorth || isWallSouth) && (isWallWest || isWallEast);

      return (
        isAtEdge ||
        isCorner ||
        (path.length - 1 === maxSteps && hasUnreachedNeighbor)
      );
    })
    .map(({ path }) => path)
    .sort((a, b) => getDistanceFromStart(b) - getDistanceFromStart(a))
    .slice(0, 4);

  function getDistanceFromStart(path: { x: number; y: number }[]) {
    const end = path[path.length - 1];
    return Math.hypot(end.x - x, end.y - y);
  }
}
