import type { Facing } from "./constants";
import { Preconditions } from "./preconditions";
import {
  getClockwiseFacing,
  getCounterclockwiseFacing,
  getOppositeFacing,
  type Room,
} from "./room";

type Tile = { tx: number; ty: number };
type ReachedEntry<State> = {
  state: State;
  cost: number;
  parentKey: string | null;
};
type Reached<State> = Map<string, ReachedEntry<State>>;

export class Pathfinder {
  constructor(private readonly room: Room) {}

  findPath(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    getExtraCost: (x: number, y: number) => number = () => 0,
  ): { x: number; y: number }[] {
    const from = this.room.getTile(fromX, fromY);
    const to = this.room.getTile(toX, toY);
    if (from.tx === to.tx && from.ty === to.ty) return [];

    const getTileExtraCost = (tx: number, ty: number) => {
      const tilePos = this.room.getPosByTile(tx, ty);
      return getExtraCost(tilePos.x, tilePos.y);
    };
    const { reached, goal } = this.searchPaths(
      from,
      this.getTileKey,
      ({ tx, ty }) =>
        this.getWalkableNeighborTiles(tx, ty, to).map(
          ({ tileDist, ...tile }) => ({
            state: tile,
            cost: tileDist + getTileExtraCost(tile.tx, tile.ty),
          }),
        ),
      ({ tx, ty }) => tx === to.tx && ty === to.ty,
      Infinity,
      ({ tx, ty }) => {
        const tileDx = Math.abs(to.tx - tx);
        const tileDy = Math.abs(to.ty - ty);
        return (
          Math.max(tileDx, tileDy) + (Math.SQRT2 - 1) * Math.min(tileDx, tileDy)
        );
      },
    );
    if (!goal) return [];
    return this.smoothenPath(this.getPathTo(reached, goal), getTileExtraCost)
      .slice(1)
      .map(({ tx, ty }) => this.room.getPosByTile(tx, ty));
  }

  findPathsWithinSteps(
    x: number,
    y: number,
    maxSteps: number,
  ): {
    path: { x: number; y: number }[];
    isAtEdge: boolean;
    hasUnreachedNeighbor: boolean;
  }[] {
    const getNextMoves = ({ tx, ty }: Tile) =>
      this.getWalkableNeighborTiles(tx, ty).map(({ tileDist, ...tile }) => ({
        state: tile,
        cost: 1,
      }));
    const { reached } = this.searchPaths(
      this.room.getTile(x, y),
      this.getTileKey,
      getNextMoves,
      () => false,
      maxSteps,
    );
    const s = this.room.tileSize;
    return [...reached.values()].map((entry) => {
      const { state } = entry;
      const tilePos = this.room.getPosByTile(state.tx, state.ty);
      return {
        path: this.getPathTo(reached, entry).map(({ tx, ty }) =>
          this.room.getPosByTile(tx, ty),
        ),
        isAtEdge:
          this.room.getTileIndex(tilePos.x, tilePos.y - s) == null ||
          this.room.getTileIndex(tilePos.x, tilePos.y + s) == null ||
          this.room.getTileIndex(tilePos.x - s, tilePos.y) == null ||
          this.room.getTileIndex(tilePos.x + s, tilePos.y) == null,
        hasUnreachedNeighbor: getNextMoves(state).some(
          (move) => !reached.has(this.getTileKey(move.state)),
        ),
      };
    });
  }

  findVehiclePath(
    x: number,
    y: number,
    facing: Facing,
    isBackingUp: boolean,
    isTarget: (x: number, y: number, facing: Facing) => boolean,
  ): {
    path: { x: number; y: number; facing: Facing; isBackingUp: boolean }[];
    target: { x: number; y: number };
  } | null {
    interface Move {
      x: number;
      y: number;
      facing: Facing;
      isBackingUp: boolean;
      corner: { x: number; y: number } | null;
      target: { x: number; y: number } | null;
    }
    const room = this.room;
    const { reached, goal } = this.searchPaths<Move>(
      {
        ...room.getTilePos(x, y),
        facing,
        isBackingUp,
        corner: null,
        target: null,
      },
      (move) => `${move.x},${move.y},${move.facing},${move.isBackingUp}`,
      (move) => {
        const forward = room.getTilePosInFront(move.x, move.y, move.facing);
        const backward = room.getTilePosInFront(
          move.x,
          move.y,
          getOppositeFacing(move.facing),
        );
        const fork = room.getTilePosInFront(forward.x, forward.y, move.facing);
        const nextMoves = [
          {
            ...forward,
            facing: move.facing,
            isBackingUp: false,
            corner: null,
            clearance: [forward],
            cost: 1,
            target: isTarget(fork.x, fork.y, move.facing) ? fork : null,
          },
          {
            ...backward,
            facing: move.facing,
            isBackingUp: true,
            corner: null,
            clearance: [backward],
            cost: 2,
            target: null,
          },
          ...[
            getClockwiseFacing(move.facing),
            getCounterclockwiseFacing(move.facing),
          ].flatMap((sideFacing) => {
            const turnFacing = getOppositeFacing(sideFacing);
            const side = room.getTilePosInFront(move.x, move.y, sideFacing);
            const forwardEnd = room.getTilePosInFront(
              forward.x,
              forward.y,
              sideFacing,
            );
            const forkSwing = room.getTilePosInFront(
              fork.x,
              fork.y,
              sideFacing,
            );
            const backwardEnd = room.getTilePosInFront(
              backward.x,
              backward.y,
              sideFacing,
            );
            const backwardFork = room.getTilePosInFront(
              backward.x,
              backward.y,
              turnFacing,
            );
            const backwardForkSwing = room.getTilePosInFront(
              move.x,
              move.y,
              turnFacing,
            );
            return [
              {
                ...forwardEnd,
                facing: sideFacing,
                isBackingUp: false,
                corner: forward,
                clearance: [forward, side, forwardEnd, fork, forkSwing],
                cost: 1,
                target: null,
              },
              {
                ...backwardEnd,
                facing: turnFacing,
                isBackingUp: true,
                corner: backward,
                clearance: [
                  backward,
                  side,
                  backwardEnd,
                  backwardFork,
                  backwardForkSwing,
                ],
                cost: 4,
                target: null,
              },
            ];
          }),
        ];
        return nextMoves
          .filter(({ clearance }) =>
            clearance.every(
              (pos) =>
                room.getTileIndex(pos.x, pos.y) != null &&
                room.isWalkable(pos.x, pos.y),
            ),
          )
          .map(({ clearance, cost, ...nextMove }) => ({
            state: nextMove,
            cost: nextMove.isBackingUp === move.isBackingUp ? cost : cost + 2,
          }));
      },
      (move) => move.target != null,
      30,
    );
    if (!goal) return null;

    const moves = this.getPathTo(reached, goal);
    const path: {
      x: number;
      y: number;
      facing: Facing;
      isBackingUp: boolean;
    }[] = [];
    for (let i = 1; i < moves.length; i++) {
      const { x, y, facing, isBackingUp, corner } = moves[i];
      if (corner) {
        path.push({ ...corner, facing: moves[i - 1].facing, isBackingUp });
      }
      path.push({ x, y, facing, isBackingUp });
    }
    return {
      path,
      target: Preconditions.require(Preconditions.require(moves.at(-1)).target),
    };
  }

  private searchPaths<State>(
    start: State,
    getKey: (state: State) => string,
    getNextMoves: (state: State) => { state: State; cost: number }[],
    isGoal: (state: State) => boolean,
    maxCost: number,
    estimateCostToGoal: (state: State) => number = () => 0,
  ): { reached: Reached<State>; goal: ReachedEntry<State> | null } {
    const reached: Reached<State> = new Map();
    const open: ReachedEntry<State>[] = [
      { state: start, cost: 0, parentKey: null },
    ];
    while (open.length) {
      const entry = open.reduce((a, b) =>
        b.cost + estimateCostToGoal(b.state) <
        a.cost + estimateCostToGoal(a.state)
          ? b
          : a,
      );
      open.splice(open.indexOf(entry), 1);
      if (entry.cost > maxCost) continue;
      if (isGoal(entry.state)) return { reached, goal: entry };

      const key = getKey(entry.state);
      if (reached.has(key)) continue;
      reached.set(key, entry);

      for (const move of getNextMoves(entry.state)) {
        open.push({
          state: move.state,
          cost: entry.cost + move.cost,
          parentKey: key,
        });
      }
    }
    return { reached, goal: null };
  }

  private getPathTo<State>(
    reached: Reached<State>,
    entry: ReachedEntry<State>,
  ): State[] {
    const path = [entry.state];
    for (
      let parentKey = entry.parentKey;
      parentKey;
      parentKey = Preconditions.require(reached.get(parentKey)).parentKey
    ) {
      path.unshift(Preconditions.require(reached.get(parentKey)).state);
    }
    return path;
  }

  private smoothenPath(
    path: Tile[],
    getExtraCost: (tx: number, ty: number) => number,
  ): Tile[] {
    if (path.length < 3) return path;

    let startIndex = 0;
    const smoothPath = [path[0]];
    for (let i = 2; i < path.length; i++) {
      const pathExtraCost = path
        .slice(startIndex + 1, i + 1)
        .reduce((extraCost, { tx, ty }) => extraCost + getExtraCost(tx, ty), 0);
      if (
        this.getLineExtraCost(path[startIndex], path[i], getExtraCost) <=
        pathExtraCost
      )
        continue;
      startIndex = i - 1;
      smoothPath.push(path[startIndex]);
    }
    smoothPath.push(Preconditions.require(path.at(-1)));
    return smoothPath;
  }

  private getLineExtraCost(
    from: Tile,
    to: Tile,
    getExtraCost: (tx: number, ty: number) => number,
  ): number {
    let { tx, ty } = from;
    const { tx: toTx, ty: toTy } = to;
    const tileDx = Math.abs(toTx - tx);
    const tileDy = -Math.abs(toTy - ty);
    const stepX = Math.sign(toTx - tx);
    const stepY = Math.sign(toTy - ty);
    let error = tileDx + tileDy;
    let extraCost = 0;

    while (tx !== toTx || ty !== toTy) {
      const movesX = 2 * error >= tileDy;
      const movesY = 2 * error <= tileDx;
      if (
        movesX &&
        movesY &&
        (!this.isWalkableAt(tx + stepX, ty) ||
          !this.isWalkableAt(tx, ty + stepY))
      ) {
        return Infinity;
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
        !this.isWalkableAt(tx, ty) ||
        !this.isWalkableAt(tx + stepX, ty) ||
        !this.isWalkableAt(tx, ty + stepY)
      ) {
        return Infinity;
      }
      extraCost += getExtraCost(tx, ty);
    }
    return extraCost;
  }

  private getWalkableNeighborTiles(
    tx: number,
    ty: number,
    goal?: Tile,
  ): { tx: number; ty: number; tileDist: number }[] {
    return [
      { tx, ty: ty - 1, tileDist: 1 },
      { tx: tx + 1, ty, tileDist: 1 },
      { tx, ty: ty + 1, tileDist: 1 },
      { tx: tx - 1, ty, tileDist: 1 },
      { tx: tx - 1, ty: ty - 1, tileDist: Math.SQRT2 },
      { tx: tx + 1, ty: ty - 1, tileDist: Math.SQRT2 },
      { tx: tx + 1, ty: ty + 1, tileDist: Math.SQRT2 },
      { tx: tx - 1, ty: ty + 1, tileDist: Math.SQRT2 },
    ].filter((tile) => {
      const isGoal = goal && tile.tx === goal.tx && tile.ty === goal.ty;
      const isCornerWalkable =
        tile.tx === tx ||
        tile.ty === ty ||
        (this.isWalkableAt(tile.tx, ty) && this.isWalkableAt(tx, tile.ty));
      return (
        (isGoal || this.isWalkableAt(tile.tx, tile.ty)) && isCornerWalkable
      );
    });
  }

  private isWalkableAt(tx: number, ty: number): boolean {
    const tilePos = this.room.getPosByTile(tx, ty);
    return (
      this.room.getTileIndex(tilePos.x, tilePos.y) != null &&
      this.room.isWalkable(tilePos.x, tilePos.y)
    );
  }

  private getTileKey({ tx, ty }: Tile): string {
    return `${tx},${ty}`;
  }
}
