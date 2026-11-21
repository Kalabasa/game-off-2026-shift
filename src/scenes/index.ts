import type { Dialog } from "../dialog";
import { awakeScene } from "./awake";

export type Scene = {
  update(dialog: Dialog): void;
};

export const scenes: Scene[] = [awakeScene];
