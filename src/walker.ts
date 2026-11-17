import type { Room } from "./room";

export abstract class Walker {
  protected abstract readonly dampenFactor: number;
  protected abstract readonly moveFactor: number;
  private velocity = { x: 0, y: 0 };

  constructor(
    public x: number,
    public y: number,
    readonly width: number,
    readonly height: number,
  ) {}

  update(room: Room) {
    this.x += this.velocity.x;
    this.y += this.velocity.y;
    this.resolveWallCollisions(room);

    this.velocity.x *= this.dampenFactor;
    this.velocity.y *= this.dampenFactor;
  }

  move(dx: number, dy: number) {
    const convergenceRatio =
      (1 - this.dampenFactor + this.dampenFactor * this.moveFactor) /
      this.moveFactor;
    this.velocity.x +=
      (dx * convergenceRatio - this.velocity.x) * this.moveFactor;
    this.velocity.y +=
      (dy * convergenceRatio - this.velocity.y) * this.moveFactor;
  }

  protected canWalk(room: Room, x: number, y: number): boolean {
    return room.isWalkable(x, y);
  }

  private resolveWallCollisions(room: Room) {
    const s = room.tileSize;
    const radius = Math.min(this.width, this.height) / 2;
    const tileCenters = room.getTileCentersInRect(
      this.x - radius,
      this.y - radius,
      radius * 2,
      radius * 2,
    );

    let deepest: { normalX: number; normalY: number; overlap: number } | null =
      null;
    for (const tileCenter of tileCenters) {
      if (this.canWalk(room, tileCenter.x, tileCenter.y)) continue;

      const awayX = this.x - tileCenter.x;
      const awayY = this.y - tileCenter.y;
      const overlaps = [
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: Math.SQRT1_2, y: Math.SQRT1_2 },
        { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
      ].map((axis) => {
        const dist = awayX * axis.x + awayY * axis.y;
        const tileExtent = (s / 2) * (Math.abs(axis.x) + Math.abs(axis.y));
        const diamondExtent =
          radius * Math.max(Math.abs(axis.x), Math.abs(axis.y));
        return {
          normalX: axis.x * Math.sign(dist),
          normalY: axis.y * Math.sign(dist),
          overlap: tileExtent + diamondExtent - Math.abs(dist),
        };
      });
      if (overlaps.some(({ overlap }) => overlap <= 0)) continue;

      const penetration = overlaps.reduce((a, b) =>
        b.overlap < a.overlap ? b : a,
      );
      if (!deepest || penetration.overlap > deepest.overlap) {
        deepest = penetration;
      }
    }
    if (!deepest) return;

    const { normalX, normalY, overlap } = deepest;
    this.x += normalX * overlap;
    this.y += normalY * overlap;

    const intoWall = this.velocity.x * normalX + this.velocity.y * normalY;
    if (intoWall < 0) {
      const speed = Math.hypot(this.velocity.x, this.velocity.y);
      this.velocity.x -= normalX * intoWall;
      this.velocity.y -= normalY * intoWall;

      const wallSpeed = Math.hypot(this.velocity.x, this.velocity.y);
      if (wallSpeed) {
        this.velocity.x *= speed / wallSpeed;
        this.velocity.y *= speed / wallSpeed;
      }
    }
  }
}
