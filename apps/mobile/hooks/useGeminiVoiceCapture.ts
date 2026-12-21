/**
 * Capture vocale de secours : enregistrement expo-audio puis transcription Gemini.
 * Utilisée seulement quand la reconnaissance vocale native (expo-speech-recognition) est absente :
 * ancien build, ou téléphone sans service de reconnaissance. Pas de texte en direct ici.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import {
  AudioModule,
  AudioQuality,
  IOSOutputFormat,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingOptions,
} from 'expo-audio';

import {
  TranscriptionError,
  isSpeechTranscriptionAvailable,
  transcribeSpeechFromFile,
} from '@/lib/ai/transcribeSpeech';

import type { VoiceCapture, VoiceCaptureErrorKind, VoiceCaptureStatus } from '@/hooks/voiceCaptureTypes';

/** Garde-fou : au-delà, on coupe et on transcrit ce qui a été dit. */
const MAX_RECORDING_MS = 30_000;

/**
 * AAC mono en .m4a sur les deux plateformes.
 *
 * On n'utilise **pas** `RecordingPresets.LOW_QUALITY` : sur Android il produit du
 * AMR-NB dans un conteneur .3gp, un format que Gemini n'accepte pas (sa liste
 * couvre wav/mp3/aiff/aac/ogg/flac/mp4). Mono 64 kbps suffit largement pour de la
 * voix et garde la requête inline légère.
 */
const RECORDING_OPTIONS: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
  // ADTS : lisible pendant l'enregistrement (pas d'index à écrire à la fin comme le .m4a),
  // ce qui permet d'afficher le texte pendant que la personne parle.
  android: { extension: '.aac', outputFormat: 'aac_adts', audioEncoder: 'aac' },
  ios: {
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.MEDIUM,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: { mimeType: 'audio/webm', bitsPerSecond: 64000 },
};

/** Cadence de lecture du niveau micro — onde fluide et détection de silence fine. */
const METERING_INTERVAL_MS = 150;

/** Texte en direct : on transcrit le début de la phrase environ chaque seconde (Android). */
const LIVE_INTERVAL_MS = 600;
const LIVE_SUPPORTED = Platform.OS === 'android';
const MIME_TYPES = Platform.OS === 'android' ? (['audio/aac'] as const) : undefined;

function wordKey(word: string): string {
  return word
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9$]/g, '');
}

/**
 * Mots sur lesquels deux transcriptions partielles de suite sont d'accord. Une partielle seule
 * se trompe souvent (fin de mot coupée) : on n'affiche que ce qui est confirmé.
 */
function stableWords(previous: string, next: string): string {
  const before = previous.split(/\s+/).filter(Boolean);
  const after = next.split(/\s+/).filter(Boolean);
  let count = 0;
  while (count < before.length && count < after.length && wordKey(before[count]) === wordKey(after[count])) count += 1;
  return after.slice(0, count).join(' ');
}

/**
 * Détection de parole adaptative : on mesure le bruit ambiant (plancher) puis on compare.
 * Parole = nettement au-dessus du plancher ; silence = revenu près du plancher.
 * Fonctionne en pièce calme comme bruyante, contrairement à un seuil fixe.
 */
const SPEECH_MARGIN = 0.14; // ≈ +8 dB au-dessus du bruit ambiant
const SPEECH_MIN_LEVEL = 0.22; // jamais « parole » sous ~-47 dBFS
const SILENCE_MARGIN = 0.07; // ≈ +4 dB : retour au calme
/** Silence continu après avoir parlé → coupure automatique (assez pour une pause entre deux mots). */
const SILENCE_HOLD_MS = 800;
/**
 * Niveau « entre deux » (fin de mot, souffle) : il ne prolonge l'écoute que juste après de la vraie
 * voix. Sinon un bruit de fond un peu au-dessus du plancher (TV, ventilateur) faisait attendre longtemps.
 */
const TAIL_GRACE_MS = 350;
/** Laisse le temps au micro de monter avant d'évaluer le silence. */
const START_GRACE_MS = 600;
/** Personne n'a parlé du tout : on coupe et on affiche « je n'ai rien entendu ». */
const NO_SPEECH_TIMEOUT_MS = 7_000;
/** Moins de parole que ça (un claquement, un bruit) : on n'envoie rien à Gemini, qui inventerait une phrase. */
const MIN_SPEECH_MS = 300;

/** dBFS (~-60 silence, 0 saturation) → 0..1 pour l'animation d'onde. */
function normalizeMetering(metering: number | undefined): number {
  if (metering === undefined || Number.isNaN(metering)) return 0;
  return Math.min(1, Math.max(0, (metering + 60) / 60));
}

export function useGeminiVoiceCapture(active: boolean): VoiceCapture {
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(recorder, METERING_INTERVAL_MS);

  const [status, setStatus] = useState<VoiceCaptureStatus>('idle');
  const [errorKind, setErrorKind] = useState<VoiceCaptureErrorKind | null>(null);
  const [transcript, setTranscript] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [attempt, setAttempt] = useState(0);

  // Lu depuis des callbacks async : doit refléter le rendu courant, pas une clôture figée.
  const statusRef = useRef(status);
  statusRef.current = status;

  const activeRef = useRef(active);
  activeRef.current = active;

  const abortRef = useRef<AbortController | null>(null);

  // Détection de silence — pilotée par le métering, donc sans effet si la plateforme ne le remonte pas.
  const [meteringAvailable, setMeteringAvailable] = useState(false);
  const speechSeenRef = useRef(false);
  const lastLoudAtRef = useRef(0);
  /** Temps total passé au-dessus du seuil de parole pendant cet enregistrement. */
  const speechMsRef = useRef(0);
  /** Bruit ambiant estimé (0..1) — descend vite, remonte très lentement. */
  const noiseFloorRef = useRef(1);
  /** Niveau de la voix (crête qui redescend lentement) — sert à reconnaître la fin de phrase. */
  const speechPeakRef = useRef(0);
  const [silenceProgress, setSilenceProgress] = useState(0);
  const [speechDetected, setSpeechDetected] = useState(false);

  const fail = useCallback((kind: VoiceCaptureErrorKind) => {
    setErrorKind(kind);
    setStatus('error');
  }, []);

  const releaseAudioSession = useCallback(async () => {
    try {
      await setAudioModeAsync({ allowsRecording: false });
    } catch {
      // Session audio déjà libérée — sans effet sur la transcription.
    }
  }, []);

  useEffect(() => {
    if (!active) {
      setStatus('idle');
      setErrorKind(null);
      setTranscript('');
      return;
    }

    let cancelled = false;
    setTranscript('');
    setLiveTranscript('');
    setErrorKind(null);
    setStatus('starting');

    void (async () => {
      if (!isSpeechTranscriptionAvailable()) {
        if (!cancelled) fail('no-api-key');
        return;
      }

      let granted = false;
      try {
        // Déjà accordée : on ne redemande pas (la demande ouvre un écran système, même invisible).
        ({ granted } = await AudioModule.getRecordingPermissionsAsync());
        if (!granted) ({ granted } = await AudioModule.requestRecordingPermissionsAsync());
      } catch {
        if (!cancelled) fail('permission');
        return;
      }

      if (cancelled) return;
      if (!granted) {
        fail('permission');
        return;
      }

      try {
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        if (cancelled) return;

        // `prepareToRecordAsync` doit être attendu, sinon `record()` échoue en silence.
        await recorder.prepareToRecordAsync();
        if (cancelled) return;

        recorder.record();
        console.log('[Voice] Gemini : enregistrement démarré');
        setStatus('listening');
      } catch (error) {
        console.log(`[Voice] Gemini : ouverture du micro impossible (${String(error)})`);
        if (!cancelled) fail('recording');
      }
    })();

    return () => {
      cancelled = true;
      abortRef.current?.abort();
      abortRef.current = null;
      // Peut échouer si rien n'était en cours (feuille fermée avant le démarrage du micro).
      try {
        void recorder.stop().catch(() => undefined);
      } catch {
        // Enregistreur non préparé — rien à libérer.
      }
      void releaseAudioSession();
    };
  }, [active, attempt, fail, recorder, releaseAudioSession]);

  const stop = useCallback(() => {
    if (statusRef.current !== 'listening') return;
    console.log('[Voice] Gemini : fin de phrase, transcription…');
    setStatus('transcribing');

    void (async () => {
      let uri: string | null = null;
      try {
        await recorder.stop();
        uri = recorder.uri;
      } catch {
        await releaseAudioSession();
        if (activeRef.current) fail('recording');
        return;
      }

      await releaseAudioSession();

      if (!uri) {
        if (activeRef.current) fail('recording');
        return;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const text = await transcribeSpeechFromFile(uri, controller.signal, MIME_TYPES);
        if (!activeRef.current || controller.signal.aborted) return;
        console.log(`[Voice] Gemini : texte reçu (${text.length} caractères)`);
        setTranscript(text);
        setStatus('ready');
      } catch (error) {
        if (!activeRef.current || controller.signal.aborted) return;
        console.log(`[Voice] Gemini : transcription échouée (${error instanceof TranscriptionError ? error.kind : String(error)})`);
        fail(error instanceof TranscriptionError ? error.kind : 'network');
      } finally {
        if (abortRef.current === controller) abortRef.current = null;
      }
    })();
  }, [fail, recorder, releaseAudioSession]);

  // Micro qui ne s'ouvre pas (encore tenu par l'app d'avant un rechargement, ou autre app) :
  // on le relâche et on recommence, au lieu de rester bloqué sans écouter.
  useEffect(() => {
    if (status !== 'starting') return;
    const timer = setTimeout(() => {
      console.log("[Voice] Gemini : le micro ne s'ouvre pas, on réessaie");
      setAttempt((value) => value + 1);
    }, 2_500);
    return () => clearTimeout(timer);
  }, [attempt, status]);

  // Coupure automatique : évite un micro laissé ouvert et un clip trop lourd pour l'inline.
  useEffect(() => {
    if (status !== 'listening') return;
    const timer = setTimeout(stop, MAX_RECORDING_MS);
    return () => clearTimeout(timer);
  }, [status, stop]);

  // Suit le niveau micro pour savoir quand la personne a parlé, puis s'est tue.
  useEffect(() => {
    if (status !== 'listening') return;

    if (recorderState.metering !== undefined && !Number.isNaN(recorderState.metering)) {
      setMeteringAvailable(true);
    }

    const level = normalizeMetering(recorderState.metering);
    // Android renvoie ~-160 dBFS tant que le micro démarre : ces zéros ne sont pas du bruit
    // ambiant. Les prendre figeait le plancher à 0, et le bruit de la pièce comptait alors
    // comme de la parole : la capture ne s'arrêtait jamais.
    if (level > 0.02) {
      const floor = noiseFloorRef.current;
      noiseFloorRef.current = level < floor ? level : floor + (level - floor) * 0.04;
    }
    speechPeakRef.current = Math.max(level, speechPeakRef.current * 0.99);

    const speechThreshold = Math.max(SPEECH_MIN_LEVEL, noiseFloorRef.current + SPEECH_MARGIN);
    // Silence = revenu près du bruit ambiant, OU nettement sous la voix (~-12 dB) : la fin
    // de phrase se voit même si le plancher est mal estimé.
    const silenceThreshold = Math.min(
      speechThreshold - 0.02,
      Math.max(noiseFloorRef.current + SILENCE_MARGIN, speechPeakRef.current - 0.2),
    );
    if (level >= speechThreshold) {
      if (!speechSeenRef.current) {
        console.log('[Voice] Gemini : parole détectée');
        setSpeechDetected(true);
      }
      speechSeenRef.current = true;
      lastLoudAtRef.current = Date.now();
      speechMsRef.current += METERING_INTERVAL_MS;
    } else if (speechSeenRef.current && level > silenceThreshold && Date.now() - lastLoudAtRef.current < TAIL_GRACE_MS) {
      // Entre les deux (fin de mot, souffle) juste après la voix : pas encore du silence.
      lastLoudAtRef.current = Date.now();
    }
  }, [recorderState.metering, status]);

  // Fin de phrase = silence tenu. Sans métering fiable, on laisse le bouton stop et le cap 30s faire.
  useEffect(() => {
    if (status !== 'listening') {
      speechSeenRef.current = false;
      lastLoudAtRef.current = 0;
      speechMsRef.current = 0;
      noiseFloorRef.current = 1;
      speechPeakRef.current = 0;
      setSilenceProgress(0);
      setSpeechDetected(false);
      return;
    }
    if (!meteringAvailable) return;

    const startedAt = Date.now();
    const interval = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      if (elapsed < START_GRACE_MS) return;

      if (!speechSeenRef.current) {
        // Personne n'a parlé : on recommence l'enregistrement sans envoyer de silence à Gemini.
        if (elapsed >= NO_SPEECH_TIMEOUT_MS) setAttempt((value) => value + 1);
        return;
      }

      const quietFor = Date.now() - lastLoudAtRef.current;
      // Petit délai avant d'afficher le compte à rebours : une pause entre deux mots ne clignote pas.
      setSilenceProgress(quietFor < 300 ? 0 : Math.min(1, (quietFor - 300) / (SILENCE_HOLD_MS - 300)));
      if (quietFor < SILENCE_HOLD_MS) return;
      if (speechMsRef.current < MIN_SPEECH_MS) {
        console.log('[Voice] Gemini : bruit trop court, on réécoute sans transcrire');
        setAttempt((value) => value + 1);
        return;
      }
      stop();
    }, METERING_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [meteringAvailable, status, stop]);

  // Texte en direct : tant qu'on écoute et que la personne parle, on transcrit ce qui est déjà
  // enregistré. Une seule requête à la fois ; les erreurs (silence, réseau) sont ignorées.
  useEffect(() => {
    if (status !== 'listening' || !speechDetected || !LIVE_SUPPORTED) return;
    let cancelled = false;
    let busy = false;
    let previous = '';
    const controller = new AbortController();
    const tick = () => {
      const uri = recorder.uri;
      if (busy || cancelled || !uri) return;
      busy = true;
      void transcribeSpeechFromFile(uri, controller.signal, MIME_TYPES)
        .then((text) => {
          console.log(`[Voice] Gemini : texte en direct (${text.length} caractères)`);
          if (cancelled || statusRef.current !== 'listening') return;
          const stable = stableWords(previous, text);
          previous = text;
          // Le texte affiché ne fait que grandir : jamais remplacé par une version plus courte.
          if (stable) setLiveTranscript((shown) => (stable.length >= shown.length ? stable : shown));
        })
        .catch((error: unknown) => {
          if (!cancelled) console.log(`[Voice] Gemini : texte en direct impossible (${error instanceof TranscriptionError ? error.kind : String(error)})`);
        })
        .finally(() => {
          busy = false;
        });
    };
    tick();
    const interval = setInterval(tick, LIVE_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
      controller.abort();
    };
  }, [recorder, speechDetected, status]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  const editTranscript = useCallback((value: string) => setTranscript(value), []);

  return {
    status,
    errorKind,
    transcript,
    // Au-dessus du bruit de la pièce seulement : l'onde reste calme en silence et bouge quand tu parles.
    level:
      status === 'listening'
        ? Math.min(1, Math.max(0, (normalizeMetering(recorderState.metering) - Math.min(noiseFloorRef.current, 0.6) - 0.03) * 2.4))
        : 0,
    durationMillis: recorderState.durationMillis ?? 0,
    silenceAutoStop: meteringAvailable,
    silenceProgress: status === 'listening' ? silenceProgress : 0,
    speechDetected,
    liveTranscript: status === 'listening' ? liveTranscript : '',
    stop,
    retry,
    editTranscript,
  };
}
