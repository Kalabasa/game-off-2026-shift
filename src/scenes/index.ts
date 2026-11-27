import type { Dialog } from "../dialog";
import type { Room } from "../room";
import { awakeScene } from "./awake";
import { blendingInScene } from "./blending_in";
import { camoScene } from "./camo";
import { decoyScene } from "./decoy";
import { firstEatScene } from "./first_eat";
import { firstEatOfTypeScene } from "./first_eat_of_type";
import { mapScene } from "./map";
import { secondEatScene } from "./second_eat";
import { shippingIntroScene } from "./shipping_intro";
import { specimenScene } from "./specimen";

export type Scene = {
  update(room: Room, dialog: Dialog): void;
};

export const scenes: Scene[] = [
  awakeScene,
  firstEatScene,
  secondEatScene,
  firstEatOfTypeScene,
  blendingInScene,
  mapScene,
  camoScene,
  decoyScene,
  shippingIntroScene,
  specimenScene,
];
