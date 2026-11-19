import { Sprite } from "pixi.js";
import forkliftSheetData from "../assets/generated/forklift.json";
import forkliftSheetUrl from "../assets/generated/forklift.png?url";
import {
  findLoopedFrameAt,
  getDirection,
  getTagFrames,
  isAngleWestward,
  loadSpritesheet,
} from "./animation";
import { Facing, TileTagName } from "./constants";
import type { Room } from "./room";
import { Walker } from "./walker";

const FORKLIFT_SPEED = 0.2;

const FORKLIFT_SHEET = await loadSpritesheet(
  forkliftSheetUrl,
  forkliftSheetData,
);

export class Forklift extends Walker {
  protected readonly dampenFactor = 0.8;
  protected readonly moveFactor = 0.1;
  readonly view = new Sprite({ anchor: 0.5 });
  private time = 0;
  private facing = Facing.South;
  private path: { x: number; y: number; facing: Facing }[] = [];
  private target: { x: number; y: number } | null = null;
  private isCarrying = false;

  constructor(
    x: number,
    y: number,
    width: number,
    height: number,
    private readonly dropoff: { x: number; y: number },
  ) {
    super(x, y, width, height);
  }

  update(room: Room) {
    super.update(room);
    this.time++;

    while (this.path.length && Math.hypot(this.path[0].x - this.x, this.path[0].y - this.y) < 1) {
      this.path.shift();
    }
    const next = this.path[0];
    if (next) {
      const dx = next.x - this.x;
      const dy = next.y - this.y;
      const dist = Math.hypot(dx, dy);
      this.facing = next.facing;
      this.move((dx / dist) * FORKLIFT_SPEED, (dy / dist) * FORKLIFT_SPEED);
      return;
    }

    if (this.target) {
      const { x, y } = this.target;
      if (this.isCarrying) {
        this.isCarrying = false;
      } else if (room.hasTag(x, y, TileTagName.Crate)) {
        if (room.countTilesWithTag(TileTagName.Crate) > 2) {
          room.removeTile(x, y);
        }
        this.isCarrying = true;
      }
      this.target = null;
      return;
    }

    const found = room.findVehiclePath(this.x, this.y, this.facing, (x, y, facing) =>
      this.isCarrying
        ? x === this.dropoff.x && y === this.dropoff.y && facing === Facing.North
        : room.hasTag(x, y, TileTagName.Crate),
    );
    if (!found) return;
    this.path = found.path;
    this.target = found.target;
  }

  render() {
    this.view.position.set(Math.round(this.x), Math.round(this.y));
    const faceAngle = (this.facing * Math.PI) / 2;
    const { frame } = findLoopedFrameAt(
      getTagFrames(FORKLIFT_SHEET, getDirection(faceAngle)),
      (this.time * 1000) / 60,
    );
    this.view.texture = frame.texture;
    this.view.scale.x = isAngleWestward(faceAngle) ? -1 : 1;
  }
}
