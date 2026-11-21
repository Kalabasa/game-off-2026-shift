import {
  Color,
  Filter,
  GlProgram,
  Graphics,
  type Texture,
} from "pixi.js";
import { VISION, FLOOR, VISION_LIGHT, WHITE, RED } from "./colors";
import { TileTagName } from "./constants";
import { isDebugMode } from "./debug";
import { CIRCLE_TILE_RADIUS, VIEW_ANGLE, VIEW_TILE_RADIUS, type Enemy } from "./enemy";
import type { Room } from "./room";

export const VISION_MIN_BRIGHTNESS = 0.32;
const VISION_FLOOR_COLOR = new Color(VISION);
const VISION_HIGHLIGHT_COLOR = new Color(VISION_LIGHT);
export const VISION_SHADOW_COLOR = new Color(FLOOR);
const VISION_WARNING_COLOR = new Color(RED);

type Edge = { start: { x: number; y: number }; end: { x: number; y: number } };

export class Vision {
  readonly view: Graphics;
  private readonly filter: VisionFilter;
  private detectionRadius: number | null = null;
  private readonly wallEdges: Edge[] = [];
  private readonly wallVertices: { x: number; y: number }[] = [];

  constructor(room: Room, visionMask: Texture, drawnUnderObjectsMask: Texture) {
    this.filter = new VisionFilter(visionMask, drawnUnderObjectsMask);
    this.view = new Graphics({ filters: this.filter });

    const { tileSize } = room;
    const { pxWid, pxHei } = room.level;
    const isWallAt = (x: number, y: number) =>
      x < 0 || y < 0 || x >= pxWid || y >= pxHei || room.isWall(x, y);
    const getWallDepth = (normal: { x: number; y: number }) => (normal.y > 0 ? 6 : 2);

    for (let ty = 0; ty < pxHei / tileSize; ty++) {
      for (let tx = 0; tx < pxWid / tileSize; tx++) {
        const tileCenter = { x: (tx + 0.5) * tileSize, y: (ty + 0.5) * tileSize };
        if (!isWallAt(tileCenter.x, tileCenter.y)) continue;

        for (const normal of [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }]) {
          const isFace = !isWallAt(
            tileCenter.x + normal.x * tileSize,
            tileCenter.y + normal.y * tileSize,
          );
          if (!isFace) continue;

          const faceDistance = tileSize / 2 - getWallDepth(normal);
          const faceCenter = {
            x: tileCenter.x + normal.x * faceDistance,
            y: tileCenter.y + normal.y * faceDistance,
          };
          const [start, end] = [-1, 1].map((sign) => {
            const side = { x: -normal.y * sign, y: normal.x * sign };
            const isSideWall = isWallAt(
              tileCenter.x + side.x * tileSize,
              tileCenter.y + side.y * tileSize,
            );
            const isDiagonalWall = isWallAt(
              tileCenter.x + (side.x + normal.x) * tileSize,
              tileCenter.y + (side.y + normal.y) * tileSize,
            );
            const isOuterCorner = !isSideWall;
            const isInnerCorner = isSideWall && isDiagonalWall;

            let sideDistance = tileSize / 2;
            if (isOuterCorner) sideDistance -= getWallDepth(side);
            if (isInnerCorner) sideDistance += getWallDepth({ x: -side.x, y: -side.y });
            const vertex = {
              x: faceCenter.x + side.x * sideDistance,
              y: faceCenter.y + side.y * sideDistance,
            };
            if (sign > 0 && (isOuterCorner || isInnerCorner)) this.wallVertices.push(vertex);
            return vertex;
          });
          this.wallEdges.push({ start, end });
        }
      }
    }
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

    const detectionCenter = { x: Math.round(room.player.x), y: Math.round(room.player.y) };
    drawVision(
      this.view,
      room,
      detectionCenter,
      this.detectionRadius,
      this.wallEdges,
      this.wallVertices,
    );
    this.filter.setPlayerDetectionRadius(
      detectionCenter.x,
      detectionCenter.y,
      room.player.won ? 0 : this.detectionRadius,
    );
  }

  isVisibleToEnemy(room: Room, enemy: Enemy, x: number, y: number) {
    const faceAngle = enemy.getFaceAngle();
    const apexOffset = (CIRCLE_TILE_RADIUS / Math.sin(VIEW_ANGLE / 2)) * room.tileSize;
    const apex = {
      x: enemy.x - Math.cos(faceAngle) * apexOffset,
      y: enemy.y - Math.sin(faceAngle) * apexOffset,
    };

    const distance = Math.hypot(x - enemy.x, y - enemy.y);
    if (distance <= CIRCLE_TILE_RADIUS * room.tileSize) {
      const angle = Math.atan2(y - enemy.y, x - enemy.x);
      const rayEnd = castRay(room, enemy, angle, CIRCLE_TILE_RADIUS * room.tileSize, this.wallEdges);
      return Math.hypot(rayEnd.x - enemy.x, rayEnd.y - enemy.y) >= distance;
    }

    const angle = Math.atan2(y - apex.y, x - apex.x);
    const rayEnd = castViewRay(room, enemy, faceAngle, apex, angle, this.wallEdges);
    return Math.hypot(rayEnd.x - apex.x, rayEnd.y - apex.y) >= Math.hypot(x - apex.x, y - apex.y);
  }
}

class VisionFilter extends Filter {
  constructor(visionMask: Texture, drawnUnderObjectsMask: Texture) {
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
          uniform sampler2D uDrawnUnderObjectsMask;
          uniform float uMinBrightness;
          uniform vec4 uFloorColor;
          uniform vec4 uHighlightColor;
          uniform vec4 uShadowColor;
          uniform vec4 uWarningColor;
          uniform vec2 uPlayerPosition;
          uniform float uDetectionRadius;

          void main() {
            vec4 texel = texture(uTexture, vTextureCoord);
            float coverage = texel.a;
            bool isWarning = texel.g < texel.a * 0.5;
            vec4 mask = texelFetch(uVisionMask, ivec2(vPosition), 0);
            bool isDrawnUnderObjects =
              texelFetch(uDrawnUnderObjectsMask, ivec2(vPosition), 0).a > 0.0;
            bool isInDetectionRadius =
              distance(vPosition, uPlayerPosition) <= uDetectionRadius;
            bool isStripe = (int(vPosition.x) + int(vPosition.y)) % 4 < 2;
            if (mask.a == 0.0 || (isDrawnUnderObjects && !isInDetectionRadius && !isStripe)) {
              finalColor = vec4(0.0);
              return;
            }

            float brightness = dot(mask.rgb, vec3(0.299, 0.587, 0.114));
            bool isHighlight = brightness >= uMinBrightness;
            vec4 color = isWarning
              ? uWarningColor
              : isHighlight
                ? uHighlightColor
                : isDrawnUnderObjects ? uFloorColor : uShadowColor;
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
          uWarningColor: {
            value: VISION_WARNING_COLOR.toArray(),
            type: "vec4<f32>",
          },
          uPlayerPosition: { value: [0, 0], type: "vec2<f32>" },
          uDetectionRadius: { value: 0, type: "f32" },
        },
        uVisionMask: visionMask.source,
        uDrawnUnderObjectsMask: drawnUnderObjectsMask.source,
      },
    });
  }

  setPlayerDetectionRadius(x: number, y: number, detectionRadius: number) {
    const { uniforms } = this.resources.visionUniforms;
    uniforms.uPlayerPosition = [x, y];
    uniforms.uDetectionRadius = detectionRadius;
  }
}

function drawVision(
  g: Graphics,
  room: Room,
  detectionCenter: { x: number; y: number },
  detectionRadius: number,
  wallEdges: Edge[],
  wallVertices: { x: number; y: number }[],
) {
  g.clear();
  const cellSize = room.field.cellSize;
  const viewRadius = VIEW_TILE_RADIUS * room.tileSize;
  for (const enemy of room.enemies) {
    if (!enemy.isProvidingVision()) continue;
    if (isDebugMode()) {
      for (const { x, y } of enemy.getFov()) {
        g.rect(x - cellSize / 2, y - cellSize / 2, cellSize, cellSize).fill(WHITE);
      }
      continue;
    }

    const enemyPosition = { x: Math.round(enemy.x), y: Math.round(enemy.y) };
    const faceAngle = enemy.getFaceAngle();
    const apexOffset = (CIRCLE_TILE_RADIUS / Math.sin(VIEW_ANGLE / 2)) * room.tileSize;
    const apex = {
      x: enemyPosition.x - Math.cos(faceAngle) * apexOffset,
      y: enemyPosition.y - Math.sin(faceAngle) * apexOffset,
    };

    const angles = [faceAngle - VIEW_ANGLE / 2, faceAngle + VIEW_ANGLE / 2];
    for (let i = 0; i < 180; i++) angles.push((i * Math.PI) / 90);

    const conePoints = getRayPolygon(room, apex, apexOffset + viewRadius, angles, wallVertices, (angle) =>
      castViewRay(room, enemyPosition, faceAngle, apex, angle, wallEdges),
    );
    g.poly(conePoints).fill(WHITE);

    const circlePoints = getRayPolygon(room, enemyPosition, CIRCLE_TILE_RADIUS * room.tileSize, angles, wallVertices, (angle) =>
      castRay(room, enemyPosition, angle, CIRCLE_TILE_RADIUS * room.tileSize, wallEdges),
    );
    g.poly(circlePoints).fill(WHITE);
  }

  if (room.player.won) return;
  const playerAngles: number[] = [];
  for (let i = 0; i < 180; i++) playerAngles.push((i * Math.PI) / 90);
  const playerPoints = getRayPolygon(
    room,
    detectionCenter,
    detectionRadius,
    playerAngles,
    wallVertices,
    (angle) => castRay(room, detectionCenter, angle, detectionRadius, wallEdges),
  );

  const smallerRadius = Math.max(0, detectionRadius - 2);
  const playerPolygonPieces: { x: number; y: number }[][] = [];
  for (let i = 0; i < playerPoints.length; i++) {
    const piecePoints = [playerPoints[i], playerPoints[(i + 1) % playerPoints.length]];
    const distances = piecePoints.map((point) =>
      Math.hypot(point.x - detectionCenter.x, point.y - detectionCenter.y),
    );
    if (distances.every((distance) => distance <= smallerRadius)) continue;

    const [outerPoints, innerPoints] = [true, false].map((isOuter) =>
      piecePoints.map((point, j) => {
        const angle = Math.atan2(point.y - detectionCenter.y, point.x - detectionCenter.x);
        const distance = isOuter ? Math.max(distances[j], smallerRadius) : smallerRadius;
        return {
          x: detectionCenter.x + Math.cos(angle) * distance,
          y: detectionCenter.y + Math.sin(angle) * distance,
        };
      }),
    );
    playerPolygonPieces.push([...outerPoints, ...innerPoints.reverse()]);
  }

  for (const enemy of room.enemies) {
    if (!enemy.isProvidingVision()) continue;
    const enemyPosition = { x: Math.round(enemy.x), y: Math.round(enemy.y) };
    const circlePoints: { x: number; y: number }[] = [];
    for (let i = 0; i < 32; i++) {
      const angle = (i * Math.PI) / 16;
      circlePoints.push({
        x: enemyPosition.x + Math.cos(angle) * room.tileSize,
        y: enemyPosition.y + Math.sin(angle) * room.tileSize,
      });
    }

    for (const piecePoints of playerPolygonPieces) {
      const warningPoints = clipPolygon(piecePoints, circlePoints);
      if (warningPoints.length < 3) continue;

      g.poly(warningPoints).fill(RED);
    }
  }

  g.circle(detectionCenter.x, detectionCenter.y, detectionRadius - 0.5).stroke({
    width: 1,
    color: WHITE,
  });
}

function getRayPolygon(
  room: Room,
  origin: { x: number; y: number },
  radius: number,
  angles: number[],
  wallVertices: { x: number; y: number }[],
  castRayAt: (angle: number) => { x: number; y: number; isBlocked: boolean },
): { x: number; y: number }[] {
  const cellSize = room.field.cellSize;
  const vertices = [...wallVertices];
  const isOpaqueNonWallCell = (cx: number, cy: number) =>
    isOpaqueCell(room, cx, cy) &&
    !room.isWall((cx + 0.5) * cellSize, (cy + 0.5) * cellSize);
  for (let cy = 0; cy <= room.level.pxHei / cellSize; cy++) {
    for (let cx = 0; cx <= room.level.pxWid / cellSize; cx++) {
      const isTopLeftOpaque = isOpaqueNonWallCell(cx - 1, cy - 1);
      const isTopRightOpaque = isOpaqueNonWallCell(cx, cy - 1);
      const isBottomLeftOpaque = isOpaqueNonWallCell(cx - 1, cy);
      const isBottomRightOpaque = isOpaqueNonWallCell(cx, cy);
      const isHorizontalEdge =
        isTopLeftOpaque === isTopRightOpaque &&
        isBottomLeftOpaque === isBottomRightOpaque;
      const isVerticalEdge =
        isTopLeftOpaque === isBottomLeftOpaque &&
        isTopRightOpaque === isBottomRightOpaque;
      const isCorner = !isHorizontalEdge && !isVerticalEdge;
      if (!isCorner) continue;

      vertices.push({ x: cx * cellSize, y: cy * cellSize });
    }
  }

  const vertexAngles: number[] = [];
  for (const vertex of vertices) {
    const vertexDistance = Math.hypot(vertex.x - origin.x, vertex.y - origin.y);
    if (vertexDistance > radius) continue;

    const vertexAngle = Math.atan2(vertex.y - origin.y, vertex.x - origin.x);
    vertexAngles.push(vertexAngle - 1e-4, vertexAngle, vertexAngle + 1e-4);
  }

  const sortedAngles = [...angles, ...vertexAngles]
    .map((angle) => Math.atan2(Math.sin(angle), Math.cos(angle)))
    .sort((a, b) => a - b);
  const rayEnds = sortedAngles.map((angle) => castRayAt(angle));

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
      const middleRayEnd = castRayAt(middle);
      if (middleRayEnd.isBlocked === rayEnd.isBlocked) {
        start = middle;
      } else {
        end = middle;
      }
    }
    points.push(castRayAt(start));
  }
  return points;
}

function clipPolygon(
  points: { x: number; y: number }[],
  convexPoints: { x: number; y: number }[],
): { x: number; y: number }[] {
  let clippedPoints = points;
  for (let i = 0; i < convexPoints.length; i++) {
    const edgeStart = convexPoints[i];
    const edgeEnd = convexPoints[(i + 1) % convexPoints.length];
    const getSide = (point: { x: number; y: number }) =>
      (edgeEnd.x - edgeStart.x) * (point.y - edgeStart.y) -
      (edgeEnd.y - edgeStart.y) * (point.x - edgeStart.x);

    const inputPoints = clippedPoints;
    clippedPoints = [];
    for (let j = 0; j < inputPoints.length; j++) {
      const point = inputPoints[j];
      const nextPoint = inputPoints[(j + 1) % inputPoints.length];
      const side = getSide(point);
      const nextSide = getSide(nextPoint);
      if (side >= 0) clippedPoints.push(point);
      if (side >= 0 !== nextSide >= 0) {
        const progress = side / (side - nextSide);
        clippedPoints.push({
          x: point.x + (nextPoint.x - point.x) * progress,
          y: point.y + (nextPoint.y - point.y) * progress,
        });
      }
    }
  }
  return clippedPoints;
}

function castViewRay(
  room: Room,
  origin: { x: number; y: number },
  faceAngle: number,
  apex: { x: number; y: number },
  angle: number,
  wallEdges: Edge[],
): { x: number; y: number; isBlocked: boolean } {
  const relativeAngle = Math.atan2(Math.sin(angle - faceAngle), Math.cos(angle - faceAngle));
  const isInViewCone = Math.abs(relativeAngle) <= VIEW_ANGLE / 2;
  const coneRelativeAngle = Math.max(-VIEW_ANGLE / 2, Math.min(VIEW_ANGLE / 2, relativeAngle));
  const coneAngle = faceAngle + coneRelativeAngle;

  const apexOffset = Math.hypot(origin.x - apex.x, origin.y - apex.y);
  const viewRadius = VIEW_TILE_RADIUS * room.tileSize;
  const startDistance = apexOffset / Math.cos(coneRelativeAngle);
  const endDistance =
    apexOffset * Math.cos(coneRelativeAngle) +
    Math.sqrt(viewRadius ** 2 - (apexOffset * Math.sin(coneRelativeAngle)) ** 2);
  const start = {
    x: apex.x + Math.cos(coneAngle) * startDistance,
    y: apex.y + Math.sin(coneAngle) * startDistance,
  };
  const cellSize = room.field.cellSize;
  const isStartOpaque =
    isOpaqueCell(room, Math.floor(start.x / cellSize), Math.floor(start.y / cellSize)) &&
    !room.hasTag(start.x, start.y, TileTagName.Highlightable);
  const isSpawned = isInViewCone && !isStartOpaque;
  return castRay(room, start, coneAngle, isSpawned ? endDistance - startDistance : 0, wallEdges);
}

function castRay(
  room: Room,
  origin: { x: number; y: number },
  angle: number,
  maxDistance: number,
  wallEdges: Edge[],
): { x: number; y: number; isBlocked: boolean } {
  const direction = { x: Math.cos(angle), y: Math.sin(angle) };

  const cellSize = room.field.cellSize;
  let cx = Math.floor(origin.x / cellSize);
  let cy = Math.floor(origin.y / cellSize);
  const stepX = Math.sign(direction.x);
  const stepY = Math.sign(direction.y);
  const columnDistance = Math.abs(cellSize / direction.x);
  const rowDistance = Math.abs(cellSize / direction.y);
  const nextColumnX = (direction.x > 0 ? cx + 1 : cx) * cellSize;
  const nextRowY = (direction.y > 0 ? cy + 1 : cy) * cellSize;
  let distanceToNextColumn =
    direction.x !== 0 ? (nextColumnX - origin.x) / direction.x : Infinity;
  let distanceToNextRow =
    direction.y !== 0 ? (nextRowY - origin.y) / direction.y : Infinity;

  let wallDistance = Infinity;
  for (const { start, end } of wallEdges) {
    const edgeDx = end.x - start.x;
    const edgeDy = end.y - start.y;
    const denominator = direction.x * edgeDy - direction.y * edgeDx;
    if (denominator === 0) continue;

    const startDx = start.x - origin.x;
    const startDy = start.y - origin.y;
    const edgeDistance = (startDx * edgeDy - startDy * edgeDx) / denominator;
    const edgeProgress = (startDx * direction.y - startDy * direction.x) / denominator;
    if (edgeDistance >= 0 && edgeProgress >= 0 && edgeProgress <= 1) {
      wallDistance = Math.min(wallDistance, edgeDistance);
    }
  }

  let distance = 0;
  let isInsideHighlightable = false;
  while (distance < Math.min(maxDistance, wallDistance)) {
    const cellCenter = { x: (cx + 0.5) * cellSize, y: (cy + 0.5) * cellSize };
    if (!room.isWall(cellCenter.x, cellCenter.y)) {
      const isOpaque = isOpaqueCell(room, cx, cy);
      const isHighlightable = room.hasTag(
        cellCenter.x,
        cellCenter.y,
        TileTagName.Highlightable,
      );
      if (isOpaque && !isHighlightable) break;
      if (!isOpaque && isInsideHighlightable) break;
      isInsideHighlightable = isOpaque;
    }

    if (distanceToNextColumn < distanceToNextRow) {
      distance = distanceToNextColumn;
      distanceToNextColumn += columnDistance;
      cx += stepX;
    } else {
      distance = distanceToNextRow;
      distanceToNextRow += rowDistance;
      cy += stepY;
    }
  }

  const rayDistance = Math.min(distance, wallDistance, maxDistance);
  return {
    x: origin.x + direction.x * rayDistance,
    y: origin.y + direction.y * rayDistance,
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
