import { type PlayOptions, Sound } from "@pixi/sound";
import dialogOpenUrl from "../assets/sfx/dialog_open.wav?url";
import mimicMenuUrl from "../assets/sfx/mimic_menu.wav?url";
import menuSelectUrl from "../assets/sfx/menu_select.wav?url";
import menuConfirmUrl from "../assets/sfx/menu_confirm.wav?url";
import errorUrl from "../assets/sfx/error.wav?url";
import breakIndicatorUrl from "../assets/sfx/break_indicator.wav?url";
import t2IndicatorUrl from "../assets/sfx/t2_indicator.wav?url";
import t3IndicatorUrl from "../assets/sfx/t3_indicator.wav?url";
import t4IndicatorUrl from "../assets/sfx/t4_indicator.wav?url";
import eatUrl from "../assets/sfx/eat.wav?url";
import swallowUrl from "../assets/sfx/swallow.wav?url";
import morphUrl from "../assets/sfx/morph.wav?url";
import reverseMorphUrl from "../assets/sfx/reverse_morph.wav?url";
import eatPromptUrl from "../assets/sfx/eat_prompt.wav?url";
import playerFootstep1Url from "../assets/sfx/player_footstep_1.wav?url";
import playerFootstep2Url from "../assets/sfx/player_footstep_2.wav?url";
import playerFootstep3Url from "../assets/sfx/player_footstep_3.wav?url";
import playerFootstep4Url from "../assets/sfx/player_footstep_4.wav?url";
import gunshotUrl from "../assets/sfx/gunshot.wav?url";
import clickUrl from "../assets/sfx/click.wav?url";
import clatterUrl from "../assets/sfx/clatter.wav?url";
import hitUrl from "../assets/sfx/hit.wav?url";
import beepUrl from "../assets/sfx/beep.wav?url";
import guardVoxSus0Url from "../assets/sfx/voice/guard_vox_sus0.wav?url";
import guardVoxSus1Url from "../assets/sfx/voice/guard_vox_sus1.wav?url";
import guardVoxAlertUrl from "../assets/sfx/voice/guard_vox_alert.wav?url";
import guardVoxCalmingUrl from "../assets/sfx/voice/guard_vox_calming.wav?url";
import guardVoxAngryUrl from "../assets/sfx/voice/guard_vox_angry.wav?url";
import guardVoxSighUrl from "../assets/sfx/voice/guard_vox_sigh.wav?url";
import guardFootstep1Url from "../assets/sfx/guard_footstep_1.wav?url";
import guardFootstep2Url from "../assets/sfx/guard_footstep_2.wav?url";
import guardFootstep3Url from "../assets/sfx/guard_footstep_3.wav?url";
import guardFootstep4Url from "../assets/sfx/guard_footstep_4.wav?url";
import crateLiftUrl from "../assets/sfx/crate_lift.wav?url";
import crateDropUrl from "../assets/sfx/crate_drop.wav?url";
import forkliftUrl from "../assets/sfx/forklift.wav?url";
import launcherUrl from "../assets/sfx/launcher.wav?url";
import spewUrl from "../assets/sfx/spew.wav?url";
import ballBounceUrl from "../assets/sfx/ball_bounce.wav?url";
import eggSplatUrl from "../assets/sfx/egg_splat.wav?url";
import tripwireUrl from "../assets/sfx/tripwire.wav?url";
import tripwireOnUrl from "../assets/sfx/tripwire_on.wav?url";
import tripwireOffUrl from "../assets/sfx/tripwire_off.wav?url";
import glassBreakUrl from "../assets/sfx/glass_break.wav?url";
import stairsStepsUrl from "../assets/sfx/stairs_steps.wav?url";
import landingUrl from "../assets/sfx/landing.wav?url";
import getUrl from "../assets/sfx/get.wav?url";
import doorUrl from "../assets/sfx/door.wav?url";
import fupUrl from "../assets/sfx/fup.wav?url";

const SOUNDS_VOLUME = 0.42;

export const DIALOG_OPEN_SOUND = Sound.from({
  url: dialogOpenUrl,
  preload: true,
});
export const MIMIC_MENU_SOUND = Sound.from({
  url: mimicMenuUrl,
  preload: true,
});
export const MENU_SELECT_SOUND = Sound.from({
  url: menuSelectUrl,
  preload: true,
  volume: 0.1,
});
export const MENU_CONFIRM_SOUND = Sound.from({
  url: menuConfirmUrl,
  preload: true,
  volume: 0.5,
});
export const ERROR_SOUND = Sound.from({
  url: errorUrl,
  preload: true,
  volume: 0.03,
});
export const BREAK_INDICATOR_SOUND = Sound.from({
  url: breakIndicatorUrl,
  preload: true,
  volume: 0.5,
});
export const T2_INDICATOR_SOUND = Sound.from({
  url: t2IndicatorUrl,
  preload: true,
  volume: 0.7,
});
export const T3_INDICATOR_SOUND = Sound.from({
  url: t3IndicatorUrl,
  preload: true,
  volume: 0.9,
});
export const T4_INDICATOR_SOUND = Sound.from({
  url: t4IndicatorUrl,
  preload: true,
  volume: 0.6,
});

export const EAT_SOUND = Sound.from({ url: eatUrl, preload: true });
export const SWALLOW_SOUND = Sound.from({
  url: swallowUrl,
  preload: true,
  volume: 0.3,
});
export const MORPH_SOUND = Sound.from({ url: morphUrl, preload: true });
export const REVERSE_MORPH_SOUND = Sound.from({
  url: reverseMorphUrl,
  preload: true,
});
export const EAT_PROMPT_SOUND = Sound.from({
  url: eatPromptUrl,
  preload: true,
  volume: 0.35,
});
export const PLAYER_FOOTSTEP_SOUNDS = [
  playerFootstep1Url,
  playerFootstep2Url,
  playerFootstep3Url,
  playerFootstep4Url,
].map((url) => Sound.from({ url, preload: true, volume: 0.04 }));

export const GUNSHOT_SOUND = Sound.from({ url: gunshotUrl, preload: true });
export const CLICK_SOUND = Sound.from({
  url: clickUrl,
  preload: true,
  volume: 2,
});
export const CLATTER_SOUND = Sound.from({ url: clatterUrl, preload: true });
export const HIT_SOUND = Sound.from({ url: hitUrl, preload: true });
export const BEEP_SOUND = Sound.from({
  url: beepUrl,
  preload: true,
  volume: 0.08,
});
export const GUARD_VOX_SUS0_SOUND = Sound.from({
  url: guardVoxSus0Url,
  preload: true,
});
export const GUARD_VOX_SUS1_SOUND = Sound.from({
  url: guardVoxSus1Url,
  preload: true,
});
export const GUARD_VOX_ALERT_SOUND = Sound.from({
  url: guardVoxAlertUrl,
  preload: true,
});
export const GUARD_VOX_CALMING_SOUND = Sound.from({
  url: guardVoxCalmingUrl,
  preload: true,
});
export const GUARD_VOX_ANGRY_SOUND = Sound.from({
  url: guardVoxAngryUrl,
  preload: true,
});
export const GUARD_VOX_SIGH_SOUND = Sound.from({
  url: guardVoxSighUrl,
  preload: true,
});
export const FOOTSTEP_SOUNDS = [
  guardFootstep1Url,
  guardFootstep2Url,
  guardFootstep3Url,
  guardFootstep4Url,
].map((url) => Sound.from({ url, preload: true, volume: 0.3 }));

export const CRATE_LIFT_SOUND = Sound.from({
  url: crateLiftUrl,
  preload: true,
  volume: 0.02,
});
export const CRATE_DROP_SOUND = Sound.from({
  url: crateDropUrl,
  preload: true,
  volume: 0.03,
});
export const FORKLIFT_ENGINE_SOUND = Sound.from({
  url: forkliftUrl,
  preload: true,
  loop: true,
  volume: 0.1,
});
export const LAUNCHER_SOUND = Sound.from({
  url: launcherUrl,
  preload: true,
  volume: 0.4,
});
export const SPEW_SOUND = Sound.from({
  url: spewUrl,
  preload: true,
});
export const BALL_BOUNCE_SOUND = Sound.from({
  url: ballBounceUrl,
  preload: true,
});
export const EGG_SPLAT_SOUND = Sound.from({ url: eggSplatUrl, preload: true });
export const TRIPWIRE_SOUND = Sound.from({
  url: tripwireUrl,
  preload: true,
  volume: 0.4,
});
export const TRIPWIRE_ON_SOUND = Sound.from({
  url: tripwireOnUrl,
  preload: true,
});
export const TRIPWIRE_OFF_SOUND = Sound.from({
  url: tripwireOffUrl,
  preload: true,
});
export const GLASS_BREAK_SOUND = Sound.from({
  url: glassBreakUrl,
  preload: true,
});

export const STAIRS_STEPS_SOUND = Sound.from({
  url: stairsStepsUrl,
  preload: true,
});
export const LANDING_SOUND = Sound.from({ url: landingUrl, preload: true });
export const GET_SOUND = Sound.from({ url: getUrl, preload: true });
export const DOOR_SOUND = Sound.from({
  url: doorUrl,
  preload: true,
  volume: 0.8,
});
export const FUP_SOUND = Sound.from({
  url: fupUrl,
  preload: true,
  volume: 0.1,
});

let soundsEnabled = true;
let soundsVolume = 6;

export function playSound(sound: Sound, options?: PlayOptions) {
  if (!areSoundsOn()) return;

  return sound.play({
    ...options,
    volume: (options?.volume ?? 1) * SOUNDS_VOLUME * soundsVolume,
  });
}

export function createSweepFilter(
  audioContext: BaseAudioContext,
  time: number,
  duration: number,
) {
  const sweepFilter = audioContext.createBiquadFilter();
  sweepFilter.type = "bandpass";
  sweepFilter.Q.value = 1;
  sweepFilter.frequency.setValueAtTime(300 * 10 ** Math.random(), time);
  sweepFilter.frequency.exponentialRampToValueAtTime(
    300 * 10 ** Math.random(),
    time + duration,
  );
  return sweepFilter;
}

export function areSoundsOn() {
  return soundsEnabled && soundsVolume > 0;
}

export function toggleSounds() {
  soundsEnabled = !soundsEnabled;
}

export function getSoundsVolume() {
  return soundsVolume;
}

export function setSoundsVolume(volume: number) {
  soundsVolume = volume;
}
