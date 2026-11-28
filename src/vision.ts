import { Mrpas } from "mrpas";
import { Color, Filter, GlProgram, Graphics, type Texture } from "pixi.js";
import { VISION, FLOOR, VISION_LIGHT, WHITE } from "./colors";
import { TileTagName } from "./constants";
import { isDebugMode } from "./debug";
import {
  CIRCLE_TILE_RADIUS,
  deltaAngle,
  VIEW_ANGLE,
  type Enemy,
} from "./enemy";
import type { Creature } from "./creature";
import { Preconditions } from "./preconditions";
import type { Room } from "./room";

export const VISION_MIN_BRIGHTNESS = 0.32;
const VISION_FLOOR_COLOR = new Color(VISION);
const VISION_HIGHLIGHT_COLOR = new Color(VISION_LIGHT);
export const VISION_SHADOW_COLOR = new Color(FLOOR);

type Edge = { start: { x: number; y: number }; end: { x: number; y: number } };

export class Vision {
  readonly view: Graphics;
  private readonly filter: VisionFilter;
  private detectionRadius: number | null = null;
  private detectionCenter = { x: 0, y: 0 };
  private readonly wallEdges: Edge[] = [];
  private readonly wallVertices: { x: number; y: number }[] = [];
  private vertices: { x: number; y: number }[] = [];

  constructor(room: Room, visionMask: Texture, drawnUnderObjectsMask: Texture) {
    this.filter = new VisionFilter(visionMask, drawnUnderObjectsMask);
    this.view = new Graphics({ filters: this.filter });

    const { tileSize } = room;
    const { pxWid, pxHei } = room.level;
    const isOutsideRoom = (x: number, y: number) =>
      x < 0 || y < 0 || x >= pxWid || y >= pxHei;
    const isWallAt = (x: number, y: number) =>
      isOutsideRoom(x, y) || room.isWall(x, y);
    const getWallDepth = (normal: { x: number; y: number }) =>
      normal.y > 0 ? 6 : 2;

    for (let ty = 0; ty < pxHei / tileSize; ty++) {
      for (let tx = 0; tx < pxWid / tileSize; tx++) {
        const tilePos = { x: (tx + 0.5) * tileSize, y: (ty + 0.5) * tileSize };
        if (!isWallAt(tilePos.x, tilePos.y)) continue;

        for (const normal of [
          { x: 1, y: 0 },
          { x: -1, y: 0 },
          { x: 0, y: 1 },
          { x: 0, y: -1 },
        ]) {
          const isFace = !isWallAt(
            tilePos.x + normal.x * tileSize,
            tilePos.y + normal.y * tileSize,
          );
          if (!isFace) continue;

          const faceDistance = tileSize / 2 - getWallDepth(normal);
          const faceCenter = {
            x: tilePos.x + normal.x * faceDistance,
            y: tilePos.y + normal.y * faceDistance,
          };
          const [start, end] = [-1, 1].map((sign) => {
            const side = { x: -normal.y * sign, y: normal.x * sign };
            const isSideWall = isWallAt(
              tilePos.x + side.x * tileSize,
              tilePos.y + side.y * tileSize,
            );
            const diagonalTilePos = {
              x: tilePos.x + (side.x + normal.x) * tileSize,
              y: tilePos.y + (side.y + normal.y) * tileSize,
            };
            const isDiagonalWall = isWallAt(
              diagonalTilePos.x,
              diagonalTilePos.y,
            );
            const isOuterCorner = !isSideWall;
            const isInnerCorner = isSideWall && isDiagonalWall;

            let sideDistance = tileSize / 2;
            if (isOuterCorner) sideDistance -= getWallDepth(side);
            if (isInnerCorner)
              sideDistance += getWallDepth({ x: -side.x, y: -side.y });
            const vertex = {
              x: Math.min(
                pxWid,
                Math.max(0, faceCenter.x + side.x * sideDistance),
              ),
              y: Math.min(
                pxHei,
                Math.max(0, faceCenter.y + side.y * sideDistance),
              ),
            };
            const isSharedCorner = !isOutsideRoom(
              diagonalTilePos.x,
              diagonalTilePos.y,
            );
            if (
              (sign > 0 || !isSharedCorner) &&
              (isOuterCorner || isInnerCorner)
            ) {
              this.wallVertices.push(vertex);
            }
            if (normal.y > 0 && isOuterCorner) {
              const spikeTip = {
                x: vertex.x,
                y: vertex.y + getWallDepth(normal) - getWallDepth(side),
              };
              this.wallEdges.push({ start: vertex, end: spikeTip });
              this.wallVertices.push(spikeTip);
            }
            return vertex;
          });
          this.wallEdges.push({ start, end });
        }
      }
    }
  }

  render(room: Room) {
    const targetDetectionRadius =
      room.player.getDetectionTileRadius() * room.tileSize;
    if (this.detectionRadius == null) {
      this.detectionRadius = targetDetectionRadius;
    } else {
      const d = targetDetectionRadius - this.detectionRadius;
      this.detectionRadius += d * (d > 0 ? 0.8 : 0.2);
    }

    this.detectionCenter = {
      x: Math.round(room.player.x),
      y: Math.round(room.player.y),
    };

    const cellSize = room.field.cellSize;
    this.vertices = [...this.wallVertices];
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

        this.vertices.push({ x: cx * cellSize, y: cy * cellSize });
      }
    }

    drawVision(this.view, room, this.wallEdges, this.vertices);
    this.filter.setPlayerDetectionRadius(
      this.detectionCenter.x,
      this.detectionCenter.y,
      room.player.won ? 0 : this.detectionRadius,
    );
  }

  getDetectionCircle() {
    return {
      center: this.detectionCenter,
      radius: Preconditions.require(this.detectionRadius),
    };
  }

  findDetectionCells(room: Room) {
    const { detectionCenter } = this;
    const detectionRadius = Math.round(
      Preconditions.require(this.detectionRadius),
    );
    const smallerRadius = Math.max(0, detectionRadius - 1);
    const getPlayerAngle = (point: { x: number; y: number }) =>
      Math.atan2(point.y - detectionCenter.y, point.x - detectionCenter.x);

    const enemyAngleRanges: { start: number; size: number }[] = [];
    for (const enemy of room.enemies) {
      if (!enemy.isProvidingVision()) continue;
      const enemyPosition = { x: Math.round(enemy.x), y: Math.round(enemy.y) };
      const enemyDistance = Math.hypot(
        enemyPosition.x - detectionCenter.x,
        enemyPosition.y - detectionCenter.y,
      );
      const widestRadius = Math.min(
        detectionRadius,
        Math.max(
          smallerRadius,
          Math.sqrt(Math.max(0, enemyDistance ** 2 - room.tileSize ** 2)),
        ),
      );
      const enemyHalfAngle = Math.acos(
        Math.max(
          -1,
          Math.min(
            1,
            (enemyDistance ** 2 + widestRadius ** 2 - room.tileSize ** 2) /
              (2 * enemyDistance * widestRadius),
          ),
        ),
      );
      enemyAngleRanges.push({
        start: getPlayerAngle(enemyPosition) - enemyHalfAngle,
        size: enemyHalfAngle * 2,
      });
    }

    const detectionCells: {
      cellPos: { x: number; y: number };
      isWarning: boolean;
    }[] = [];
    forEachVisibleCellPos(
      room,
      room.player.x,
      room.player.y,
      detectionRadius,
      (cellPos) => {
        const angle = getPlayerAngle(cellPos);
        detectionCells.push({
          cellPos,
          isWarning: enemyAngleRanges.some(
            ({ start, size }) => wrapAngle(angle - start) <= size,
          ),
        });
      },
    );
    return detectionCells;
  }

  isCreatureInVision(room: Room, enemy: Enemy, creature: Creature) {
    const faceAngle = enemy.getFaceAngle();
    const apexOffset =
      (CIRCLE_TILE_RADIUS / Math.sin(VIEW_ANGLE / 2)) * room.tileSize;
    const apex = {
      x: enemy.x - Math.cos(faceAngle) * apexOffset,
      y: enemy.y - Math.sin(faceAngle) * apexOffset,
    };

    const directions = [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
    ];
    return directions.some((direction) => {
      const fovPoint = {
        x: creature.x + direction.x * creature.radius,
        y: creature.y + direction.y * creature.radius,
      };
      if (!enemy.isInFov(room, fovPoint.x, fovPoint.y)) return false;

      const x = creature.x + direction.x * creature.radius * 0.5;
      const y = creature.y + direction.y * creature.radius * 0.5;
      const distance = Math.hypot(x - enemy.x, y - enemy.y);
      const circleRadius = (CIRCLE_TILE_RADIUS - 0.25) * room.tileSize;
      if (distance <= circleRadius) {
        const angle = Math.atan2(y - enemy.y, x - enemy.x);
        const rayEnd = castRay(
          room,
          enemy,
          angle,
          circleRadius,
          this.wallEdges,
        );
        return Math.hypot(rayEnd.x - enemy.x, rayEnd.y - enemy.y) >= distance;
      }

      const angle = Math.atan2(y - apex.y, x - apex.x);
      const rayEnd = castViewRay(
        room,
        enemy,
        faceAngle,
        apex,
        angle,
        this.wallEdges,
      );
      return (
        Math.hypot(rayEnd.x - apex.x, rayEnd.y - apex.y) >=
        Math.hypot(x - apex.x, y - apex.y)
      );
    });
  }
}

export function forEachVisibleCellPos(
  room: Room,
  x: number,
  y: number,
  radius: number,
  callback: (cellPos: { x: number; y: number }) => void,
) {
  const cellSize = room.field.cellSize;
  const isTransparentCell = (cx: number, cy: number) =>
    room.isTransparent((cx + 0.5) * cellSize, (cy + 0.5) * cellSize);
  const mrpas = new Mrpas(
    room.level.pxWid / cellSize,
    room.level.pxHei / cellSize,
    isTransparentCell,
  );
  mrpas.compute(
    Math.floor(x / cellSize),
    Math.floor(y / cellSize),
    Math.ceil(radius / cellSize),
    (cx, cy) => {
      if (!isTransparentCell(cx, cy)) return;
      callback({ x: (cx + 0.5) * cellSize, y: (cy + 0.5) * cellSize });
    },
  );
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
          uniform vec2 uPlayerPosition;
          uniform float uDetectionRadius;

          void main() {
            float coverage = texture(uTexture, vTextureCoord).a;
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
            vec4 color = isHighlight
              ? uHighlightColor
              : isDrawnUnderObjects ? uFloorColor : uShadowColor;
            finalColor = vec4(color.rgb * color.a, color.a) * coverage;
          }
        `,
      }),
      resources: {
        visionUniforms: {
          uMinBrightness: { value: VISION_MIN_BRIGHTNESS, type: "f32" },
          uFloorColor: {
            value: VISION_FLOOR_COLOR.toArray(),
            type: "vec4<f32>",
          },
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
  wallEdges: Edge[],
  vertices: { x: number; y: number }[],
) {
  g.clear();
  const cellSize = room.field.cellSize;
  for (const enemy of room.enemies) {
    if (!enemy.isProvidingVision()) continue;
    if (isDebugMode()) {
      for (const { x, y } of enemy.getFov()) {
        g.rect(x - cellSize / 2, y - cellSize / 2, cellSize, cellSize).fill(
          WHITE,
        );
      }
      continue;
    }

    const enemyPosition = { x: Math.round(enemy.x), y: Math.round(enemy.y) };
    const faceAngle = enemy.getFaceAngle();
    const apexOffset =
      (CIRCLE_TILE_RADIUS / Math.sin(VIEW_ANGLE / 2)) * room.tileSize;
    const apex = {
      x: enemyPosition.x - Math.cos(faceAngle) * apexOffset,
      y: enemyPosition.y - Math.sin(faceAngle) * apexOffset,
    };

    const side = { x: -Math.sin(faceAngle), y: Math.cos(faceAngle) };
    const startHalfWidth = apexOffset * Math.tan(VIEW_ANGLE / 2);
    const [startLineStart, startLineEnd] = [-1, 1].map((sign) => ({
      x: enemyPosition.x + side.x * startHalfWidth * sign,
      y: enemyPosition.y + side.y * startHalfWidth * sign,
    }));
    const startLineCrossings: { x: number; y: number }[] = [];
    for (const axis of ["x", "y"] as const) {
      const min = Math.min(startLineStart[axis], startLineEnd[axis]);
      const max = Math.max(startLineStart[axis], startLineEnd[axis]);
      for (
        let line = (Math.floor(min / cellSize) + 1) * cellSize;
        line < max;
        line += cellSize
      ) {
        const t =
          (line - startLineStart[axis]) /
          (startLineEnd[axis] - startLineStart[axis]);
        startLineCrossings.push({
          x: startLineStart.x + (startLineEnd.x - startLineStart.x) * t,
          y: startLineStart.y + (startLineEnd.y - startLineStart.y) * t,
        });
      }
    }

    const coneRelativeAngles = [-VIEW_ANGLE / 2, VIEW_ANGLE / 2];
    for (const vertex of [...vertices, ...startLineCrossings]) {
      const coneRelativeAngle = deltaAngle(
        faceAngle,
        Math.atan2(vertex.y - apex.y, vertex.x - apex.x),
      );
      coneRelativeAngles.push(
        coneRelativeAngle - 1e-4,
        coneRelativeAngle,
        coneRelativeAngle + 1e-4,
      );
    }
    const conePoints = [
      startLineStart,
      ...coneRelativeAngles
        .filter(
          (coneRelativeAngle) => Math.abs(coneRelativeAngle) <= VIEW_ANGLE / 2,
        )
        .sort((a, b) => a - b)
        .map((coneRelativeAngle) =>
          castViewRay(
            room,
            enemyPosition,
            faceAngle,
            apex,
            faceAngle + coneRelativeAngle,
            wallEdges,
          ),
        ),
      startLineEnd,
    ];
    g.poly(conePoints).fill(WHITE);

    const angles: number[] = [];
    for (let i = 0; i < 180; i++) angles.push((i * Math.PI) / 90);

    const circlePoints = getRayPolygon(
      enemyPosition,
      CIRCLE_TILE_RADIUS * room.tileSize,
      angles,
      vertices,
      (angle) =>
        castRay(
          room,
          enemyPosition,
          angle,
          CIRCLE_TILE_RADIUS * room.tileSize,
          wallEdges,
        ),
    );
    g.poly(circlePoints).fill(WHITE);
  }
}

function getRayPolygon(
  origin: { x: number; y: number },
  radius: number,
  angles: number[],
  vertices: { x: number; y: number }[],
  castRayAt: (angle: number) => { x: number; y: number; isBlocked: boolean },
): { x: number; y: number }[] {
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

function wrapAngle(angle: number) {
  return ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
}

function castViewRay(
  room: Room,
  origin: { x: number; y: number },
  faceAngle: number,
  apex: { x: number; y: number },
  angle: number,
  wallEdges: Edge[],
): { x: number; y: number; isBlocked: boolean } {
  const relativeAngle = Math.atan2(
    Math.sin(angle - faceAngle),
    Math.cos(angle - faceAngle),
  );
  const isInViewCone = Math.abs(relativeAngle) <= VIEW_ANGLE / 2;
  const coneRelativeAngle = Math.max(
    -VIEW_ANGLE / 2,
    Math.min(VIEW_ANGLE / 2, relativeAngle),
  );
  const coneAngle = faceAngle + coneRelativeAngle;

  const apexOffset = Math.hypot(origin.x - apex.x, origin.y - apex.y);
  const startDistance = apexOffset / Math.cos(coneRelativeAngle);
  const start = {
    x: apex.x + Math.cos(coneAngle) * startDistance,
    y: apex.y + Math.sin(coneAngle) * startDistance,
  };
  const cellSize = room.field.cellSize;
  const isStartOpaque =
    isOpaqueCell(
      room,
      Math.floor(start.x / cellSize),
      Math.floor(start.y / cellSize),
    ) && !room.hasTag(start.x, start.y, TileTagName.Highlightable);
  const isSpawned = isInViewCone && !isStartOpaque;
  return castRay(
    room,
    start,
    coneAngle,
    isSpawned ? Infinity : 0,
    wallEdges,
  );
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
    const edgeProgress =
      (startDx * direction.y - startDy * direction.x) / denominator;
    if (edgeDistance >= 0 && edgeProgress >= 0 && edgeProgress <= 1) {
      wallDistance = Math.min(wallDistance, edgeDistance);
    }
  }

  let distance = 0;
  let isInsideHighlightable = false;
  while (distance < Math.min(maxDistance, wallDistance)) {
    const cellPos = { x: (cx + 0.5) * cellSize, y: (cy + 0.5) * cellSize };
    if (!room.isWall(cellPos.x, cellPos.y)) {
      const isOpaque = isOpaqueCell(room, cx, cy);
      const isHighlightable = room.hasTag(
        cellPos.x,
        cellPos.y,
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
