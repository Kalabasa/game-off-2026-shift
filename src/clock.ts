class Clock {
  private delayedCalls: { frames: number; fn: () => void }[] = [];

  runDelayed(frames: number, fn: () => void) {
    this.delayedCalls.push({ frames, fn });
  }

  update() {
    for (const call of this.delayedCalls) call.frames--;

    const dueCalls = this.delayedCalls.filter((call) => call.frames <= 0);
    this.delayedCalls = this.delayedCalls.filter((call) => call.frames > 0);
    for (const call of dueCalls) call.fn();
  }
}

const gameClock = new Clock();
const realClock = new Clock();

export function runDelayed(frames: number, fn: () => void) {
  gameClock.runDelayed(frames, fn);
}

export function runDelayedReal(frames: number, fn: () => void) {
  realClock.runDelayed(frames, fn);
}

export function updateGameClock() {
  gameClock.update();
}

export function updateRealClock() {
  realClock.update();
}
