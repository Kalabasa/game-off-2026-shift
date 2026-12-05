import {
  Assets,
  type FrameObject,
  Spritesheet,
  type SpritesheetData,
  type SpritesheetFrameData,
  type Texture,
} from "pixi.js";
import { Preconditions } from "./preconditions";

const DIR_TAGS = ["south", "southeast", "east", "northeast", "north"] as const;

export async function loadSpritesheet(url: string, data: object) {
  const sheet = new Spritesheet(
    await Assets.load<Texture>({ src: url, data: { scaleMode: "nearest" } }),
    data as SpritesheetData,
  );
  await sheet.parse();
  return sheet;
}

export function getTagFrames(
  sheet: Spritesheet,
  tagName: string,
  layerName?: string,
): FrameObject[] {
  const tag = Preconditions.require(
    Preconditions.require(sheet.data.meta.frameTags).find(
      (tag) => tag.name === tagName,
    ),
  );
  return Array.from({ length: tag.to - tag.from + 1 }, (_, i) => {
    const name = layerName ? `${layerName}-${tagName}-${i}` : `${tagName}-${i}`;
    const { duration } = sheet.data.frames[name] as SpritesheetFrameData & {
      duration: number;
    };
    return { texture: sheet.textures[name], time: duration };
  });
}

export function getTagRepeat(sheet: Spritesheet, tagName: string) {
  const tag = Preconditions.require(
    Preconditions.require(sheet.data.meta.frameTags).find(
      (tag) => tag.name === tagName,
    ),
  ) as { repeat?: string };
  return tag.repeat == null ? undefined : Number(tag.repeat);
}

export function findRepeatedFrameAt(
  frames: FrameObject[],
  repeat: number | undefined,
  elapsedMs: number,
) {
  const loopMs = frames.reduce((sum, { time }) => sum + time, 0);
  if (repeat != null && elapsedMs >= loopMs * repeat) return undefined;
  return findLoopedFrameAt(frames, elapsedMs).frame;
}

export function findFrameAt(frames: FrameObject[], elapsedMs: number) {
  let frameEndMs = 0;
  return frames.find(({ time }) => {
    frameEndMs += time;
    return elapsedMs < frameEndMs;
  });
}

export function findLoopedFrameAt(frames: FrameObject[], elapsedMs: number) {
  const loopMs = frames.reduce((sum, { time }) => sum + time, 0);
  let frameMs = elapsedMs % loopMs;
  const frame = Preconditions.require(
    frames.find(({ time }) => {
      if (frameMs < time) return true;
      frameMs -= time;
      return false;
    }),
  );
  return { frame, progress: frameMs / frame.time };
}

export function getDirTag(angle: number) {
  const eastwardAngle = Math.atan2(Math.sin(angle), Math.abs(Math.cos(angle)));
  return DIR_TAGS[Math.round((Math.PI / 2 - eastwardAngle) / (Math.PI / 4))];
}

export function isAngleWestward(angle: number) {
  return Math.cos(angle) < -Math.sin(Math.PI / 8);
}
