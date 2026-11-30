import { Color, Filter, GlProgram, type Texture } from "pixi.js";
import { VISION_LIGHT } from "./colors";
import { project } from "./ldtk";
import type { Level } from "./LdtkJson";
import { FPS } from "./constants";
import type { Room } from "./room";
import { FUP_SOUND, playSound } from "./sound";

const levelDiagonals = project.levels.map((l) => l.worldX + l.worldY);
const minLevelDiagonal = Math.min(...levelDiagonals);
const maxLevelDiagonal = Math.max(...levelDiagonals);

export class PostprocessFilter extends Filter {
  private lastPlayerIndicator = 0;
  private pulseFrames = Infinity;

  constructor(surfaceMask: Texture) {
    super({
      glProgram: GlProgram.from({
        name: "postprocess-filter",
        vertex: `#version 300 es
          in vec2 aPosition;
          out vec2 vTextureCoord;
          out vec2 vPosition;

          uniform vec4 uInputSize;
          uniform vec4 uOutputFrame;
          uniform vec4 uOutputTexture;

          void main() {
            vPosition = aPosition * uOutputFrame.zw + uOutputFrame.xy;
            gl_Position = vec4(
              vPosition.x * (2.0 / uOutputTexture.x) - 1.0,
              vPosition.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z,
              0.0,
              1.0
            );
            vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
          }
        `,
        fragment: `#version 300 es
          in vec2 vTextureCoord;
          in vec2 vPosition;
          out vec4 finalColor;

          uniform sampler2D uTexture;
          uniform highp vec4 uInputSize;
          uniform float uSeed;
          uniform float uWalkerSeed;
          uniform highp sampler2D uSurfaceMask;
          uniform highp vec2 uScreenPosition;
          uniform float uScreenScale;
          uniform float uScreenSize;
          uniform vec4 uVisionLightColor;
          uniform float uTemperatureOffset;
          uniform float uTintOffset;
          uniform highp vec2 uPulsePosition;
          uniform float uPulseInnerRadius;
          uniform float uPulseOuterRadius;
          uniform float uPulseDisplacement;

          float spriteSeed;

          float getRandom(vec2 pixel, float seed) {
            return fract(sin(dot(pixel, vec2(12.9898, 78.233)) + seed + spriteSeed * 10.0) * 43758.5453);
          }

          float getNoise(vec2 position, float seed) {
            vec2 corner = floor(position);
            vec2 t = smoothstep(0.0, 1.0, fract(position));
            return mix(
              mix(getRandom(corner, seed), getRandom(corner + vec2(1.0, 0.0), seed), t.x),
              mix(getRandom(corner + vec2(0.0, 1.0), seed), getRandom(corner + vec2(1.0, 1.0), seed), t.x),
              t.y
            );
          }

          highp vec2 getSurfacePosition(highp vec2 screenPosition) {
            ivec2 surfaceTexel = ivec2(floor((screenPosition - uScreenPosition) / uScreenScale));
            bool isInSurfaceMask =
              all(greaterThanEqual(surfaceTexel, ivec2(0))) &&
              all(lessThan(surfaceTexel, textureSize(uSurfaceMask, 0)));
            if (!isInSurfaceMask) return vec2(0.0);

            highp vec4 surface = texelFetch(uSurfaceMask, surfaceTexel, 0);
            if (surface.a != 1.0) return vec2(0.0);

            ivec3 surfaceBytes = ivec3(round(surface.rgb * 255.0));
            return vec2(
              surfaceBytes.r + surfaceBytes.b / 16 * 256,
              surfaceBytes.g + surfaceBytes.b % 16 * 256
            );
          }

          bool isGraded(highp vec2 screenPosition) {
            ivec2 surfaceTexel = ivec2(floor((screenPosition - uScreenPosition) / uScreenScale));
            return round(texelFetch(uSurfaceMask, surfaceTexel, 0).a * 255.0) != 128.0;
          }

          bool isGlowy(vec3 color) {
            return all(lessThan(abs(color - uVisionLightColor.rgb), vec3(0.5 / 255.0)));
          }

          vec4 getShadowedColor(vec2 textureCoord) {
            vec4 color = texture(uTexture, textureCoord);
            vec4 above = texture(uTexture, textureCoord - vec2(0.0, round(0.0013 * uScreenSize)) * uInputSize.zw);
            if ((above.r + above.g + above.b) / 3.0 <= (color.r + color.g + color.b) / 3.0) return color;
            return vec4(color.rgb * 0.90, color.a);
          }

          vec3 gradeColor(vec3 c) {
            c *= vec3(0.84 + uTemperatureOffset, 0.91 - uTintOffset, 1.16 - uTemperatureOffset);
            c = 0.18 * pow(max(c, vec3(0.0)) / 0.18, vec3(0.99));
            c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.29);
            c += vec3(-0.002941, -0.003059, -0.000471) * (1.0 - c);
            c *= vec3(0.708863, 0.686275, 0.879529);
            c = pow(max(c, vec3(0.0)), 1.0 / vec3(1.33051, 1.280549, 1.0));
            return c;
          }

          vec3 decodeSrgb(vec3 c) {
            return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c));
          }

          vec3 encodeSrgb(vec3 c) {
            c = clamp(c, 0.0, 1.0);
            return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
          }

          void main() {
            highp vec2 surfacePosition = getSurfacePosition(vPosition);
            spriteSeed = surfacePosition == vec2(0.0) ? uSeed : uSeed + uWalkerSeed;
            highp vec2 position = vPosition - surfacePosition * uScreenScale;
            float lengthScale = uScreenSize / 1169.0;

            vec2 pulseOffset = floor((vPosition - uScreenPosition) / uScreenScale) + 0.5 - uPulsePosition;
            float pulseDist = length(pulseOffset);
            vec2 textureCoord = vTextureCoord;
            if (pulseDist >= uPulseInnerRadius && pulseDist <= uPulseOuterRadius) {
              float ringPosition = (pulseDist - uPulseInnerRadius) / (uPulseOuterRadius - uPulseInnerRadius);
              textureCoord -=
                round(pulseOffset / pulseDist * uPulseDisplacement * sin(3.1415927 * ringPosition)) * uScreenScale * uInputSize.zw;
            }

            float displacementNoiseScale = (surfacePosition == vec2(0.0) ? 90.0 : 4.0) * lengthScale;
            vec2 displacement = round(
              (vec2(getNoise(position / displacementNoiseScale, 5.0), getNoise(position / displacementNoiseScale, 6.0)) * 2.0 - 1.0) *
                lengthScale
            );
            if (getSurfacePosition(vPosition + displacement) != surfacePosition) {
              displacement = vec2(0.0);
            }
            vec2 displacedTextureCoord = textureCoord + displacement * uInputSize.zw;

            vec4 color = getShadowedColor(displacedTextureCoord);
            vec2 pixel = floor(position + displacement);
            float angle = 6.2831853 * getRandom(pixel, 1.0);
            float radius = 1.6 * lengthScale * min(
              sqrt(-2.0 * log(max(getRandom(pixel, 2.0), 1e-6))),
              3.0
            );
            vec2 offset = round(radius * vec2(cos(angle), sin(angle)));
            vec4 scattered = getShadowedColor(displacedTextureCoord + offset * uInputSize.zw);
            bool isGlowyScatter = isGlowy(color.rgb) || isGlowy(scattered.rgb);
            if (getRandom(pixel, 0.0) < (isGlowyScatter ? 0.2 : 0.4)) {
              color = isGlowyScatter ? max(color, scattered) : min(color, scattered);
            }

            float noise =
              (
                getNoise(position / (2.0 * lengthScale), 3.0) +
                0.5 * getNoise(position / lengthScale, 4.0)
              ) / 1.5;
            float signedNoise = noise * 2.0 - 1.0;
            noise =
              0.5 +
              0.40 * sign(signedNoise) * pow(abs(signedNoise), 4.0) +
              0.10 * sign(signedNoise) * pow(abs(signedNoise), 0.25);
            vec3 overlay = mix(
              2.0 * color.rgb * noise,
              1.0 - 2.0 * (1.0 - color.rgb) * (1.0 - noise),
              step(0.5, color.rgb)
            );
            vec3 linearColor = decodeSrgb(mix(color.rgb, overlay, 0.6));
            if (isGraded(vPosition)) linearColor = gradeColor(linearColor);
            finalColor = vec4(encodeSrgb(linearColor), color.a);
          }
        `,
      }),
      resources: {
        postprocessUniforms: {
          uSeed: { value: 0, type: "f32" },
          uWalkerSeed: { value: 0, type: "f32" },
          uScreenPosition: { value: [0, 0], type: "vec2<f32>" },
          uScreenScale: { value: 1, type: "f32" },
          uScreenSize: { value: 1169, type: "f32" },
          uVisionLightColor: {
            value: new Color(VISION_LIGHT).toArray(),
            type: "vec4<f32>",
          },
          uTemperatureOffset: { value: 0, type: "f32" },
          uTintOffset: { value: 0, type: "f32" },
          uPulsePosition: { value: [0, 0], type: "vec2<f32>" },
          uPulseInnerRadius: { value: 0, type: "f32" },
          uPulseOuterRadius: { value: 0, type: "f32" },
          uPulseDisplacement: { value: 0, type: "f32" },
        },
        uSurfaceMask: surfaceMask.source,
      },
    });
  }

  setSeed(seed: number) {
    this.resources.postprocessUniforms.uniforms.uSeed = seed;
  }

  setWalkerSeed(seed: number) {
    this.resources.postprocessUniforms.uniforms.uWalkerSeed = seed;
  }
  setScreenTransform(x: number, y: number, scale: number) {
    const { uniforms } = this.resources.postprocessUniforms;
    uniforms.uScreenPosition = [x, y];
    uniforms.uScreenScale = scale;
  }

  setScreenSize(size: number) {
    this.resources.postprocessUniforms.uniforms.uScreenSize = size;
  }

  update(room: Room) {
    this.pulseFrames++;
    const playerIndicator = room.player.mimicEvaluation?.playerIndicator ?? 0;
    if (playerIndicator > this.lastPlayerIndicator) {
      this.pulseFrames = 0;
      if (this.enabled) {
        playSound(FUP_SOUND, { volume: playerIndicator });
      }
    }
    this.lastPlayerIndicator = playerIndicator;
  }

  render(room: Room) {
    const { uniforms } = this.resources.postprocessUniforms;
    const pulseProgress = this.pulseFrames / (0.2 * FPS);
    const pulseShrink = 1 - (1 - pulseProgress) ** 2;
    uniforms.uPulsePosition = [room.player.x, room.player.y];
    uniforms.uPulseInnerRadius = room.tileSize * (1 + (0.5 - 1) * pulseShrink);
    const maxPulseRadius = 1 + this.lastPlayerIndicator * 0.67;
    uniforms.uPulseOuterRadius =
      room.tileSize * (maxPulseRadius + (1 - maxPulseRadius) * pulseShrink);
    uniforms.uPulseDisplacement =
      pulseProgress < 1
        ? (-0.3 - 0.1 * this.lastPlayerIndicator ** 2) *
          (1 - (pulseProgress * 2 - 1) ** 2)
        : 0;
  }

  setLevel(level: Level) {
    const { uniforms } = this.resources.postprocessUniforms;
    const roomValue =
      ((level.worldX + level.worldY - minLevelDiagonal) /
        (maxLevelDiagonal - minLevelDiagonal)) *
        2 -
      1;
    uniforms.uTemperatureOffset = -0.4 * level.worldDepth;
    uniforms.uTintOffset = -0.2 + 0.3 * roomValue;
  }
}

export class SurfaceFilter extends Filter {
  constructor() {
    super({
      glProgram: GlProgram.from({
        name: "surface-filter",
        vertex: `#version 300 es
          in vec2 aPosition;
          out vec2 vTextureCoord;
          out vec2 vPosition;

          uniform vec4 uInputSize;
          uniform vec4 uOutputFrame;
          uniform vec4 uOutputTexture;

          void main() {
            vPosition = aPosition * uOutputFrame.zw + uOutputFrame.xy;
            gl_Position = vec4(
              vPosition.x * (2.0 / uOutputTexture.x) - 1.0,
              vPosition.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z,
              0.0,
              1.0
            );
            vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
          }
        `,
        fragment: `#version 300 es
          in vec2 vTextureCoord;
          out vec4 finalColor;

          uniform sampler2D uTexture;
          uniform vec4 uSurfaceColor;

          void main() {
            finalColor = texture(uTexture, vTextureCoord).a > 0.0 ? uSurfaceColor : vec4(0.0);
          }
        `,
      }),
      resources: {
        surfaceUniforms: {
          uSurfaceColor: { value: [0, 0, 0, 1], type: "vec4<f32>" },
        },
      },
    });
  }

  setSurfacePosition(x: number, y: number) {
    this.resources.surfaceUniforms.uniforms.uSurfaceColor = [
      (x & 255) / 255,
      (y & 255) / 255,
      ((((x >> 8) & 15) << 4) | ((y >> 8) & 15)) / 255,
      1,
    ];
  }

  setUngraded() {
    this.resources.surfaceUniforms.uniforms.uSurfaceColor = [
      0,
      0,
      0,
      128 / 255,
    ];
  }
}
