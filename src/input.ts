const KEYS = {
  left: ["ArrowLeft", "KeyA"],
  right: ["ArrowRight", "KeyD"],
  up: ["ArrowUp", "KeyW"],
  down: ["ArrowDown", "KeyS"],
  mimic: ["Space"],
  eat: ["KeyE"],
};

type Action = keyof typeof KEYS;

const down = new Set<string>();
const pressed = new Set<string>();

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

export const isHeld = (action: Action) => KEYS[action].some((c) => down.has(c));

export function getDirection() {
  let x = (isHeld("right") ? 1 : 0) - (isHeld("left") ? 1 : 0);
  let y = (isHeld("down") ? 1 : 0) - (isHeld("up") ? 1 : 0);
  if (x && y) {
    x *= Math.SQRT1_2;
    y *= Math.SQRT1_2;
  }
  return { x, y };
}

export function consumePress(action: Action): boolean {
  return KEYS[action].filter((c) => pressed.delete(c)).length > 0;
}

export type Direction = "left" | "right" | "up" | "down";

export function consumeDirectionPress(): Direction | undefined {
  return (["left", "right", "up", "down"] as const).filter((a) => consumePress(a)).at(-1);
}
