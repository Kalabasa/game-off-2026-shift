import { Graphics } from "pixi.js";
import { FURNITURE, FURNITURE_DARK, PLAYER, RED, WHITE } from "./colors";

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
    const maxSpacing = 4;

    const dx = toX - fromX;
    const dy = toY - fromY;
    const dist = Math.hypot(dx, dy);
    const dirX = dx / dist;
    const dirY = dy / dist;

    for (
      let d = Math.random() * maxSpacing;
      d < dist;
      d += 1 + Math.random() * (maxSpacing - 1)
    ) {
      const trailSpeed = Math.random() * 0.6;
      const accel =
        (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random()) * 0.004;
      this.particles.push({
        x: fromX + dirX * d,
        y: fromY + dirY * d,
        vx: dirX * trailSpeed,
        vy: dirY * trailSpeed,
        ax: (-dirX - dirY) * accel,
        ay: (-dirY + dirX) * accel,
        dampenFactor: 0.95,
        life: 10 + Math.random() * 30,
        color: WHITE,
      });
    }
  }

  addShotSparks(x: number, y: number) {
    const maxSpeed = 2.5;

    for (let i = 0; i < 15; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() * 2 - 1) * maxSpeed,
        vy: (Math.random() * 2 - 1) * maxSpeed,
        ax: 0,
        ay: 0,
        dampenFactor: 0.8,
        life: 10 + Math.random() * 10,
        color: WHITE,
      });
    }
  }

  addTripwireParticles(x: number, y: number, vx: number, vy: number) {
    this.particles.push({
      x,
      y,
      vx,
      vy,
      ax: -vx / 30,
      ay: -vy / 30,
      dampenFactor: 0.9,
      life: 15 + Math.random() * 15,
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
    const spread = 1;

    for (let i = 0; i < 40; i++) {
      const speed = Math.random() * 1.5;
      this.particles.push({
        x: x + (Math.random() - 0.5) * size,
        y: y + (Math.random() - 0.5) * size,
        vx: dirX * speed + (Math.random() * 2 - 1) * spread,
        vy: dirY * speed + (Math.random() * 2 - 1) * spread,
        ax: 0,
        ay: 0.15,
        dampenFactor: 0.85,
        life: 6,
        color: WHITE,
      });
    }
  }

  addEggSplat(x: number, y: number, dirX: number, dirY: number) {
    const spread = 0.6;

    for (let i = 0; i < 12; i++) {
      const speed = 0.25 + Math.random() * 0.5;
      this.particles.push({
        x,
        y,
        vx: dirX * speed + (Math.random() * 2 - 1) * spread,
        vy: dirY * speed + (Math.random() * 2 - 1) * spread,
        ax: 0,
        ay: 0.12,
        dampenFactor: 0.9,
        life: 6 + Math.random() * 6,
        color: PLAYER,
      });
    }
  }

  addEatParticles(x: number, y: number, dirX: number, dirY: number) {
    const spread = 0.9;

    for (let i = 0; i < 20; i++) {
      const speed = 0.5 + Math.random();
      this.particles.push({
        x: x + dirY * (Math.random() * 2 - 1) * 3,
        y: y + dirX * (Math.random() * 2 - 1) * 3,
        vx: dirX * speed + (Math.random() * 2 - 1) * spread,
        vy: -1 + dirY * speed + (Math.random() * 2 - 1) * spread,
        ax: 0,
        ay: 0.2,
        dampenFactor: 0.8,
        life: 6 + 8 * Math.random() ** 2,
        color: Math.random() < 0.5 ? FURNITURE : FURNITURE_DARK,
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
