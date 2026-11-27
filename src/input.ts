import { Facing } from "./constants";

const KEYS = {
  left: ["ArrowLeft", "KeyA"],
  right: ["ArrowRight", "KeyD"],
  up: ["ArrowUp", "KeyW"],
  down: ["ArrowDown", "KeyS"],
  eat: ["KeyE"],
  decoy: ["KeyX"],
  action: ["Enter", "Space"],
  back: ["Escape", "KeyM", "Backspace", "Tab"],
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
  Eat: new Command(KEYS.eat),
  Decoy: new Command(KEYS.decoy),
  Action: new Command(KEYS.action),
  Back: new Command(KEYS.back),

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

  getFacingJustPressed(): Facing | undefined {
    if (Input.Down.isJustPressed) return Facing.South;
    if (Input.Up.isJustPressed) return Facing.North;
    if (Input.Right.isJustPressed) return Facing.East;
    if (Input.Left.isJustPressed) return Facing.West;
    return undefined;
  },
};
