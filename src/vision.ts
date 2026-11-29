import { Mrpas } from "mrpas";
import { Color, Filter, GlProgram, Graphics, type Texture } from "pixi.js";
import { VISION, FLOOR, VISION_LIGHT, WHITE } from "./colors";
import { TileTagName } from "./constants";
import { debugOverlay, isDebugMode } from "./debug";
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

type Edge = {
  start: { x: number; y: number };
  end: { x: number; y: number };
  normal: { x: number; y: number };
};

export class Vision {
  readonly view: Graphics;
  private readonly filter: VisionFilter;
  private detectionRadius: number | null = null;
  private detectionCenter = { x: 0, y: 0 };
  private wallEdges: Edge[] = [];
  private wallVertices: { x: number; y: number }[] = [];

  constructor(room: Room, visionMask: Texture, drawnUnderObjectsMask: Texture) {
    this.filter = new VisionFilter(visionMask, drawnUnderObjectsMask);
    this.view = new Graphics({ filters: this.filter });
    this.buildWalls(room);
  }

  buildWalls(room: Room) {
    const { tileSize } = room;
    const { pxWid, pxHei } = room.level;

    this.wallEdges = [];
    this.wallVertices = [
      { x: 0, y: 0 },
      { x: pxWid, y: 0 },
      { x: 0, y: pxHei },
      { x: pxWid, y: pxHei },
    ];
    const groups = [
      {
        isInGroupAt: (x: number, y: number) => isWallAt(room, x, y),
        getWallDepth: (
          tilePos: { x: number; y: number },
          normal: { x: number; y: number },
        ) => {
          if (
            isOutsideRoom(room, tilePos.x, tilePos.y) ||
            room.isWall(tilePos.x, tilePos.y)
          ) {
            return normal.y > 0 ? 6 : 2;
          }
          return 1;
        },
        normalDirection: 1,
      },
      {
        isInGroupAt: (x: number, y: number) =>
          room.hasTag(x, y, TileTagName.Highlightable),
        getWallDepth: () => 0,
        normalDirection: -1,
      },
    ];
    for (const group of groups) {
      const addWallEdge = (
        start: { x: number; y: number },
        end: { x: number; y: number },
        normal: { x: number; y: number },
      ) =>
        this.wallEdges.push({
          start,
          end,
          normal: {
            x: normal.x * group.normalDirection,
            y: normal.y * group.normalDirection,
          },
        });

      for (let ty = 0; ty < pxHei / tileSize; ty++) {
        for (let tx = 0; tx < pxWid / tileSize; tx++) {
          const tilePos = {
            x: (tx + 0.5) * tileSize,
            y: (ty + 0.5) * tileSize,
          };
          if (!group.isInGroupAt(tilePos.x, tilePos.y)) continue;

          for (const normal of [
            { x: 1, y: 0 },
            { x: -1, y: 0 },
            { x: 0, y: 1 },
            { x: 0, y: -1 },
          ]) {
            const isFace = !group.isInGroupAt(
              tilePos.x + normal.x * tileSize,
              tilePos.y + normal.y * tileSize,
            );
            if (!isFace) continue;

            const faceDistance =
              tileSize / 2 - group.getWallDepth(tilePos, normal);
            const faceCenter = {
              x: tilePos.x + normal.x * faceDistance,
              y: tilePos.y + normal.y * faceDistance,
            };
            const [start, end] = [-1, 1].map((sign) => {
              const side = { x: -normal.y * sign, y: normal.x * sign };
              const sideTilePos = {
                x: tilePos.x + side.x * tileSize,
                y: tilePos.y + side.y * tileSize,
              };
              const isSideWall = group.isInGroupAt(
                sideTilePos.x,
                sideTilePos.y,
              );
              const diagonalTilePos = {
                x: tilePos.x + (side.x + normal.x) * tileSize,
                y: tilePos.y + (side.y + normal.y) * tileSize,
              };
              const isDiagonalWall = group.isInGroupAt(
                diagonalTilePos.x,
                diagonalTilePos.y,
              );
              const isOuterCorner = !isSideWall;
              const isInnerCorner = isSideWall && isDiagonalWall;

              let sideDistance = tileSize / 2;
              if (isInnerCorner) {
                sideDistance += group.getWallDepth(diagonalTilePos, {
                  x: -side.x,
                  y: -side.y,
                });
              }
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
              if (isOuterCorner) {
                const tileCorner = {
                  x: tilePos.x + ((normal.x + side.x) * tileSize) / 2,
                  y: tilePos.y + ((normal.y + side.y) * tileSize) / 2,
                };
                addWallEdge(vertex, tileCorner, { x: -side.x, y: -side.y });
                this.wallVertices.push(vertex);
                if (sign > 0) {
                  this.wallVertices.push(tileCorner);
                  const faceCrossingDistance =
                    tileSize / 2 - group.getWallDepth(tilePos, side);
                  this.wallVertices.push({
                    x: faceCenter.x + side.x * faceCrossingDistance,
                    y: faceCenter.y + side.y * faceCrossingDistance,
                  });
                }
              }
              const isSharedCorner = !isOutsideRoom(
                room,
                diagonalTilePos.x,
                diagonalTilePos.y,
              );
              if (isInnerCorner && (sign > 0 || !isSharedCorner)) {
                this.wallVertices.push(vertex);
              }

              const stepLength =
                group.getWallDepth(tilePos, normal) -
                group.getWallDepth(sideTilePos, normal);
              if (
                sign > 0 &&
                isSideWall &&
                !isDiagonalWall &&
                stepLength !== 0
              ) {
                const stepEnd = {
                  x: vertex.x + normal.x * stepLength,
                  y: vertex.y + normal.y * stepLength,
                };
                addWallEdge(vertex, stepEnd, {
                  x: -side.x * Math.sign(stepLength),
                  y: -side.y * Math.sign(stepLength),
                });
                this.wallVertices.push(vertex, stepEnd);
              }
              return vertex;
            });
            addWallEdge(start, end, normal);
          }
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

    drawVision(this.view, room, this.wallEdges, this.wallVertices);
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
      if (!enemyHalfAngle) continue;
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
        deltaAngle(faceAngle, angle),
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
          uniform highp vec4 uInputSize;
          uniform sampler2D uVisionMask;
          uniform sampler2D uDrawnUnderObjectsMask;
          uniform float uMinBrightness;
          uniform vec4 uFloorColor;
          uniform vec4 uHighlightColor;
          uniform vec4 uShadowColor;
          uniform vec2 uPlayerPosition;
          uniform float uDetectionRadius;

          void main() {
            vec2 position = floor(vPosition) + 0.5;
            float coverage = texture(uTexture, vTextureCoord + (position - vPosition) * uInputSize.zw).a;
            vec4 mask = texelFetch(uVisionMask, ivec2(position), 0);
            bool isDrawnUnderObjects =
              texelFetch(uDrawnUnderObjectsMask, ivec2(position), 0).a > 0.0;
            bool isInDetectionRadius =
              distance(position, uPlayerPosition) <= uDetectionRadius;
            bool isDot = int(position.x + position.y) % 4 < 2;
            if (mask.a == 0.0) {
              finalColor = vec4(0.0);
              return;
            }

            float brightness = dot(mask.rgb, vec3(0.299, 0.587, 0.114));
            bool isHighlight = brightness >= uMinBrightness;
            vec4 color = isHighlight
              ? uHighlightColor
              : isDrawnUnderObjects ? uFloorColor : uShadowColor;
            if (isDrawnUnderObjects && !isInDetectionRadius && !isDot) {
              color.rgb *= 0.75;
            }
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
      resolution: 1,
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
  if (isDebugMode()) {
    for (const vertex of vertices) debugOverlay.point(vertex.x, vertex.y);
  }
  for (const enemy of room.enemies) {
    if (!enemy.isProvidingVision()) continue;
    if (isDebugMode()) {
      for (const { x, y } of enemy.getFov()) {
        g.rect(x - cellSize / 2, y - cellSize / 2, cellSize, cellSize).fill(
          WHITE,
        );
      }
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
    const [startLineStart, startLineEnd] = [-1, 1].map((sign) => {
      const end = {
        x: enemyPosition.x + side.x * startHalfWidth * sign,
        y: enemyPosition.y + side.y * startHalfWidth * sign,
      };
      const getPosAt = (fraction: number) => ({
        x: enemyPosition.x + (end.x - enemyPosition.x) * fraction,
        y: enemyPosition.y + (end.y - enemyPosition.y) * fraction,
      });

      const crossingFractions = [0, 1];
      for (const axis of ["x", "y"] as const) {
        const min = Math.min(enemyPosition[axis], end[axis]);
        const max = Math.max(enemyPosition[axis], end[axis]);
        for (
          let line = (Math.floor(min / room.tileSize) + 1) * room.tileSize;
          line < max;
          line += room.tileSize
        ) {
          crossingFractions.push(
            (line - enemyPosition[axis]) / (end[axis] - enemyPosition[axis]),
          );
        }
      }
      crossingFractions.sort((a, b) => a - b);

      let clipFraction = 1;
      for (let i = 0; i + 1 < crossingFractions.length; i++) {
        const middle = getPosAt(
          (crossingFractions[i] + crossingFractions[i + 1]) / 2,
        );
        if (
          isOutsideRoom(room, middle.x, middle.y) ||
          !room.isTransparent(middle.x, middle.y)
        ) {
          clipFraction = crossingFractions[i];
          break;
        }
      }
      return {
        pos: getPosAt(clipFraction),
        coneRelativeAngle:
          sign *
          Math.min(
            VIEW_ANGLE / 2,
            Math.atan2(clipFraction * startHalfWidth, apexOffset),
          ),
      };
    });

    const coneRelativeAngles = [
      startLineStart.coneRelativeAngle + 1e-4,
      startLineEnd.coneRelativeAngle - 1e-4,
    ];
    for (const vertex of vertices) {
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
      startLineStart.pos,
      ...coneRelativeAngles
        .filter(
          (coneRelativeAngle) =>
            coneRelativeAngle >= startLineStart.coneRelativeAngle &&
            coneRelativeAngle <= startLineEnd.coneRelativeAngle,
        )
        .sort((a, b) => a - b)
        .map((coneRelativeAngle) =>
          castViewRay(
            room,
            enemyPosition,
            faceAngle,
            apex,
            coneRelativeAngle,
            wallEdges,
          ),
        ),
      startLineEnd.pos,
    ];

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

    if (isDebugMode()) {
      debugOverlay.poly(conePoints);
      debugOverlay.poly(circlePoints);
    } else {
      g.poly(conePoints).fill(WHITE);
      g.poly(circlePoints).fill(WHITE);
    }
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
  relativeAngle: number,
  wallEdges: Edge[],
): { x: number; y: number; isBlocked: boolean } {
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
  const isStartInWall = isWallAt(room, start.x, start.y);
  const isSpawned = isInViewCone && !isStartInWall;
  return castRay(room, start, coneAngle, isSpawned ? Infinity : 0, wallEdges);
}

function castRay(
  room: Room,
  origin: { x: number; y: number },
  angle: number,
  maxDistance: number,
  wallEdges: Edge[],
): { x: number; y: number; isBlocked: boolean } {
  const direction = { x: Math.cos(angle), y: Math.sin(angle) };

  let wallDistance = Infinity;
  for (const { start, end, normal } of wallEdges) {
    if (direction.x * normal.x + direction.y * normal.y >= 0) continue;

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

  const { pxWid, pxHei } = room.level;
  const getRoomExitDistance = (pos: number, step: number, size: number) =>
    step > 0 ? (size - pos) / step : step < 0 ? -pos / step : Infinity;
  const roomExitDistance = Math.min(
    getRoomExitDistance(origin.x, direction.x, pxWid),
    getRoomExitDistance(origin.y, direction.y, pxHei),
  );

  const rayDistance = Math.max(
    0,
    Math.min(wallDistance, roomExitDistance, maxDistance),
  );
  return {
    x: origin.x + direction.x * rayDistance,
    y: origin.y + direction.y * rayDistance,
    isBlocked: rayDistance < maxDistance,
  };
}

function isWallAt(room: Room, x: number, y: number): boolean {
  return (
    isOutsideRoom(room, x, y) ||
    room.isWall(x, y) ||
    (!room.isTransparent(x, y) && !room.hasTag(x, y, TileTagName.Highlightable))
  );
}

function isOutsideRoom(room: Room, x: number, y: number): boolean {
  return x < 0 || y < 0 || x >= room.level.pxWid || y >= room.level.pxHei;
}
