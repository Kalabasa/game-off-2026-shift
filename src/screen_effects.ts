import { CanvasSource, Container, Rectangle, Sprite, Texture } from "pixi.js";
import { AlertState } from "./guard";
import { Preconditions } from "./preconditions";
import type { Room } from "./room";

const VIGNETTE_END = 0.3;
const VIGNETTE_START = -0.4;
const vignetteCanvas = new OffscreenCanvas(256, 256);
const vignetteImageData = new ImageData(256, 256);
for (let row = 0; row < 256; row++) {
  for (let column = 0; column < 256; column++) {
    const dx = (column + 0.5) / 128 - 1;
    const dy = (row + 0.5) / 128 - 1;
    const distanceFromEdge = 1 - (dx ** 4 + dy ** 4) ** (1 / 4);
    const brightness =
      Math.min(
        Math.max(
          (VIGNETTE_END - distanceFromEdge) / (VIGNETTE_END - VIGNETTE_START),
          0.2,
        ),
        0.9,
      ) ** 2;
    vignetteImageData.data.set(
      [brightness * 255, brightness * 255, brightness * 255, 255],
      (row * 256 + column) * 4,
    );
  }
}
Preconditions.require(vignetteCanvas.getContext("2d")).putImageData(
  vignetteImageData,
  0,
  0,
);
const VIGNETTE_TEXTURE = new Texture({
  source: new CanvasSource({ resource: vignetteCanvas }),
});

export class ScreenEffects {
  readonly view = new Container();
  private readonly zoomedGameTexture: Texture;
  private readonly zoomedGameSprite: Sprite;
  private readonly vignette = new Vignette();
  private readonly bounds = new Rectangle();
  private zoom = 0.991;

  constructor(gameTexture: Texture) {
    this.zoomedGameTexture = new Texture({
      source: gameTexture.source,
      frame: new Rectangle(0, 0, gameTexture.width, gameTexture.height),
      dynamic: true,
    });
    this.zoomedGameSprite = new Sprite(this.zoomedGameTexture);
    this.view.addChild(this.zoomedGameSprite, this.vignette.view);
  }

  fit(x: number, y: number, width: number, height: number) {
    this.bounds.set(x, y, width, height);
    this.vignette.view.position.set(x, y);
    this.vignette.view.setSize(width, height);
  }

  resetZoom() {
    this.zoom = 0.991;
  }

  update(room: Room, isVisualFxOn: boolean) {
    this.vignette.update(room);
    if (!isVisualFxOn) {
      this.zoom = 1;
      return;
    }

    const dangerIndex = Math.max(
      AlertState.Idle,
      ...room.getGuards().map((guard) => guard.getAlertState()),
    );
    const aimProgress = Math.max(
      0,
      ...room
        .getGuards()
        .map((guard) => guard.getAim(room))
        .filter((aim) => aim?.creature === room.player && aim.progress > 0)
        .map((aim) => aim?.progress ?? 0),
    );
    const targetZoom =
      Math.max(
        [0.991, 0.991, 0.994, 1, 1.01][
          room.player.mimicEvaluation?.playerIndicator ?? 0
        ],
        [0, 0.992, 0.996][dangerIndex],
      ) +
      aimProgress * 0.02;
    const dLogZoom = Math.log(targetZoom / this.zoom);
    this.zoom *= Math.exp(
      Math.sign(dLogZoom) *
        Math.min(dLogZoom > 0 ? 0.001 : 0.00001, Math.abs(dLogZoom)),
    );
  }

  render(isVisualFxOn: boolean) {
    this.vignette.view.visible = isVisualFxOn;
    this.vignette.render();

    const { x, y, width, height } = this.bounds;
    this.zoomedGameTexture.frame.set(
      x + (width - width / this.zoom) / 2,
      y + (height - height / this.zoom) / 2,
      width / this.zoom,
      height / this.zoom,
    );
    this.zoomedGameTexture.update();
    this.zoomedGameSprite.position.set(x, y);
    this.zoomedGameSprite.setSize(width, height);
  }
}

class Vignette {
  readonly view = new Sprite({
    texture: VIGNETTE_TEXTURE,
    blendMode: "subtract",
  });
  private strength = 0;
  private speed = 0;

  update(room: Room) {
    const tierStrength = [0, 0.1, 0.15, 0.2, 0.4][
      room.player.mimicEvaluation?.playerIndicator ?? 0
    ];
    const d = tierStrength - this.strength;
    this.speed += d * (d > 0 ? 0.4 : 0.1);
    this.strength = Math.max(0, Math.min(1, this.strength + this.speed));
    this.speed *= d > 0 ? 0.9 : 0.5;
  }

  render() {
    this.view.tint = [this.strength, this.strength, this.strength];
  }
}
