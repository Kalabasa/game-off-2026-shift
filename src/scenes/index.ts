import type { Dialog } from "../dialog";
import type { Player } from "../player";
import type { Room } from "../room";
import { awakeScene } from "./awake";
import { blendingInScene } from "./blending_in";
import { camoScene } from "./camo";
import { decoyScene } from "./decoy";
import { detectionScene } from "./detection";
import { firstEatScene } from "./first_eat";
import { learnedTypeScene } from "./learned_type";
import { mapScene } from "./map";
import { potentialHintScene } from "./potential_hint";
import { roomBlockScene } from "./room_block";
import { secondEatScene } from "./second_eat";
import { shippingIntroScene } from "./shipping_intro";
import { specimenScene } from "./specimen";

export type Scene = {
  update(room: Room, dialog: Dialog): void;
  getSaveData?(): boolean;
  restoreSaveData?(data: boolean | undefined, player: Player): void;
};

export type ScenesSaveData = Record<string, boolean>;

export const scenes: Record<string, Scene> = {
  awake: awakeScene,
  firstEat: firstEatScene,
  secondEat: secondEatScene,
  learnedType: learnedTypeScene,
  blendingIn: blendingInScene,
  detection: detectionScene,
  map: mapScene,
  camo: camoScene,
  decoy: decoyScene,
  shippingIntro: shippingIntroScene,
  specimen: specimenScene,
  roomBlock: roomBlockScene,
  potentialHint: potentialHintScene,
};

export function getScenesSaveData(): ScenesSaveData {
  const data: ScenesSaveData = {};
  for (const [name, scene] of Object.entries(scenes)) {
    if (scene.getSaveData) data[name] = scene.getSaveData();
  }
  return data;
}

export function restoreScenesSaveData(
  data: Partial<ScenesSaveData>,
  player: Player,
) {
  for (const [name, scene] of Object.entries(scenes)) {
    scene.restoreSaveData?.(data[name], player);
  }
}
