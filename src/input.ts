const KEYS = {
  left: ["ArrowLeft", "KeyA"],
  right: ["ArrowRight", "KeyD"],
  up: ["ArrowUp", "KeyW"],
  down: ["ArrowDown", "KeyS"],
  mimic: ["Space"],
  eat: ["KeyE"],
};

const down = new Set<string>();
const pressed = new Set<string>();
const justPressed = new Set<string>();

addEventListener("keydown", (e) => {
  if (Object.values(KEYS).some((codes) => codes.includes(e.code))) e.preventDefault();
  down.add(e.code);
  if (!e.repeat) pressed.add(e.code);
});
addEventListener("keyup", (e) => down.delete(e.code));
addEventListener("blur", () => {
  down.clear();
  pressed.clear();
});

class Command {
  constructor(private readonly codes: string[]) {}

  get isPressed() {
    return this.codes.some((c) => down.has(c));
  }

  get isJustPressed() {
    return this.codes.some((c) => justPressed.has(c));
  }
}

export const Input = {
  Left: new Command(KEYS.left),
  Right: new Command(KEYS.right),
  Up: new Command(KEYS.up),
  Down: new Command(KEYS.down),
  Mimic: new Command(KEYS.mimic),
  Eat: new Command(KEYS.eat),

  update() {
    justPressed.clear();
    pressed.forEach((c) => justPressed.add(c));
    pressed.clear();
  },

  getDirection() {
    let x = (Input.Right.isPressed ? 1 : 0) - (Input.Left.isPressed ? 1 : 0);
    let y = (Input.Down.isPressed ? 1 : 0) - (Input.Up.isPressed ? 1 : 0);
    if (x && y) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    return { x, y };
  },
};

export type Direction = "left" | "right" | "up" | "down";
