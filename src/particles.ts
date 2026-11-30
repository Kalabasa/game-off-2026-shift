import { Graphics } from "pixi.js";
import { PLAYER, RED, WHITE } from "./colors";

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

  addShotTrail(fromX: number, fromY: number, toX: number, toY: number) {
    const minSpacing = 1;
    const maxSpacing = 4;
    const maxSpeed = 0.6;
    const baseAccel = 0.004;
    const dampenFactor = 0.95;
    const minLife = 10;
    const maxLife = 40;

    const dx = toX - fromX;
    const dy = toY - fromY;
    const dist = Math.hypot(dx, dy);
    const dirX = dx / dist;
    const dirY = dy / dist;

    for (
      let d = randomBetween(0, maxSpacing);
      d < dist;
      d += randomBetween(minSpacing, maxSpacing)
    ) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const trailSpeed = Math.random() * maxSpeed;
      const accel = side * (0.5 + Math.random()) * baseAccel;
      this.particles.push({
        x: fromX + dirX * d,
        y: fromY + dirY * d,
        vx: dirX * trailSpeed,
        vy: dirY * trailSpeed,
        ax: (-dirX - dirY) * accel,
        ay: (-dirY + dirX) * accel,
        dampenFactor,
        life: randomBetween(minLife, maxLife),
        color: WHITE,
      });
    }
  }

  addShotSparks(x: number, y: number) {
    const count = 15;
    const maxSpeed = 2.5;
    const dampenFactor = 0.8;
    const minLife = 10;
    const maxLife = 20;

    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() * 2 - 1) * maxSpeed,
        vy: (Math.random() * 2 - 1) * maxSpeed,
        ax: 0,
        ay: 0,
        dampenFactor,
        life: randomBetween(minLife, maxLife),
        color: WHITE,
      });
    }
  }

  addTripwireParticles(x: number, y: number, vx: number, vy: number) {
    const dampenFactor = 0.9;
    const minLife = 15;
    const maxLife = 30;

    this.particles.push({
      x,
      y,
      vx,
      vy,
      ax: -vx / 30,
      ay: -vy / 30,
      dampenFactor,
      life: randomBetween(minLife, maxLife),
      color: RED,
    });
  }

  addGlassShatter(
    x: number,
    y: number,
    size: number,
    dirX: number,
    dirY: number,
  ) {
    const count = 40;
    const maxSpeed = 1.5;
    const spread = 1;
    const gravity = 0.15;
    const dampenFactor = 0.85;
    const life = 6;

    for (let i = 0; i < count; i++) {
      const speed = Math.random() * maxSpeed;
      this.particles.push({
        x: x + (Math.random() - 0.5) * size,
        y: y + (Math.random() - 0.5) * size,
        vx: dirX * speed + (Math.random() * 2 - 1) * spread,
        vy: dirY * speed + (Math.random() * 2 - 1) * spread,
        ax: 0,
        ay: gravity,
        dampenFactor,
        life,
        color: WHITE,
      });
    }
  }

  addEggSplat(x: number, y: number, dirX: number, dirY: number) {
    const count = 12;
    const minSpeed = 0.25;
    const maxSpeed = 0.75;
    const spread = 0.6;
    const gravity = 0.12;
    const dampenFactor = 0.9;
    const minLife = 6;
    const maxLife = 12;

    for (let i = 0; i < count; i++) {
      const speed = randomBetween(minSpeed, maxSpeed);
      this.particles.push({
        x,
        y,
        vx: dirX * speed + (Math.random() * 2 - 1) * spread,
        vy: dirY * speed + (Math.random() * 2 - 1) * spread,
        ax: 0,
        ay: gravity,
        dampenFactor,
        life: randomBetween(minLife, maxLife),
        color: PLAYER,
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
