import {
  Color,
  Filter,
  GlProgram,
  Graphics,
  type Texture,
} from "pixi.js";
import { TileTagName } from "./constants";
import { VIEW_ANGLE, VIEW_TILE_RADIUS, type Enemy } from "./enemy";
import type { Room } from "./room";

export const VISION_MIN_BRIGHTNESS = 0.32;
const VISION_FLOOR_COLOR = new Color({ r: 38, g: 37, b: 47, a: 1 });
const VISION_HIGHLIGHT_COLOR = new Color({ r: 255, g: 224, b: 96, a: 1 });
export const VISION_SHADOW_COLOR = new Color({ r: 14, g: 16, b: 41, a: 1 });

export class Vision {
  readonly view: Graphics;
  private readonly filter: VisionFilter;
  private detectionRadius: number | null = null;

  constructor(visionMask: Texture) {
    this.filter = new VisionFilter(visionMask);
    this.view = new Graphics({ filters: this.filter });
  }

  render(room: Room) {
    const targetDetectionRadius =
      room.player.getDetectionTileRadius(room) * room.tileSize;
    if (this.detectionRadius == null) {
      this.detectionRadius = targetDetectionRadius;
    } else {
      this.detectionRadius +=
        (targetDetectionRadius - this.detectionRadius) * 0.1;
    }

    drawVision(this.view, room, this.detectionRadius);
    this.filter.setPlayerDetectionRadius(
      room.player.x,
      room.player.y,
      this.detectionRadius,
    );
  }
}

class VisionFilter extends Filter {
  constructor(visionMask: Texture) {
    super({
      glProgram: GlProgram.from({
        name: "vision-filter",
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
          uniform sampler2D uVisionMask;
          uniform float uMinBrightness;
          uniform vec4 uFloorColor;
          uniform vec4 uHighlightColor;
          uniform vec4 uShadowColor;
          uniform vec2 uPlayerPosition;
          uniform float uDetectionRadius;

          void main() {
            float coverage = texture(uTexture, vTextureCoord).a;
            vec4 mask = texelFetch(uVisionMask, ivec2(vPosition), 0);
            bool isFloor = mask == vec4(1.0);
            bool isInDetectionRadius =
              distance(vPosition, uPlayerPosition) <= uDetectionRadius;
            bool isStripe = (int(vPosition.x) + int(vPosition.y)) % 4 < 2;
            if (mask.a == 0.0 || (isFloor && !isInDetectionRadius && !isStripe)) {
              finalColor = vec4(0.0);
              return;
            }

            float brightness = dot(mask.rgb, vec3(0.299, 0.587, 0.114));
            bool isHighlight = brightness >= uMinBrightness;
            vec4 color = isFloor
              ? uFloorColor
              : isHighlight ? uHighlightColor : uShadowColor;
            finalColor = vec4(color.rgb * color.a, color.a) * coverage;
          }
        `,
      }),
      resources: {
        visionUniforms: {
          uMinBrightness: { value: VISION_MIN_BRIGHTNESS, type: "f32" },
          uFloorColor: { value: VISION_FLOOR_COLOR.toArray(), type: "vec4<f32>" },
          uHighlightColor: {
            value: VISION_HIGHLIGHT_COLOR.toArray(),
            type: "vec4<f32>",
          },
          uShadowColor: {
            value: VISION_SHADOW_COLOR.toArray(),
            type: "vec4<f32>",
          },
          uPlayerPosition: { value: [0, 0], type: "vec2<f32>" },
          uDetectionRadius: { value: 0, type: "f32" },
        },
        uVisionMask: visionMask.source,
      },
    });
  }

  setPlayerDetectionRadius(x: number, y: number, detectionRadius: number) {
    const { uniforms } = this.resources.visionUniforms;
    uniforms.uPlayerPosition = [x, y];
    uniforms.uDetectionRadius = detectionRadius;
  }
}

function drawVision(g: Graphics, room: Room, detectionRadius: number) {
  g.clear();
  const cellSize = room.field.cellSize;
  const viewRadius = VIEW_TILE_RADIUS * room.tileSize;
  for (const enemy of room.enemies) {
    const faceAngle = enemy.getFaceAngle();
    const apexOffset = (0.75 / Math.sin(VIEW_ANGLE / 2)) * room.tileSize;
    const apex = {
      x: enemy.x - Math.cos(faceAngle) * apexOffset,
      y: enemy.y - Math.sin(faceAngle) * apexOffset,
    };

    const angles = [faceAngle - Math.PI / 2, faceAngle + Math.PI / 2];
    for (let i = 0; i < 180; i++) angles.push((i * Math.PI) / 90);

    const edgeAngles = [faceAngle - VIEW_ANGLE / 2, faceAngle + VIEW_ANGLE / 2];
    for (const edgeAngle of edgeAngles) {
      for (const radius of [room.tileSize, viewRadius]) {
        const edgeLength =
          apexOffset * Math.cos(VIEW_ANGLE / 2) +
          Math.sqrt(
            radius ** 2 - (apexOffset * Math.sin(VIEW_ANGLE / 2)) ** 2,
          );
        angles.push(
          Math.atan2(
            apex.y + Math.sin(edgeAngle) * edgeLength - enemy.y,
            apex.x + Math.cos(edgeAngle) * edgeLength - enemy.x,
          ),
        );
      }
    }

    for (let cy = 0; cy <= room.level.pxHei / cellSize; cy++) {
      for (let cx = 0; cx <= room.level.pxWid / cellSize; cx++) {
        const isTopLeftOpaque = isOpaqueCell(room, cx - 1, cy - 1);
        const isTopRightOpaque = isOpaqueCell(room, cx, cy - 1);
        const isBottomLeftOpaque = isOpaqueCell(room, cx - 1, cy);
        const isBottomRightOpaque = isOpaqueCell(room, cx, cy);
        const isHorizontalEdge =
          isTopLeftOpaque === isTopRightOpaque &&
          isBottomLeftOpaque === isBottomRightOpaque;
        const isVerticalEdge =
          isTopLeftOpaque === isBottomLeftOpaque &&
          isTopRightOpaque === isBottomRightOpaque;
        const isCorner = !isHorizontalEdge && !isVerticalEdge;
        if (!isCorner) continue;

        const corner = { x: cx * cellSize, y: cy * cellSize };
        const cornerDistance = Math.hypot(corner.x - enemy.x, corner.y - enemy.y);
        if (cornerDistance > viewRadius) continue;

        const cornerAngle = Math.atan2(corner.y - enemy.y, corner.x - enemy.x);
        angles.push(cornerAngle - 1e-4, cornerAngle, cornerAngle + 1e-4);
      }
    }

    const sortedAngles = angles
      .map((angle) => Math.atan2(Math.sin(angle), Math.cos(angle)))
      .sort((a, b) => a - b);
    const rayEnds = sortedAngles.map((angle) =>
      castViewRay(room, enemy, apex, angle),
    );

    const points: { x: number; y: number }[] = [];
    for (let i = 0; i < rayEnds.length; i++) {
      const rayEnd = rayEnds[i];
      points.push(rayEnd);
      const nextRayEnd = rayEnds[(i + 1) % rayEnds.length];
      if (rayEnd.isBlocked === nextRayEnd.isBlocked) continue;

      let start = sortedAngles[i];
      let end =
        i + 1 < sortedAngles.length
          ? sortedAngles[i + 1]
          : sortedAngles[0] + Math.PI * 2;
      for (let j = 0; j < 16; j++) {
        const middle = (start + end) / 2;
        const middleRayEnd = castViewRay(room, enemy, apex, middle);
        if (middleRayEnd.isBlocked === rayEnd.isBlocked) {
          start = middle;
        } else {
          end = middle;
        }
      }
      points.push(castViewRay(room, enemy, apex, start));
    }

    g.poly(points).fill("#FFFFFF");
  }

  g.circle(room.player.x, room.player.y, detectionRadius - 0.5).stroke({
    width: 1,
    color: "#FFFFFF",
  });
}

function castViewRay(
  room: Room,
  enemy: Enemy,
  apex: { x: number; y: number },
  angle: number,
): { x: number; y: number; isBlocked: boolean } {
  const direction = { x: Math.cos(angle), y: Math.sin(angle) };
  const faceAngle = enemy.getFaceAngle();

  let viewDistance = 0;
  if (Math.cos(angle - faceAngle) >= 0) {
    const edgeAngles = [faceAngle - VIEW_ANGLE / 2, faceAngle + VIEW_ANGLE / 2];
    const edgeDistances = edgeAngles.map((edgeAngle) => {
      const distance =
        ((apex.x - enemy.x) * Math.sin(edgeAngle) -
          (apex.y - enemy.y) * Math.cos(edgeAngle)) /
        Math.sin(edgeAngle - angle);
      return distance >= 0 ? distance : Infinity;
    });
    viewDistance = Math.min(VIEW_TILE_RADIUS * room.tileSize, ...edgeDistances);
  }
  const maxDistance = Math.max(room.tileSize, viewDistance);

  const cellSize = room.field.cellSize;
  let cx = Math.floor(enemy.x / cellSize);
  let cy = Math.floor(enemy.y / cellSize);
  const stepX = Math.sign(direction.x);
  const stepY = Math.sign(direction.y);
  const columnDistance = Math.abs(cellSize / direction.x);
  const rowDistance = Math.abs(cellSize / direction.y);
  const nextColumnX = (direction.x > 0 ? cx + 1 : cx) * cellSize;
  const nextRowY = (direction.y > 0 ? cy + 1 : cy) * cellSize;
  let distanceToNextColumn =
    direction.x !== 0 ? (nextColumnX - enemy.x) / direction.x : Infinity;
  let distanceToNextRow =
    direction.y !== 0 ? (nextRowY - enemy.y) / direction.y : Infinity;

  let distance = 0;
  let isInsideHighlightable = false;
  let isRowStep = false;
  let wallEndDistance = Infinity;
  while (distance < Math.min(maxDistance, wallEndDistance)) {
    const cellCenter = { x: (cx + 0.5) * cellSize, y: (cy + 0.5) * cellSize };
    const isWall = room.isWall(cellCenter.x, cellCenter.y);
    if (wallEndDistance !== Infinity) {
      if (!isWall) break;
    } else {
      const isOpaque = isOpaqueCell(room, cx, cy);
      const isHighlightable = room.hasTag(
        cellCenter.x,
        cellCenter.y,
        TileTagName.Highlightable,
      );
      if (isOpaque && !isHighlightable) {
        if (!isWall) break;
        const wallDepth = isRowStep && stepY < 0 ? 6 : 2;
        const faceDirection = isRowStep ? direction.y : direction.x;
        wallEndDistance = distance + wallDepth / Math.abs(faceDirection);
      }
      if (!isOpaque && isInsideHighlightable) break;
      isInsideHighlightable = isOpaque;
    }

    if (distanceToNextColumn < distanceToNextRow) {
      distance = distanceToNextColumn;
      distanceToNextColumn += columnDistance;
      cx += stepX;
      isRowStep = false;
    } else {
      distance = distanceToNextRow;
      distanceToNextRow += rowDistance;
      cy += stepY;
      isRowStep = true;
    }
  }

  const rayDistance = Math.min(distance, wallEndDistance, maxDistance);
  return {
    x: enemy.x + direction.x * rayDistance,
    y: enemy.y + direction.y * rayDistance,
    isBlocked: rayDistance < maxDistance,
  };
}

function isOpaqueCell(room: Room, cx: number, cy: number): boolean {
  const cellSize = room.field.cellSize;
  if (
    cx < 0 ||
    cy < 0 ||
    cx * cellSize >= room.level.pxWid ||
    cy * cellSize >= room.level.pxHei
  ) {
    return true;
  }
  return !room.isTransparent((cx + 0.5) * cellSize, (cy + 0.5) * cellSize);
}
