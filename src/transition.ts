import { Sprite, Texture } from "pixi.js";

export class Transition {
  readonly view = new Sprite({
    texture: Texture.WHITE,
    blendMode: "subtract",
  });
  private fade:
    | {
        frame: number;
        fadeOutFrames: number;
        holdFrames: number;
        fadeInFrames: number;
        onBlack?: () => void;
        pausesGame: boolean;
      }
    | undefined;

  fadeThroughBlack(onBlack: () => void) {
    this.fade = {
      frame: 0,
      fadeOutFrames: 30,
      holdFrames: 0,
      fadeInFrames: 30,
      onBlack,
      pausesGame: true,
    };
  }

  cutToBlack(frames: number) {
    this.fade = {
      frame: 0,
      fadeOutFrames: 0,
      holdFrames: frames - 12,
      fadeInFrames: 12,
      pausesGame: true,
    };
  }

  fadeToBlack(frames: number) {
    this.fade = {
      frame: 0,
      fadeOutFrames: frames,
      holdFrames: Infinity,
      fadeInFrames: 0,
      pausesGame: false,
    };
  }

  shouldPauseGame() {
    return !!this.fade?.pausesGame;
  }

  update() {
    if (!this.fade) return;

    this.fade.frame++;
    const { frame, fadeOutFrames, holdFrames, fadeInFrames } = this.fade;
    if (frame === fadeOutFrames) this.fade.onBlack?.();
    if (frame > fadeOutFrames + holdFrames + fadeInFrames) {
      this.fade = undefined;
    }
  }

  render() {
    this.view.visible = !!this.fade;
    if (!this.fade) return;

    const { frame, fadeOutFrames, holdFrames, fadeInFrames } = this.fade;
    const framesToEnd = fadeOutFrames + holdFrames + fadeInFrames - frame;
    const black =
      frame < fadeOutFrames
        ? frame / fadeOutFrames
        : framesToEnd < fadeInFrames
          ? framesToEnd / fadeInFrames
          : 1;
    const steps = Math.min(
      6,
      4 + Math.floor(Math.max(fadeOutFrames, fadeInFrames) / 15),
    );
    const gray = Math.ceil(black * steps) / steps;
    this.view.tint = [gray, gray, gray];
  }
}
