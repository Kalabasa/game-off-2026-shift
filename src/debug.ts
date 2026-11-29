import { Container, Graphics, Text } from "pixi.js";
import { DEBUG } from "./colors";

class DebugOverlay {
  readonly view = new Container();
  private readonly graphics = new Graphics();
  private readonly labels = new Container();

  constructor() {
    this.view.addChild(this.graphics, this.labels);
  }

  line(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    { label, color = DEBUG }: { label?: string; color?: string } = {},
  ) {
    this.graphics.moveTo(x1, y1).lineTo(x2, y2).stroke({ color, width: 1 });
    if (label) {
      this.drawLabel(
        (x1 + x2) / 2,
        (y1 + y2) / 2,
        Math.atan2(y2 - y1, x2 - x1),
        label,
        color,
      );
    }
  }

  point(
    x: number,
    y: number,
    { label, color = DEBUG }: { label?: string; color?: string } = {},
  ) {
    this.graphics.circle(x, y, 1.5).fill(color);
    if (label) this.drawLabel(x, y, 0, label, color);
  }

  circle(
    x: number,
    y: number,
    radius: number,
    { label, color = DEBUG }: { label?: string; color?: string } = {},
  ) {
    this.graphics.circle(x, y, radius).stroke({ color, width: 1 });
    if (label) this.drawLabel(x, y - radius, 0, label, color);
  }

  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    { color = DEBUG }: { color?: string } = {},
  ) {
    this.graphics
      .moveTo(x + Math.cos(startAngle) * radius, y + Math.sin(startAngle) * radius)
      .arc(x, y, radius, startAngle, endAngle)
      .stroke({ color, width: 1 });
  }

  poly(
    points: { x: number; y: number }[],
    { color = DEBUG }: { color?: string } = {},
  ) {
    this.graphics.poly(points).stroke({ color, width: 1 });
  }

  text(
    x: number,
    y: number,
    text: string,
    { color = DEBUG }: { color?: string } = {},
  ) {
    this.drawLabel(x, y, 0, text, color);
  }

  clear() {
    this.graphics.clear();
    for (const child of this.labels.removeChildren()) child.destroy();
  }

  private drawLabel(
    x: number,
    y: number,
    rotation: number,
    text: string,
    color: string,
  ) {
    const label = new Text({
      text,
      style: { fill: color, fontSize: 8 },
      resolution: this.labels.getGlobalTransform().a,
    });
    label.anchor.set(0.5, 1);
    label.position.set(x, y);
    label.rotation = rotation;
    this.labels.addChild(label);
  }
}

export const debugOverlay = new DebugOverlay();

let isDebugModeEnabled = false;

addEventListener("keydown", (e) => {
  if (!import.meta.env.DEV || e.code !== "F4" || e.repeat) return;
  e.preventDefault();
  isDebugModeEnabled = !isDebugModeEnabled;
});

export function isDebugMode() {
  return isDebugModeEnabled;
}
