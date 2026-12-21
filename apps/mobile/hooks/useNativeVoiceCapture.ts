/**
 * Capture vocale native (expo-speech-recognition, reconnaissance d'Android / iOS).
 *
 * - Le texte arrive pendant que la personne parle (`liveTranscript`).
 * - La fin de phrase est détectée par le moteur de reconnaissance lui-même, bien plus
 *   fiable qu'un seuil sur le niveau micro.
 * - Pas d'appel Gemini pour transcrire : gratuit, et marche sans crédits.
 *
 * Le module est chargé à la demande : un build sans ce module natif retombe sur la
 * capture Gemini (voir `useVoiceCapture`) au lieu de planter au démarrage.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

import type { VoiceCapture, VoiceCaptureErrorKind, VoiceCaptureStatus } from '@/hooks/voiceCaptureTypes';

type SpeechModule = typeof import('expo-speech-recognition');
type RecognitionModule = SpeechModule['ExpoSpeechRecognitionModule'];
type ErrorCode = import('expo-speech-recognition').ExpoSpeechRecognitionErrorCode;

let cachedModule: RecognitionModule | null | undefined;

/** Le module natif, ou null s'il n'est pas dans ce build. */
function loadRecognition(): RecognitionModule | null {
  if (cachedModule !== undefined) return cachedModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-speech-recognition') as SpeechModule;
    cachedModule = mod.ExpoSpeechRecognitionModule ?? null;
  } catch {
    cachedModule = null;
  }
  return cachedModule;
}

/** Seul service qui renvoie du texte de façon fiable (app Google). */
const RELIABLE_SERVICE = 'com.google.android.googlequicksearchbox';

/**
 * True seulement si la reconnaissance native est dans le build ET que l'app Google est installée.
 * Les autres services (Samsung, reconnaissance sur l'appareil, Google TTS) captent le son sans
 * renvoyer de texte, ou abandonnent avant la parole : on passe alors par la transcription Gemini.
 */
export function isNativeSpeechAvailable(): boolean {
  const recognition = loadRecognition();
  if (!recognition) return false;
  try {
    if (!recognition.isRecognitionAvailable()) return false;
    const services = recognition.getSpeechRecognitionServices?.() ?? [];
    return services.includes(RELIABLE_SERVICE);
  } catch {
    return false;
  }
}

/** Garde-fou : au-delà, on coupe et on garde ce qui a été dit. */
const MAX_RECORDING_MS = 30_000;
const LANGUAGE = 'fr-CA';
/** Du son capté mais aucun texte après ce délai : le service ne répond pas, on essaie le suivant. */
const NO_RESULT_WATCHDOG_MS = 6_000;

/**
 * Services de reconnaissance, du plus fiable au moins fiable. Sur Samsung, le service par
 * défaut peut capter le micro sans jamais renvoyer de texte : on préfère celui de Google.
 */
const PREFERRED_SERVICES = [RELIABLE_SERVICE];
let serviceCandidates: (string | undefined)[] | null = null;
let serviceIndex = 0;

function recognitionServices(recognition: RecognitionModule): (string | undefined)[] {
  if (serviceCandidates) return serviceCandidates;
  let installed: string[] = [];
  let fallback: string | undefined;
  try {
    installed = recognition.getSpeechRecognitionServices?.() ?? [];
    fallback = recognition.getDefaultRecognitionService?.()?.packageName || undefined;
  } catch {
    // Pas d'info : le service par défaut fera l'affaire.
  }
  console.log(`[Voice] services : ${installed.join(', ') || 'aucun listé'} · défaut : ${fallback ?? 'inconnu'}`);
  // Le service par défaut du téléphone d'abord (c'est lui qui a marché sur le Samsung), puis
  // les services Google connus. Les services d'autres apps (ex. Claude) ne servent pas ici.
  const ordered: string[] = [];
  if (fallback && fallback.startsWith('com.google.')) ordered.push(fallback);
  for (const pkg of PREFERRED_SERVICES) if (installed.includes(pkg) && !ordered.includes(pkg)) ordered.push(pkg);
  // undefined = laisser Android choisir, en dernier recours.
  serviceCandidates = [...ordered, undefined];
  return serviceCandidates;
}

function errorKindFor(code: ErrorCode): VoiceCaptureErrorKind {
  switch (code) {
    case 'not-allowed':
      return 'permission';
    case 'no-speech':
    case 'speech-timeout':
      return 'no-speech';
    case 'network':
      return 'network';
    default:
      return 'recording';
  }
}

/** Volume natif (-2..10, sous 0 = inaudible) → 0..1 pour l'onde. */
function normalizeVolume(value: number): number {
  return Math.min(1, Math.max(0, value / 8));
}

/** Un service a capté de la parole sans jamais renvoyer de texte : la reconnaissance native est inutilisable ici. */
let nativeBroken = false;
export function isNativeSpeechBroken(): boolean {
  return nativeBroken;
}

export function useNativeVoiceCapture(active: boolean, onBroken?: () => void): VoiceCapture {
  const [status, setStatus] = useState<VoiceCaptureStatus>('idle');
  const [errorKind, setErrorKind] = useState<VoiceCaptureErrorKind | null>(null);
  const [transcript, setTranscript] = useState('');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [level, setLevel] = useState(0);
  const [speechDetected, setSpeechDetected] = useState(false);
  const [attempt, setAttempt] = useState(0);

  /** Dernier texte entendu (final ou partiel) — lu à la fin de l'écoute. */
  const latestTextRef = useRef('');
  /** Phrases déjà finalisées pendant cette écoute. */
  const finalTextRef = useRef('');
  const settledRef = useRef(false);

  useEffect(() => {
    const recognition = loadRecognition();
    let cancelled = false;
    const subscriptions: { remove: () => void }[] = [];

    const reset = () => {
      latestTextRef.current = '';
      finalTextRef.current = '';
      settledRef.current = false;
      setTranscript('');
      setLiveTranscript('');
      setLevel(0);
      setSpeechDetected(false);
      setErrorKind(null);
    };

    // La feuille s'ouvre ou se ferme : on remet la capture à zéro (même schéma que la capture Gemini).
    if (!active) {
      reset();
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatus('idle');
      return;
    }
    reset();
    setStatus('starting');

    const fail = (kind: VoiceCaptureErrorKind) => {
      if (cancelled || settledRef.current) return;
      settledRef.current = true;
      setLevel(0);
      setErrorKind(kind);
      setStatus('error');
    };

    const finish = () => {
      if (cancelled || settledRef.current) return;
      const text = latestTextRef.current.trim();
      if (!text) {
        fail('no-speech');
        return;
      }
      settledRef.current = true;
      setLevel(0);
      setTranscript(text);
      setLiveTranscript(text);
      setStatus('ready');
    };

    if (!recognition) {
      fail('recording');
      return;
    }

    let loggedVolume = false;
    /** Les fins d'écoute de la session d'avant arrivent parfois après le redémarrage : on les ignore. */
    let started = false;
    let watchdog: ReturnType<typeof setTimeout> | null = null;
    const clearWatchdog = () => {
      if (watchdog) clearTimeout(watchdog);
      watchdog = null;
    };
    subscriptions.push(
      recognition.addListener('start', () => {
        console.log('[Voice] écoute native démarrée');
        if (cancelled) return;
        started = true;
        setStatus('listening');
      }),
      recognition.addListener('speechstart', () => {
        if (!cancelled) setSpeechDetected(true);
      }),
      recognition.addListener('volumechange', (event) => {
        if (!loggedVolume && event.value > 0) {
          loggedVolume = true;
          console.log('[Voice] le micro capte du son');
        }
        // Vraie parole sans texte qui suit : on arme le chien de garde.
        if (event.value > 3 && !latestTextRef.current && !watchdog) {
          watchdog = setTimeout(() => {
            if (cancelled || settledRef.current || latestTextRef.current) return;
            const services = recognitionServices(recognition);
            const current = services[serviceIndex] ?? 'par défaut';
            if (serviceIndex < services.length - 1) {
              console.log(`[Voice] aucun texte du service ${current} : on essaie le suivant`);
              serviceIndex += 1;
              setAttempt((value) => value + 1);
              return;
            }
            console.log(`[Voice] aucun service ne renvoie de texte (dernier : ${current}) : passage à la transcription Gemini`);
            // Sur ce téléphone les services captent le son sans renvoyer de texte (et peuvent figer) :
            // on arrête la reconnaissance native pour de bon et on passe à l'enregistrement + Gemini.
            nativeBroken = true;
            settledRef.current = true;
            try {
              recognition.abort();
            } catch {
              // Déjà arrêté.
            }
            onBroken?.();
          }, NO_RESULT_WATCHDOG_MS);
        }
        if (cancelled || settledRef.current) return;
        setLevel(normalizeVolume(event.value));
        if (event.value > 2) setSpeechDetected(true);
      }),
      recognition.addListener('result', (event) => {
        if (cancelled || settledRef.current) return;
        const heard = event.results[0]?.transcript?.trim() ?? '';
        if (!latestTextRef.current && heard) console.log('[Voice] premier texte reçu');
        if (heard) clearWatchdog();
        if (!heard) return;
        const text = [finalTextRef.current, heard].filter(Boolean).join(' ');
        if (event.isFinal) finalTextRef.current = text;
        latestTextRef.current = text;
        setSpeechDetected(true);
        setLiveTranscript(text);
      }),
      recognition.addListener('error', (event) => {
        console.log(`[Voice] erreur native : ${event.error} ${event.message ?? ''}`);
        if (event.error === 'aborted' || !started) return;
        // Silence en fin de phrase après avoir parlé : ce qui a été dit reste valable.
        if ((event.error === 'no-speech' || event.error === 'speech-timeout') && latestTextRef.current.trim()) {
          finish();
          return;
        }
        // Rien entendu encore : on réécoute aussitôt, sans rien afficher (le micro reste ouvert).
        if ((event.error === 'no-speech' || event.error === 'speech-timeout') && !cancelled && !settledRef.current) {
          settledRef.current = true;
          setAttempt((value) => value + 1);
          return;
        }
        fail(errorKindFor(event.error));
      }),
      recognition.addListener('end', () => {
        if (!started) return;
        console.log(`[Voice] fin d'écoute, texte : ${latestTextRef.current ? 'oui' : 'aucun'}`);
        // Fin sans texte et sans erreur : on réécoute plutôt que d'afficher une erreur.
        if (!latestTextRef.current.trim() && !cancelled && !settledRef.current) {
          settledRef.current = true;
          setAttempt((value) => value + 1);
          return;
        }
        finish();
      }),
    );

    void (async () => {
      try {
        const { granted } = await recognition.requestPermissionsAsync();
        if (cancelled) return;
        if (!granted) {
          console.log('[Voice] permission micro refusée');
          fail('permission');
          return;
        }
        const service = recognitionServices(recognition)[serviceIndex];
        console.log(`[Voice] service utilisé : ${service ?? 'par défaut'}`);
        recognition.start({
          lang: LANGUAGE,
          androidRecognitionServicePackage: service,
          interimResults: true,
          continuous: false,
          addsPunctuation: true,
          volumeChangeEventOptions: { enabled: true, intervalMillis: 100 },
          // Pas de durée de silence imposée : sur ce Samsung, le service l'appliquait aussi AVANT
          // la parole et abandonnait (« no-speech ») avant même qu'on parle.
        });
      } catch (error) {
        console.log(`[Voice] démarrage impossible : ${String(error)}`);
        fail('recording');
      }
    })();

    return () => {
      cancelled = true;
      clearWatchdog();
      subscriptions.forEach((subscription) => subscription.remove());
      try {
        recognition.abort();
      } catch {
        // Rien en cours.
      }
    };
    // onBroken est un rappel stable (setState) ; pas besoin de relancer l'écoute s'il change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, attempt]);

  const stop = useCallback(() => {
    if (status !== 'listening') return;
    setStatus('transcribing');
    try {
      // Le moteur renvoie son dernier résultat puis « end » → finish().
      loadRecognition()?.stop();
    } catch {
      // Déjà arrêté : « end » est déjà passé ou va passer.
    }
  }, [status]);

  // Garde-fou de durée.
  useEffect(() => {
    if (status !== 'listening') return;
    const timer = setTimeout(stop, MAX_RECORDING_MS);
    return () => clearTimeout(timer);
  }, [status, stop]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const editTranscript = useCallback((value: string) => setTranscript(value), []);

  return {
    status,
    errorKind,
    transcript,
    level: status === 'listening' ? level : 0,
    durationMillis: 0,
    silenceAutoStop: true,
    silenceProgress: 0,
    speechDetected,
    liveTranscript,
    stop,
    retry,
    editTranscript,
  };
}
