import type PF from "pathfinding";

export function smoothenPath(grid: PF.Grid, path: number[][]): number[][] {
  if (path.length < 3) return path;

  let start = path[0];
  const smoothPath = [start];
  for (let i = 2; i < path.length; i++) {
    if (isLineWalkable(grid, start, path[i])) continue;
    start = path[i - 1];
    smoothPath.push(start);
  }
  smoothPath.push(path.at(-1)!);
  return smoothPath;
}

function isLineWalkable(grid: PF.Grid, from: number[], to: number[]): boolean {
  let [tx, ty] = from;
  const [toTx, toTy] = to;
  const tileDx = Math.abs(toTx - tx);
  const tileDy = -Math.abs(toTy - ty);
  const stepX = Math.sign(toTx - tx);
  const stepY = Math.sign(toTy - ty);
  let error = tileDx + tileDy;

  while (tx !== toTx || ty !== toTy) {
    const movesX = 2 * error >= tileDy;
    const movesY = 2 * error <= tileDx;
    if (
      movesX &&
      movesY &&
      (!grid.isWalkableAt(tx + stepX, ty) || !grid.isWalkableAt(tx, ty + stepY))
    ) {
      return false;
    }

    if (movesX) {
      error += tileDy;
      tx += stepX;
    }
    if (movesY) {
      error += tileDx;
      ty += stepY;
    }
    if (
      !grid.isWalkableAt(tx, ty) ||
      !grid.isWalkableAt(tx + stepX, ty) ||
      !grid.isWalkableAt(tx, ty + stepY)
    ) {
      return false;
    }
  }
  return true;
}
