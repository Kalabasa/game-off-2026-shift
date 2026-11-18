import {
  AnimatedSprite,
  CanvasSource,
  Color,
  Container,
  type FrameObject,
  Sprite,
  Texture,
  type Ticker,
} from "pixi.js";
import { FLOOR, PLAYER, PLAYER_DARK } from "./colors";
import type { Hud } from "./hud";

const MORPH_DURATION = 24;
const TICK = { deltaTime: 1 } as Ticker;

const PLAYER_COLORS = [PLAYER, PLAYER_DARK, FLOOR];
const recoloredTexturesByKey = new Map<string, Texture>();

export class MimicGraphics {
  readonly view = new Container();
  private readonly transformSprite: AnimatedSprite;
  private readonly mimicSprite = new Sprite({ anchor: 0.5 });
  private readonly morphSprite = new Sprite(
    new Texture({
      source: new CanvasSource({
        resource: new OffscreenCanvas(1, 1),
        scaleMode: "nearest",
      }),
    }),
  );
  private frames = 0;
  private transformStartFrame = 0;
  private morphStartFrame: number | undefined;
  private isReverseMorph = false;

  constructor(
    private readonly hud: Hud,
    private readonly body: Sprite,
    private readonly transformFrames: FrameObject[],
    private readonly transformingFrames: FrameObject[],
  ) {
    this.transformSprite = new AnimatedSprite({
      textures: transformFrames,
      autoUpdate: false,
      loop: false,
      anchor: { x: 0.5, y: 0.67 },
      onComplete: () => {
        this.transformSprite.textures = transformingFrames;
        this.transformSprite.loop = true;
        this.transformSprite.play();
      },
    });
    this.view.addChild(
      this.transformSprite,
      this.mimicSprite,
      this.morphSprite,
    );
  }

  isTransforming() {
    return this.hud.isTransformMenuOpen() || this.morphStartFrame != null;
  }

  startTransform() {
    this.transformStartFrame = this.frames;
    this.morphStartFrame = undefined;
    this.transformSprite.textures = this.transformFrames;
    this.transformSprite.loop = false;
    this.transformSprite.play();
  }

  startMorph() {
    this.morphStartFrame = this.frames;
    this.isReverseMorph = false;
  }

  startReverseMorph() {
    this.morphStartFrame = this.frames;
    this.isReverseMorph = true;
  }

  stopMorph() {
    this.morphStartFrame = undefined;
  }

  update() {
    this.frames++;
    if (this.morphStartFrame != null && this.getMorphProgress() >= 1) {
      this.morphStartFrame = undefined;
    }
    if (this.isTransforming()) this.transformSprite.update(TICK);
  }

  render(mimic?: {
    texture: Texture;
    isFlipped: boolean;
    tier: number;
    hopHeight: number;
  }) {
    this.transformSprite.scale.x = this.body.scale.x;
    this.transformSprite.visible = this.hud.isTransformMenuOpen();
    this.mimicSprite.visible = !!mimic && this.morphStartFrame == null;
    this.morphSprite.visible = this.morphStartFrame != null;

    if (mimic) {
      const { texture, isFlipped, tier, hopHeight } = mimic;
      this.mimicSprite.texture =
        tier === 3 ? texture : getRecoloredTexture(texture, tier);
      this.mimicSprite.scale.x = isFlipped ? -1 : 1;

      const breathDuration = 240 / 2 ** (3 - tier);
      const isBreathingIn = this.frames % breathDuration >= breathDuration / 2;
      const breathHeight = isBreathingIn ? 1 : 0;
      const { height } = this.mimicSprite.texture.frame;
      this.mimicSprite.scale.y = (height + breathHeight) / height;
      this.mimicSprite.position.y = -breathHeight / 2 - hopHeight;
    }

    if (this.morphStartFrame == null) return;
    const { imageData, left, top } = this.isReverseMorph
      ? createMorphImage(this.mimicSprite, this.body, this.getMorphProgress())
      : createMorphImage(
          this.transformSprite,
          this.mimicSprite,
          this.getMorphProgress(),
        );
    const source = this.morphSprite.texture.source as CanvasSource;
    source.resize(imageData.width, imageData.height);
    (source.resource as OffscreenCanvas)
      .getContext("2d")!
      .putImageData(imageData, 0, 0);
    source.update();
    this.morphSprite.position.set(left, top);
  }

  private getMorphProgress() {
    const stepFrames = (this.transformingFrames[0].time * 2 * 60) / 1000;
    const firstStepFrame = this.isReverseMorph
      ? this.morphStartFrame!
      : this.transformStartFrame;
    const elapsedSteps = Math.floor(
      (this.frames - firstStepFrame) / stepFrames,
    );
    const stepStartFrame = firstStepFrame + elapsedSteps * stepFrames;
    return Math.max(0, stepStartFrame - this.morphStartFrame!) / MORPH_DURATION;
  }
}

function getRecoloredTexture(
  originalTexture: Texture,
  restoredColorCount: number,
) {
  const key = `${originalTexture.uid}-${restoredColorCount}`;
  const recoloredTexture = recoloredTexturesByKey.get(key);
  if (recoloredTexture) return recoloredTexture;

  const imageData = getImageData(originalTexture);
  const colors = findColorsByBrightness(imageData);
  const { data } = imageData;
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    const colorIndex = colors.indexOf(
      new Color(data.subarray(i, i + 3)).toNumber(),
    );
    if (colorIndex < restoredColorCount) continue;
    const playerColor =
      PLAYER_COLORS[Math.min(colorIndex, PLAYER_COLORS.length - 1)];
    data.set(new Color(playerColor).toUint8RgbArray(), i);
  }

  const canvas = new OffscreenCanvas(imageData.width, imageData.height);
  canvas.getContext("2d")!.putImageData(imageData, 0, 0);
  const texture = new Texture({
    source: new CanvasSource({ resource: canvas, scaleMode: "nearest" }),
  });
  recoloredTexturesByKey.set(key, texture);
  return texture;
}

function getImageData(texture: Texture) {
  const { source, frame } = texture;
  const canvas = new OffscreenCanvas(frame.width, frame.height);
  const context = canvas.getContext("2d")!;
  context.drawImage(
    source.resource as CanvasImageSource,
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    0,
    0,
    frame.width,
    frame.height,
  );
  return context.getImageData(0, 0, frame.width, frame.height);
}

function findColorsByBrightness(imageData: ImageData) {
  const { data } = imageData;
  const colors = new Set<number>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]) colors.add(new Color(data.subarray(i, i + 3)).toNumber());
  }
  return [...colors].sort((a, b) => getBrightness(b) - getBrightness(a));
}

function getBrightness(color: number) {
  const [r, g, b] = new Color(color).toUint8RgbArray();
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function createMorphImage(
  fromSprite: Sprite,
  toSprite: Sprite,
  progress: number,
) {
  const fromRect = getSpriteRect(fromSprite);
  const toRect = getSpriteRect(toSprite);
  const left = Math.min(fromRect.left, toRect.left);
  const top = Math.min(fromRect.top, toRect.top);
  const bounds = {
    left,
    top,
    width:
      Math.max(fromRect.left + fromRect.width, toRect.left + toRect.width) -
      left,
    height:
      Math.max(fromRect.top + fromRect.height, toRect.top + toRect.height) -
      top,
  };

  const blurRadius = Math.sin(Math.PI * progress);
  const fromPixels = blurImage(drawSpriteImage(fromSprite, bounds), blurRadius);
  const toPixels = blurImage(drawSpriteImage(toSprite, bounds), blurRadius);

  const imageData = new ImageData(bounds.width, bounds.height);
  for (let i = 0; i < imageData.data.length; i += 4) {
    const fromWeight = (1 - progress) * fromPixels[i + 3];
    const toWeight = progress * toPixels[i + 3];
    if (fromWeight + toWeight < 0.5) continue;

    const pixels = fromWeight > toWeight ? fromPixels : toPixels;
    const alpha = pixels[i + 3];
    const color = findNearestPlayerColor(
      pixels[i] / alpha,
      pixels[i + 1] / alpha,
      pixels[i + 2] / alpha,
    );
    imageData.data.set([...new Color(color).toUint8RgbArray(), 255], i);
  }
  return { imageData, left, top };
}

function getSpriteRect(sprite: Sprite) {
  const { width, height } = sprite.texture.frame;
  const isFlipped = sprite.scale.x < 0;
  return {
    left: Math.round(
      isFlipped ? -(1 - sprite.anchor.x) * width : -sprite.anchor.x * width,
    ),
    top: Math.round(-sprite.anchor.y * height),
    width,
    height,
  };
}

function drawSpriteImage(
  sprite: Sprite,
  bounds: { left: number; top: number; width: number; height: number },
) {
  const { source, frame } = sprite.texture;
  const rect = getSpriteRect(sprite);
  const isFlipped = sprite.scale.x < 0;
  const canvas = new OffscreenCanvas(bounds.width, bounds.height);
  const context = canvas.getContext("2d")!;
  context.translate(
    rect.left - bounds.left + (isFlipped ? frame.width : 0),
    rect.top - bounds.top,
  );
  context.scale(isFlipped ? -1 : 1, 1);
  context.drawImage(
    source.resource as CanvasImageSource,
    frame.x,
    frame.y,
    frame.width,
    frame.height,
    0,
    0,
    frame.width,
    frame.height,
  );
  return context.getImageData(0, 0, bounds.width, bounds.height);
}

function blurImage(imageData: ImageData, blurRadius: number) {
  const { width, height, data } = imageData;
  const pixels = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] / 255;
    pixels[i] = data[i] * alpha;
    pixels[i + 1] = data[i + 1] * alpha;
    pixels[i + 2] = data[i + 2] * alpha;
    pixels[i + 3] = alpha;
  }

  const horizontalPixels = blurAlongAxis(
    pixels,
    width,
    height,
    blurRadius,
    true,
  );
  return blurAlongAxis(
    horizontalPixels,
    width,
    height,
    blurRadius * 3,
    false,
  );
}

function blurAlongAxis(
  pixels: Float32Array,
  width: number,
  height: number,
  blurRadius: number,
  isHorizontal: boolean,
) {
  const kernelRadius = Math.ceil(blurRadius);
  if (!kernelRadius) return pixels;
  const sigma = blurRadius / 2;
  const weights = Array.from({ length: kernelRadius * 2 + 1 }, (_, i) =>
    Math.exp(-((i - kernelRadius) ** 2) / (2 * sigma ** 2)),
  );
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);

  const blurredPixels = new Float32Array(pixels.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      weights.forEach((weight, k) => {
        const offset = k - kernelRadius;
        const sampleX = isHorizontal ? x + offset : x;
        const sampleY = isHorizontal ? y : y + offset;
        if (sampleX < 0 || sampleY < 0 || sampleX >= width || sampleY >= height) {
          return;
        }
        const i = (y * width + x) * 4;
        const sampleI = (sampleY * width + sampleX) * 4;
        for (let channel = 0; channel < 4; channel++) {
          blurredPixels[i + channel] +=
            (pixels[sampleI + channel] * weight) / weightSum;
        }
      });
    }
  }
  return blurredPixels;
}

function findNearestPlayerColor(r: number, g: number, b: number) {
  let nearestColor = PLAYER_COLORS[0];
  let nearestDistance = Infinity;
  for (const color of PLAYER_COLORS) {
    const [playerR, playerG, playerB] = new Color(color).toUint8RgbArray();
    const distance = (playerR - r) ** 2 + (playerG - g) ** 2 + (playerB - b) ** 2;
    if (distance < nearestDistance) {
      nearestColor = color;
      nearestDistance = distance;
    }
  }
  return nearestColor;
}
