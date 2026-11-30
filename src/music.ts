import { Sound, webaudio } from "@pixi/sound";
import beatBaseUrl from "../assets/music/beat-base.wav?url";
import beatAltUrl from "../assets/music/beat-alt.wav?url";
import beatCool0Url from "../assets/music/beat-cool0.wav?url";
import beatCool1Url from "../assets/music/beat-cool1.wav?url";
import beatTension0Url from "../assets/music/beat-tension0.wav?url";
import beatTension1Url from "../assets/music/beat-tension1.wav?url";
import ambienceShortUrl from "../assets/music/ambience-short.wav?url";
import ambienceLongUrl from "../assets/music/ambience-long.wav?url";
import ambienceHighUrl from "../assets/music/ambience-high.wav?url";
import lit0Url from "../assets/music/lit0.wav?url";
import lit1Url from "../assets/music/lit1.wav?url";
import lit2Url from "../assets/music/lit2.wav?url";
import guard1ExistUrl from "../assets/music/guard-1exist.wav?url";
import guard2ExistUrl from "../assets/music/guard-2exist.wav?url";
import guard3ExistUrl from "../assets/music/guard-3exist.wav?url";
import guardChaseAUrl from "../assets/music/guard-chase-a.wav?url";
import guardChaseBUrl from "../assets/music/guard-chase-b.wav?url";
import guardChaseCUrl from "../assets/music/guard-chase-c.wav?url";
import guardAimUrl from "../assets/music/guard-aim.wav?url";
import laserUrl from "../assets/music/laser.wav?url";
import laserGoUrl from "../assets/music/laser-go.wav?url";
import percChase0Url from "../assets/music/perc-chase0.wav?url";
import percChase1Url from "../assets/music/perc-chase1.wav?url";
import percChase2Url from "../assets/music/perc-chase2.wav?url";
import percChase0EndUrl from "../assets/music/perc-chase0end.wav?url";
import percChase1EndUrl from "../assets/music/perc-chase1end.wav?url";
import percChase2EndUrl from "../assets/music/perc-chase2end.wav?url";
import brassChase0Url from "../assets/music/brass-chase0.wav?url";
import brassChase1Url from "../assets/music/brass-chase1.wav?url";
import stingPrechaseUrl from "../assets/music/sting-prechase.wav?url";
import guitarChaseUrl from "../assets/music/guitar-chase.wav?url";
import guitarRiff0Url from "../assets/music/guitar-riff0.wav?url";
import guitarRiff1Url from "../assets/music/guitar-riff1.wav?url";
import guitarRiff2Url from "../assets/music/guitar-riff2.wav?url";
import guitarRiff3Url from "../assets/music/guitar-riff3.wav?url";
import bassSteady0Url from "../assets/music/bass-steady0.wav?url";
import bassSteady1Url from "../assets/music/bass-steady1.wav?url";
import bassSteady2Url from "../assets/music/bass-steady2.wav?url";
import bassSteady3Url from "../assets/music/bass-steady3.wav?url";
import bassMove0Url from "../assets/music/bass-move0.wav?url";
import bassMove1Url from "../assets/music/bass-move1.wav?url";
import bassMoveB0Url from "../assets/music/bass-moveB0.wav?url";
import bassMoveB1Url from "../assets/music/bass-moveB1.wav?url";
import bassTensionUrl from "../assets/music/bass-tension.wav?url";
import stringAmbienceUrl from "../assets/music/string-ambience.wav?url";
import { LevelFieldName, TileTagName } from "./constants";
import { AlertState } from "./guard";
import { Preconditions } from "./preconditions";
import { hasTileTag, type Room } from "./room";

export const MUSIC_VOLUME = 0.42;

type SweepFilter = { period: number };

const FILTER_1: SweepFilter = { period: 9 };
const FILTER_2: SweepFilter = { period: 4 };

type Section = 0 | 1;
type Beat = 0 | 1 | 2 | 3;

const DEFAULT_CONTEXT = {
  room: undefined as Room | undefined,
  maxAlertState: AlertState.Idle,
  notIdleLastTime: -Infinity,
  isTension: false,
  hasRoomChanged: false,
  isPlayerInVision: false,
  isPlayerInHighProbabilityArea: false,
  playerLastInVisionTime: -Infinity,
  hasPlayerEnteredVision: false,
  enemyCount: 0,
  isChase: false,
  chaseConditionLastTime: -Infinity,
  hasChaseStarted: false,
  hasChaseEnded: false,
  guardLastAimTime: -Infinity,
  hasGuardAimed: false,
  hasTripwire: false,
  hasSpecialMimicTarget: false,
  isTripwireActive: false,
  tripwireLastTriggerTime: -Infinity,
  hasEnemyLos: false,
  nearestEnemyDistance: Infinity,
  playerIndicator: 0,
  playerIndicatorLastUpgradeTime: -Infinity,
  mimicMemoryLastAddTime: -Infinity,
  isPlayerMoving: false,
  won: false,
};

type MusicContext = typeof DEFAULT_CONTEXT;

type Track = {
  urls: string[];
  sweepFilter?: SweepFilter;
  allowsOverlap?: boolean;
  playsInSilentRoom?: boolean;
  evaluate: (params: {
    time: number;
    beatDuration: number;
    bar: number;
    section: Section;
    beat: Beat;
    context: MusicContext;
    urls: string[];
    lastPlayed: { url: string; time: number } | null;
  }) => { play: string; playBeat?: number; volume?: number } | null;
};

const TRACKS: Track[] = [
  {
    urls: [
      beatBaseUrl,
      beatAltUrl,
      beatCool0Url,
      beatCool1Url,
      beatTension0Url,
      beatTension1Url,
    ],
    playsInSilentRoom: true,
    evaluate: ({ time, section, beat, context, lastPlayed }) => {
      if (beat !== 0) return null;
      if (context.isTension) {
        const beatTensionUrls = [beatTension0Url, beatTension1Url];
        return {
          play:
            lastPlayed &&
            beatTensionUrls.includes(lastPlayed.url) &&
            time - lastPlayed.time <= 10
              ? lastPlayed.url
              : pickRandom(beatTensionUrls),
        };
      }
      if (
        context.playerIndicator >= 2 &&
        (context.hasEnemyLos ||
          context.nearestEnemyDistance <=
            1.5 * Preconditions.require(context.room).tileSize)
      ) {
        return section === 0
          ? { play: pickRandom([beatCool0Url, beatCool1Url]) }
          : null;
      }
      return { play: section === 0 ? beatBaseUrl : beatAltUrl, volume: 0.5 };
    },
  },
  {
    urls: [ambienceShortUrl, ambienceLongUrl, ambienceHighUrl],
    sweepFilter: FILTER_1,
    evaluate: ({ bar, section, beat, context }) => {
      if (beat !== 0) return null;
      if (context.maxAlertState === AlertState.Alert) {
        return { play: ambienceHighUrl };
      }
      if (context.enemyCount > 0) {
        return { play: bar % 8 < 6 ? ambienceLongUrl : ambienceHighUrl };
      }
      if (section === 0 && !context.isTension && Math.random() >= 0.05) {
        return {
          play: Math.random() < 0.7 ? ambienceShortUrl : ambienceLongUrl,
        };
      }
      return null;
    },
  },
  {
    urls: [lit0Url, lit1Url, lit2Url],
    evaluate: ({ context, urls }) => {
      if (!context.hasPlayerEnteredVision) return null;
      return {
        play: pickRandom(urls),
        volume: context.isTension ? 1 : 0.2,
      };
    },
  },
  {
    urls: [
      guard1ExistUrl,
      guard2ExistUrl,
      guard3ExistUrl,
      guardChaseAUrl,
      guardChaseBUrl,
      guardChaseCUrl,
      guardAimUrl,
    ],
    sweepFilter: FILTER_1,
    evaluate: ({ time, bar, beat, context, lastPlayed }) => {
      if (context.hasGuardAimed) {
        return { play: guardAimUrl, playBeat: beat - 1 };
      }

      const isGuardAimPlaying =
        lastPlayed?.url === guardAimUrl &&
        time < lastPlayed.time + MUSIC_SOUNDS[guardAimUrl].duration;
      if (isGuardAimPlaying) return null;

      if (beat !== 0) return null;

      if (
        Preconditions.require(context.room).player.alive &&
        time - context.chaseConditionLastTime < 4
      ) {
        const guardChaseUrls = [guardChaseAUrl, guardChaseBUrl, guardChaseCUrl];
        return {
          play:
            lastPlayed &&
            guardChaseUrls.includes(lastPlayed.url) &&
            time - lastPlayed.time <= 5
              ? lastPlayed.url
              : pickRandom(guardChaseUrls),
        };
      }

      if (
        bar >= 2 &&
        bar % 6 < 4 &&
        context.enemyCount > 0 &&
        !context.isTension
      ) {
        const guardExistUrls = [guard1ExistUrl, guard2ExistUrl, guard3ExistUrl];
        return {
          play: guardExistUrls[Math.min(context.enemyCount, 3) - 1],
        };
      }
      return null;
    },
  },
  {
    urls: [
      percChase0Url,
      percChase1Url,
      percChase2Url,
      percChase0EndUrl,
      percChase1EndUrl,
      percChase2EndUrl,
    ],
    evaluate: ({ time, context, lastPlayed }) => {
      const percChaseEndUrls: Record<string, string> = {
        [percChase0Url]: percChase0EndUrl,
        [percChase1Url]: percChase1EndUrl,
        [percChase2Url]: percChase2EndUrl,
      };
      if (!context.isChase) {
        const endUrl = lastPlayed && percChaseEndUrls[lastPlayed.url];
        if (!endUrl) return null;
        return { play: endUrl };
      }

      return {
        play:
          lastPlayed &&
          percChaseEndUrls[lastPlayed.url] &&
          time - lastPlayed.time <= 10
            ? lastPlayed.url
            : pickRandom([percChase0Url, percChase1Url, percChase2Url]),
        playBeat: 0,
      };
    },
  },
  {
    urls: [brassChase0Url, brassChase1Url, stingPrechaseUrl],
    evaluate: ({ bar, beat, context }) => {
      if (context.hasChaseStarted) {
        return { play: stingPrechaseUrl, playBeat: beat - 1 };
      }
      if (
        bar < 2 ||
        beat !== 2 ||
        !context.isChase ||
        !context.isPlayerInHighProbabilityArea
      ) {
        return null;
      }
      return {
        play: [brassChase0Url, brassChase1Url][bar % 2],
      };
    },
  },
  {
    urls: [
      guitarChaseUrl,
      guitarRiff0Url,
      guitarRiff1Url,
      guitarRiff2Url,
      guitarRiff3Url,
    ],
    allowsOverlap: true,
    evaluate: ({ time, beat, context }) => {
      if (context.enemyCount === 0) return null;
      if (
        Preconditions.require(context.room).player.alive &&
        time - context.chaseConditionLastTime < 5
      ) {
        if (beat % 2 !== 0) return null;
        return { play: guitarChaseUrl };
      }

      let p = 0;
      if (context.playerIndicator > 1) p += 0.001;
      if (context.playerIndicator > 0 && context.isPlayerMoving) p += 0.002;
      if (time - context.mimicMemoryLastAddTime < 5) p += 0.006;
      if (time - context.playerIndicatorLastUpgradeTime < 5) p += 0.004;
      if (context.hasEnemyLos) p += 0.01;
      if (
        context.nearestEnemyDistance <=
        1.5 * Preconditions.require(context.room).tileSize
      ) {
        p += 0.1;
      }
      if (Math.random() > p) return null;
      return {
        play: pickRandom([
          guitarRiff0Url,
          guitarRiff1Url,
          guitarRiff2Url,
          guitarRiff3Url,
        ]),
        volume: Math.min(0.7, 2 * p ** 0.5),
      };
    },
  },
  {
    urls: [
      bassSteady0Url,
      bassSteady1Url,
      bassSteady2Url,
      bassSteady3Url,
      bassMove0Url,
      bassMove1Url,
      bassMoveB0Url,
      bassMoveB1Url,
      bassTensionUrl,
    ],
    sweepFilter: FILTER_2,
    evaluate: ({ time, section, beat, bar, context }) => {
      if (beat === 0) {
        if (context.isTension) return { play: bassTensionUrl };
        if (
          bar % 4 < 2 &&
          (time - context.playerLastInVisionTime < 30 ||
            (context.playerIndicator > 0 && context.isPlayerMoving))
        ) {
          const bassMoveUrls = [
            [bassMove0Url, bassMoveB0Url],
            [bassMove1Url, bassMoveB1Url],
          ];
          return { play: pickRandom(bassMoveUrls[section]) };
        }
      }
      if (beat % 2 === 0 && Math.random() < 0.001) {
        return {
          play: pickRandom([
            bassSteady0Url,
            bassSteady1Url,
            bassSteady2Url,
            bassSteady3Url,
          ]),
          volume: 0.5,
        };
      }
      return null;
    },
  },
  {
    urls: [laserUrl, laserGoUrl],
    sweepFilter: FILTER_2,
    evaluate: ({ time, beatDuration, context }) => {
      if (!context.hasTripwire) return null;
      const triggerTimeAgo = time - context.tripwireLastTriggerTime;
      if (triggerTimeAgo < 16 * beatDuration) {
        return {
          play: laserGoUrl,
          playBeat: 0,
          volume: Math.max(
            0,
            (context.isChase ? 0.5 : 2.0) - triggerTimeAgo * 0.1,
          ),
        };
      }
      return { play: laserUrl, playBeat: 0, volume: 0.05 };
    },
  },
  {
    urls: [stringAmbienceUrl],
    playsInSilentRoom: true,
    evaluate: ({ context }) => {
      if (!context.hasSpecialMimicTarget) return null;
      return { play: stringAmbienceUrl, playBeat: 0, volume: 0.2 };
    },
  },
];

const MUSIC_SOUNDS: Record<string, Sound> = Object.fromEntries(
  TRACKS.flatMap((track) => track.urls).map((url) => [
    url,
    Sound.from({ url, preload: true }),
  ]),
);

let musicEnabled = true;
let musicVolume = 5;
let lastContext = DEFAULT_CONTEXT;
let guardLastAimTime = -Infinity;
let tripwireLastTriggerTime = -Infinity;
let mimicMemoryLastAddTime = -Infinity;
let lastMimicMemoryAddId = 0;
let musicGain: GainNode | undefined;
const sweepFilterNodes = new Map<
  SweepFilter,
  { filter: BiquadFilterNode; oscillator: OscillatorNode }
>();
const trackPlays = new Map<
  Track,
  { source: AudioBufferSourceNode; url: string; time: number }
>();
const providedTracks = new Set<Track>();
let nextBeat:
  { time: number; bar: number; section: Section; beat: Beat } | undefined;

export function updateMusic(state: { room: Room; won: false } | { won: true }) {
  if (!isMusicOn()) return;

  const isLoaded = Object.values(MUSIC_SOUNDS).every((sound) => sound.isLoaded);
  if (!isLoaded) return;

  const beatBaseSound = MUSIC_SOUNDS[beatBaseUrl];
  const { context: mediaContext } =
    beatBaseSound.media as webaudio.WebAudioMedia;
  const { audioContext } = mediaContext;
  if (!musicGain) {
    musicGain = audioContext.createGain();
    musicGain.gain.value = MUSIC_VOLUME * musicVolume;
    musicGain.connect(mediaContext.destination);

    for (const sweepFilter of [FILTER_1, FILTER_2]) {
      const nodes = createSineSweepFilter(audioContext, sweepFilter.period, {
        min: 300,
        max: 1000,
      });
      nodes.filter.connect(musicGain);
      sweepFilterNodes.set(sweepFilter, nodes);
    }
  }

  const beatDuration = 60 / 50; // 50 bpm
  nextBeat ??= {
    time: audioContext.currentTime,
    bar: 0,
    section: 0,
    beat: 0,
  };
  let context = { ...DEFAULT_CONTEXT, won: true };
  if (!state.won) {
    const { room } = state;
    if (
      room
        .getGuards()
        .some((guard) => guard.getAim(room)?.creature === room.player)
    ) {
      guardLastAimTime = audioContext.currentTime;
    }
    if (room !== lastContext.room) tripwireLastTriggerTime = -Infinity;
    if (room.isTripwireActive() && !lastContext.isTripwireActive) {
      tripwireLastTriggerTime = audioContext.currentTime;
    }
    if (room.player.getLastMimicMemoryAddId() !== lastMimicMemoryAddId) {
      mimicMemoryLastAddTime = audioContext.currentTime;
    }
    lastMimicMemoryAddId = room.player.getLastMimicMemoryAddId();

    context = calculateContext(
      room,
      lastContext,
      nextBeat.time,
      guardLastAimTime,
      tripwireLastTriggerTime,
      mimicMemoryLastAddTime,
    );
    if (
      (context.hasRoomChanged &&
        ((nextBeat.beat === 0 && context.isTension) || context.isChase)) ||
      (context.isTension && !lastContext.isTension) ||
      (nextBeat.beat === 0 && !context.isTension && lastContext.isTension) ||
      context.isChase !== lastContext.isChase
    ) {
      nextBeat.bar = 0;
      nextBeat.section = 0;
      nextBeat.beat = 0;
      providedTracks.clear();
    }
    lastContext = context;
  }

  const isMusicSilent = Preconditions.require(
    Preconditions.require(lastContext.room).level.fieldInstances.find(
      (f) => f.__identifier === LevelFieldName.MusicSilent,
    ),
  ).__value as boolean;
  for (const track of TRACKS) {
    if (providedTracks.has(track)) continue;
    if (isMusicSilent && !track.playsInSilentRoom) continue;

    const result = track.evaluate({
      time: nextBeat.time,
      beatDuration,
      bar: nextBeat.bar,
      section: nextBeat.section,
      beat: nextBeat.beat,
      context,
      urls: track.urls,
      lastPlayed: trackPlays.get(track) ?? null,
    });
    if (!result) continue;

    providedTracks.add(track);
    const sound = MUSIC_SOUNDS[result.play];
    const playBeat = result.playBeat ?? nextBeat.beat;
    const alignedTime =
      nextBeat.time -
      ((((nextBeat.beat - playBeat) % 4) + 4) % 4) * beatDuration;
    const startTime = Math.max(alignedTime, audioContext.currentTime);
    const offset = startTime - alignedTime;
    let destination: AudioNode = track.sweepFilter
      ? Preconditions.require(sweepFilterNodes.get(track.sweepFilter)).filter
      : musicGain;
    if (result.volume != null) {
      const volumeGain = audioContext.createGain();
      volumeGain.gain.value = result.volume;
      volumeGain.connect(destination);
      destination = volumeGain;
    }

    if (!track.allowsOverlap) trackPlays.get(track)?.source.stop(startTime);
    trackPlays.set(track, {
      source: startSource(sound, destination, startTime, offset),
      url: result.play,
      time: alignedTime,
    });
  }

  if (audioContext.currentTime < nextBeat.time) return;

  nextBeat.time += beatDuration;
  providedTracks.clear();
  if (nextBeat.beat === 3) {
    nextBeat.beat = 0;
    nextBeat.bar++;
    nextBeat.section = nextBeat.section === 0 ? 1 : 0;
  } else {
    nextBeat.beat++;
  }
}

export function isMusicOn() {
  return musicEnabled && musicVolume > 0;
}

export function toggleMusic() {
  musicEnabled = !musicEnabled;
  if (!isMusicOn()) stopMusic();
}

export function getMusicVolume() {
  return musicVolume;
}

export function setMusicVolume(volume: number) {
  musicVolume = volume;
  if (musicGain) musicGain.gain.value = MUSIC_VOLUME * musicVolume;
  if (!isMusicOn()) stopMusic();
}

function stopMusic() {
  musicGain?.disconnect();
  musicGain = undefined;
  for (const { oscillator } of sweepFilterNodes.values()) oscillator.stop();
  sweepFilterNodes.clear();
  trackPlays.clear();
  providedTracks.clear();
  nextBeat = undefined;
}

function calculateContext(
  room: Room,
  lastContext: MusicContext,
  time: number,
  guardLastAimTime: number,
  tripwireLastTriggerTime: number,
  mimicMemoryLastAddTime: number,
): MusicContext {
  const maxAlertState = Math.max(
    AlertState.Idle,
    ...room.getGuards().map((guard) => guard.getAlertState()),
  );

  let { notIdleLastTime } = lastContext;
  if (maxAlertState !== AlertState.Idle) notIdleLastTime = time;

  let { isTension } = lastContext;
  if (maxAlertState > lastContext.maxAlertState) isTension = true;
  if (time - notIdleLastTime >= 6 || !room.player.alive) {
    isTension = false;
  }

  const isPlayerInVision = room.enemies.some(
    (enemy) =>
      enemy.isProvidingVision() &&
      room.vision.isCreatureInVision(room, enemy, room.player),
  );
  const isPlayerDetected =
    isPlayerInVision &&
    room.enemies.some(
      (enemy) =>
        enemy.isDetectingCreature() &&
        enemy.getDetectedCreatures().includes(room.player),
    );

  const isAnyEnemyAlert = maxAlertState === AlertState.Alert;
  const isPlayerInHighProbabilityArea =
    room.field.getProbabilityAt(room.player.x, room.player.y) >
    room.field.getMaxProbability() * 1e-21;
  const canChase = isAnyEnemyAlert && isPlayerDetected;
  let hasChaseEnded =
    lastContext.hasChaseEnded ||
    (!isPlayerInHighProbabilityArea && lastContext.isChase && !canChase);
  if (!isAnyEnemyAlert || isPlayerDetected) hasChaseEnded = false;
  const hasRoomChanged = !!lastContext.room && room !== lastContext.room;
  const isChaseCondition = canChase && !hasChaseEnded;
  let { chaseConditionLastTime } = lastContext;
  if (hasRoomChanged) chaseConditionLastTime = -Infinity;
  if (isChaseCondition) chaseConditionLastTime = time;
  const isChase = room.player.alive && time - chaseConditionLastTime < 4.5;

  const { player } = room;
  const playerIndicator = player.mimicEvaluation?.playerIndicator ?? 0;

  return {
    room,
    maxAlertState,
    notIdleLastTime,
    isTension,
    hasRoomChanged,
    isPlayerInVision,
    isPlayerInHighProbabilityArea,
    playerLastInVisionTime: isPlayerInVision
      ? time
      : lastContext.playerLastInVisionTime,
    hasPlayerEnteredVision:
      isPlayerInVision && time - lastContext.playerLastInVisionTime >= 12,
    enemyCount: room.enemies.length,
    isChase,
    chaseConditionLastTime,
    hasChaseStarted: isChase && !lastContext.isChase,
    hasChaseEnded,
    guardLastAimTime,
    hasGuardAimed: guardLastAimTime > lastContext.guardLastAimTime,
    hasTripwire: room.hasTripwire(),
    hasSpecialMimicTarget: room.hadTile(
      (tileId) =>
        [
          TileTagName.Launcher,
          TileTagName.Foldable,
          TileTagName.OctoStatue,
          TileTagName.Suit,
        ].some((tagName) => hasTileTag(tileId, tagName)) &&
        !player.isInMemory(tileId),
    ),
    isTripwireActive: room.isTripwireActive(),
    tripwireLastTriggerTime,
    hasEnemyLos: room.enemies.some((enemy) =>
      enemy.isInLos(room, player.x, player.y),
    ),
    nearestEnemyDistance: Math.min(
      ...room.enemies.map((enemy) =>
        Math.hypot(enemy.x - player.x, enemy.y - player.y),
      ),
    ),
    playerIndicator,
    playerIndicatorLastUpgradeTime:
      playerIndicator > lastContext.playerIndicator
        ? time
        : lastContext.playerIndicatorLastUpgradeTime,
    mimicMemoryLastAddTime,
    isPlayerMoving: player.isMoving(room),
    won: false,
  };
}

function startSource(
  sound: Sound,
  destination: AudioNode,
  time: number,
  offset: number,
) {
  const media = sound.media as webaudio.WebAudioMedia;
  const source = media.context.audioContext.createBufferSource();
  source.buffer = media.buffer;
  source.connect(destination);
  source.start(time, offset);
  return source;
}

function pickRandom<T>(items: T[]) {
  return items[Math.floor(Math.random() * items.length)];
}

function createSineSweepFilter(
  audioContext: BaseAudioContext,
  period: number,
  range: { min: number; max: number },
) {
  const filter = audioContext.createBiquadFilter();
  filter.type = "bandpass";
  filter.Q.value = 1;
  filter.frequency.value = Math.sqrt(range.min * range.max);

  const oscillator = audioContext.createOscillator();
  oscillator.frequency.value = 1 / period;
  const detuneGain = audioContext.createGain();
  detuneGain.gain.value = 600 * Math.log2(range.max / range.min);
  oscillator.connect(detuneGain).connect(filter.detune);
  oscillator.start();

  return { filter, oscillator };
}
