import { Graphics } from "pixi.js";
import { WHITE } from "./colors";

const TRAIL_MIN_SPACING = 2;
const TRAIL_MAX_SPACING = 7;
const TRAIL_SPEED = 0.6;
const TRAIL_ACCEL = 0.004;
const TRAIL_DAMPEN_FACTOR = 0.95;
const TRAIL_MIN_LIFE = 10;
const TRAIL_MAX_LIFE = 40;

const SPARK_COUNT = 15;
const SPARK_SPEED = 2.5;
const SPARK_DAMPEN_FACTOR = 0.8;
const SPARK_MIN_LIFE = 10;
const SPARK_MAX_LIFE = 20;

const SHATTER_COUNT = 40;
const SHATTER_SPEED = 1.5;
const SHATTER_SPREAD = 1;
const SHATTER_GRAVITY = 0.15;
const SHATTER_DAMPEN_FACTOR = 0.85;
const SHATTER_LIFE = 6;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ax: number;
  ay: number;
  dampenFactor: number;
  life: number;
  color: string;
}

export class Particles {
  readonly view = new Graphics();
  private readonly particles: Particle[] = [];

  addTrail(fromX: number, fromY: number, toX: number, toY: number) {
    const dx = toX - fromX;
    const dy = toY - fromY;
    const dist = Math.hypot(dx, dy);
    const dirX = dx / dist;
    const dirY = dy / dist;

    for (
      let d = randomBetween(0, TRAIL_MAX_SPACING);
      d < dist;
      d += randomBetween(TRAIL_MIN_SPACING, TRAIL_MAX_SPACING)
    ) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const trailSpeed = Math.random() * TRAIL_SPEED;
      const accel = side * (0.5 + Math.random()) * TRAIL_ACCEL;
      this.particles.push({
        x: fromX + dirX * d,
        y: fromY + dirY * d,
        vx: dirX * trailSpeed,
        vy: dirY * trailSpeed,
        ax: (-dirX - dirY) * accel,
        ay: (-dirY + dirX) * accel,
        dampenFactor: TRAIL_DAMPEN_FACTOR,
        life: randomBetween(TRAIL_MIN_LIFE, TRAIL_MAX_LIFE),
        color: WHITE,
      });
    }
  }

  addSparks(x: number, y: number) {
    for (let i = 0; i < SPARK_COUNT; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() * 2 - 1) * SPARK_SPEED,
        vy: (Math.random() * 2 - 1) * SPARK_SPEED,
        ax: 0,
        ay: 0,
        dampenFactor: SPARK_DAMPEN_FACTOR,
        life: randomBetween(SPARK_MIN_LIFE, SPARK_MAX_LIFE),
        color: WHITE,
      });
    }
  }

  addShatter(x: number, y: number, size: number, dirX: number, dirY: number) {
    for (let i = 0; i < SHATTER_COUNT; i++) {
      const speed = Math.random() * SHATTER_SPEED;
      this.particles.push({
        x: x + (Math.random() - 0.5) * size,
        y: y + (Math.random() - 0.5) * size,
        vx: dirX * speed + (Math.random() * 2 - 1) * SHATTER_SPREAD,
        vy: dirY * speed + (Math.random() * 2 - 1) * SHATTER_SPREAD,
        ax: 0,
        ay: SHATTER_GRAVITY,
        dampenFactor: SHATTER_DAMPEN_FACTOR,
        life: SHATTER_LIFE,
        color: WHITE,
      });
    }
  }

  update() {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const particle = this.particles[i];
      particle.x += particle.vx;
      particle.y += particle.vy;
      particle.vx = (particle.vx + particle.ax) * particle.dampenFactor;
      particle.vy = (particle.vy + particle.ay) * particle.dampenFactor;

      particle.life--;
      if (particle.life <= 0) this.particles.splice(i, 1);
    }
  }

  render() {
    this.view.clear();
    for (const { x, y, color } of this.particles) {
      this.view.rect(Math.round(x), Math.round(y), 1, 1).fill(color);
    }
  }
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}
