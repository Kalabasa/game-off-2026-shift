import { filters, type PlayOptions, type Sound, webaudio } from "@pixi/sound";
import { AlertState } from "./guard";
import {
  GUARD_VOX_ALERT_SOUND,
  GUARD_VOX_ANGRY_SOUND,
  GUARD_VOX_CALMING_SOUND,
  GUARD_VOX_SIGH_SOUND,
  GUARD_VOX_SUS0_SOUND,
  GUARD_VOX_SUS1_SOUND,
  createSweepFilter,
  playSound,
} from "./sound";

const playingVoices = new Set<GuardVoice>();

export class GuardVoice {
  private sound: ReturnType<typeof playSound>;

  bark(lastAlertState: AlertState, alertState: AlertState) {
    if (this.sound) {
      Promise.resolve(this.sound).then((instance) => instance.stop());
      playingVoices.delete(this);
    }

    const barkSounds = this.getBarkSounds(lastAlertState, alertState);
    this.sound = playGuardVoice(
      barkSounds[Math.floor(Math.random() * barkSounds.length)],
      {
        volume: 0.3 ** playingVoices.size,
        complete: () => {
          playingVoices.delete(this);
          this.sound = undefined;
        },
      },
    );
    if (this.sound) playingVoices.add(this);
  }

  private getBarkSounds(
    lastAlertState: AlertState,
    alertState: AlertState,
  ): Sound[] {
    switch (alertState) {
      case AlertState.Alert:
        return lastAlertState === AlertState.Alert
          ? [GUARD_VOX_ALERT_SOUND, GUARD_VOX_ANGRY_SOUND]
          : [GUARD_VOX_ALERT_SOUND];
      case AlertState.Sus:
        return lastAlertState === AlertState.Alert
          ? [GUARD_VOX_CALMING_SOUND, GUARD_VOX_ANGRY_SOUND]
          : [GUARD_VOX_SUS0_SOUND, GUARD_VOX_SUS1_SOUND];
      case AlertState.Idle:
        return [GUARD_VOX_CALMING_SOUND, GUARD_VOX_SIGH_SOUND];
    }
  }
}

export function playGuardVoice(sound: Sound, options?: PlayOptions) {
  const { audioContext } = (sound.media as webaudio.WebAudioMedia).context;
  const sweepFilter = createSweepFilter(
    audioContext,
    audioContext.currentTime,
    sound.duration,
  );
  return playSound(sound, {
    ...options,
    filters: [new filters.Filter(sweepFilter)],
  });
}
