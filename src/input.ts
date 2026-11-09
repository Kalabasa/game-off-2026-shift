const down = new Set<string>();

addEventListener("keydown", (e) => {
  if (e.code.startsWith("Arrow")) e.preventDefault();
  down.add(e.code);
});
addEventListener("keyup", (e) => down.delete(e.code));
addEventListener("blur", () => down.clear());

const isHeld = (...codes: string[]) => codes.some((c) => down.has(c));

export function getDirection() {
  let x = (isHeld("ArrowRight", "KeyD") ? 1 : 0) - (isHeld("ArrowLeft", "KeyA") ? 1 : 0);
  let y = (isHeld("ArrowDown", "KeyS") ? 1 : 0) - (isHeld("ArrowUp", "KeyW") ? 1 : 0);
  if (x && y) {
    x *= Math.SQRT1_2;
    y *= Math.SQRT1_2;
  }
  return { x, y };
}
