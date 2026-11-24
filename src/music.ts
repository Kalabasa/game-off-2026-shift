import { Sound, webaudio } from "@pixi/sound";
import beatBaseUrl from "../assets/music/beat-base.wav?url";
import beatAltUrl from "../assets/music/beat-alt.wav?url";
import beatTensionUrl from "../assets/music/beat-tension.wav?url";
import ambienceShortUrl from "../assets/music/ambience-short.wav?url";
import ambienceLongUrl from "../assets/music/ambience-long.wav?url";
import lit0Url from "../assets/music/lit0.wav?url";
import { AlertState } from "./guard";
import type { Room } from "./room";

const MUSIC_VOLUME = 2;

const BEAT_BASE_SOUND = Sound.from({ url: beatBaseUrl, preload: true });
const BEAT_ALT_SOUND = Sound.from({ url: beatAltUrl, preload: true });
const BEAT_TENSION_SOUND = Sound.from({ url: beatTensionUrl, preload: true });
const AMBIENCE_SOUNDS = [ambienceShortUrl, ambienceLongUrl].map((url) =>
  Sound.from({ url, preload: true }),
);
const LIT_0_SOUND = Sound.from({ url: lit0Url, preload: true });

type Section = 0 | 1;
type Beat = 0 | 1 | 2 | 3;

type MusicContext = {
  room: Room | undefined;
  maxAlertState: AlertState;
  isTension: boolean;
  hasTensionChanged: boolean;
  hasRoomChanged: boolean;
  playerLastInVisionTime: number;
  hasPlayerEnteredVision: boolean;
};

type Track = {
  sounds: Sound[];
  evaluate: (
    section: Section,
    beat: Beat,
    context: MusicContext,
  ) => { play: Sound; playBeforeBeat?: Sound } | null;
};

const TRACKS: Track[] = [
  {
    sounds: [BEAT_BASE_SOUND, BEAT_ALT_SOUND, BEAT_TENSION_SOUND],
    evaluate: (section, beat, context) => {
      if (beat !== 0) return null;
      if (context.isTension) return { play: BEAT_TENSION_SOUND };
      return { play: section === 0 ? BEAT_BASE_SOUND : BEAT_ALT_SOUND };
    },
  },
  {
    sounds: AMBIENCE_SOUNDS,
    evaluate: (section, beat, context) => {
      if (section !== 0 || beat !== 0 || context.isTension) return null;
      if (Math.random() >= 0.2) return null;
      return { play: pickRandom(AMBIENCE_SOUNDS) };
    },
  },
  {
    sounds: [LIT_0_SOUND],
    evaluate: (_section, _beat, context) => {
      if (!context.hasPlayerEnteredVision) return null;
      return { play: LIT_0_SOUND };
    },
  },
];

let musicOn = true;
let lastContext: MusicContext = {
  room: undefined,
  maxAlertState: AlertState.Idle,
  isTension: false,
  hasTensionChanged: false,
  hasRoomChanged: false,
  playerLastInVisionTime: -Infinity,
  hasPlayerEnteredVision: false,
};
let musicGain: GainNode | undefined;
const trackSources = new Map<Track, AudioBufferSourceNode>();
let nextBeat: { time: number; section: Section; beat: Beat } | undefined;

export function updateMusic(room: Room) {
  if (!musicOn) {
    musicGain?.disconnect();
    musicGain = undefined;
    trackSources.clear();
    nextBeat = undefined;
    return;
  }

  const isLoaded = TRACKS.every((track) =>
    track.sounds.every((sound) => sound.isLoaded),
  );
  if (!isLoaded) return;

  const { context: mediaContext } =
    BEAT_BASE_SOUND.media as webaudio.WebAudioMedia;
  const { audioContext } = mediaContext;
  if (!musicGain) {
    musicGain = audioContext.createGain();
    musicGain.gain.value = MUSIC_VOLUME;
    musicGain.connect(mediaContext.destination);
  }

  const beatDuration = BEAT_BASE_SOUND.duration / 4;
  nextBeat ??= { time: audioContext.currentTime, section: 0, beat: 0 };
  if (audioContext.currentTime < nextBeat.time - 0.1) return;

  const context = calculateContext(room, lastContext, nextBeat.time);
  if (
    (context.isTension && context.hasTensionChanged) ||
    context.hasRoomChanged
  ) {
    nextBeat.section = 0;
    nextBeat.beat = 0;
  }
  lastContext = context;

  for (const track of TRACKS) {
    const result = track.evaluate(nextBeat.section, nextBeat.beat, context);
    if (!result) continue;
    console.log(
      "evaluate",
      nextBeat.section,
      nextBeat.beat,
      result.play.url,
      result.playBeforeBeat?.url,
    );

    trackSources.get(track)?.stop(nextBeat.time);
    trackSources.set(track, startSource(result.play, musicGain, nextBeat.time));
    if (result.playBeforeBeat) {
      startSource(
        result.playBeforeBeat,
        musicGain,
        nextBeat.time - beatDuration,
      );
    }
  }

  nextBeat.time += beatDuration;
  if (nextBeat.beat === 3) {
    nextBeat.beat = 0;
    nextBeat.section = nextBeat.section === 0 ? 1 : 0;
  } else {
    nextBeat.beat++;
  }
}

export function isMusicOn() {
  return musicOn;
}

export function toggleMusic() {
  musicOn = !musicOn;
}

function calculateContext(
  room: Room,
  lastContext: MusicContext,
  time: number,
): MusicContext {
  const maxAlertState = Math.max(
    AlertState.Idle,
    ...room.getGuards().map((guard) => guard.getAlertState()),
  );

  let { isTension } = lastContext;
  if (maxAlertState > lastContext.maxAlertState) isTension = true;
  if (maxAlertState < lastContext.maxAlertState) isTension = false;

  const isPlayerInVision = room.enemies.some(
    (enemy) =>
      enemy.isProvidingVision() && room.vision.isPlayerInVision(room, enemy),
  );

  return {
    room,
    maxAlertState,
    isTension,
    hasTensionChanged: isTension !== lastContext.isTension,
    hasRoomChanged: !!lastContext.room && room !== lastContext.room,
    playerLastInVisionTime: isPlayerInVision
      ? time
      : lastContext.playerLastInVisionTime,
    hasPlayerEnteredVision:
      isPlayerInVision && time - lastContext.playerLastInVisionTime >= 4,
  };
}

function startSource(sound: Sound, gain: GainNode, time: number) {
  const media = sound.media as webaudio.WebAudioMedia;
  const source = media.context.audioContext.createBufferSource();
  source.buffer = media.buffer;
  source.connect(gain);
  source.start(time);
  setTimeout(
    () => console.log("music", sound.url),
    (time - media.context.audioContext.currentTime) * 1000,
  );
  return source;
}

function pickRandom<T>(items: T[]) {
  return items[Math.floor(Math.random() * items.length)];
}
