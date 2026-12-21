/**
 * Lit une question à voix haute (expo-speech), puis appelle `onDone`.
 *
 * expo-speech est un module natif : tant que la version installée sur le téléphone
 * ne l'inclut pas, on saute la voix (la question reste affichée) et on enchaîne.
 */

import { speakWithGemini } from '@/lib/ai/geminiSpeech';

type SpeechModule = typeof import('expo-speech');

let speech: SpeechModule | null | undefined;

function loadSpeech(): SpeechModule | null {
  if (speech !== undefined) return speech;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    speech = require('expo-speech') as SpeechModule;
  } catch {
    speech = null;
  }
  return speech;
}

/**
 * Meilleure voix française du téléphone, cherchée une fois : québécoise d'abord, puis
 * « Enhanced » / réseau (bien plus naturelles que la voix locale par défaut), puis française.
 */
let bestVoice: Promise<string | undefined> | undefined;

function voiceScore(voice: { identifier: string; language: string; quality?: string }): number {
  const language = voice.language.toLowerCase().replace('_', '-');
  if (!language.startsWith('fr')) return -1;
  let score = 0;
  if (language === 'fr-ca') score += 4;
  if (voice.quality === 'Enhanced') score += 3;
  if (/network/i.test(voice.identifier)) score += 2;
  if (/local/i.test(voice.identifier)) score -= 1;
  return score;
}

function pickVoice(module: SpeechModule): Promise<string | undefined> {
  if (!bestVoice) {
    bestVoice = module
      .getAvailableVoicesAsync()
      .then((voices) => {
        const ranked = voices
          .map((voice) => ({ voice, score: voiceScore(voice) }))
          .filter((entry) => entry.score >= 0)
          .sort((a, b) => b.score - a.score);
        return ranked[0]?.voice.identifier;
      })
      .catch(() => undefined);
  }
  return bestVoice;
}

/** Délai quand il n'y a pas de voix : le temps de lire la question avant que le micro reparte. */
const SILENT_DELAY_MS = 700;

/** Coupe la voix Gemini en cours (voir `stopSpeaking`). */
let cancelGemini: (() => void) | null = null;

/**
 * Voix naturelle Gemini d'abord ; voix du téléphone si Gemini n'est pas disponible.
 * Retourne une fonction qui annule (voix coupée, `onDone` jamais appelé).
 */
export function speakQuestion(text: string, onDone: () => void): () => void {
  let cancelDevice: (() => void) | null = null;
  let cancelled = false;
  const cancel = speakWithGemini(
    text,
    () => {
      cancelGemini = null;
      onDone();
    },
    () => {
      cancelGemini = null;
      if (!cancelled) cancelDevice = speakWithDevice(text, onDone);
    },
  );
  cancelGemini = cancel;
  return () => {
    cancelled = true;
    cancel();
    if (cancelGemini === cancel) cancelGemini = null;
    cancelDevice?.();
  };
}

/** Voix du téléphone (expo-speech). */
function speakWithDevice(text: string, onDone: () => void): () => void {
  let cancelled = false;
  const finish = () => {
    if (!cancelled) onDone();
  };

  const module = loadSpeech();
  if (!module) {
    const timer = setTimeout(finish, SILENT_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }

  void pickVoice(module).then((voice) => {
    if (cancelled) return;
    try {
      // Débit et ton naturels : la voix accélérée sonnait robotique.
      module.speak(text, {
        language: 'fr-CA',
        voice,
        rate: 0.98,
        pitch: 1.02,
        onDone: finish,
        onStopped: finish,
        onError: finish,
      });
    } catch {
      setTimeout(finish, SILENT_DELAY_MS);
    }
  });

  return () => {
    cancelled = true;
    try {
      void module.stop();
    } catch {
      // Rien à couper.
    }
  };
}

/** Coupe net la voix en cours (la personne veut parler par-dessus). */
export function stopSpeaking(): void {
  cancelGemini?.();
  cancelGemini = null;
  try {
    void loadSpeech()?.stop();
  } catch {
    // Rien à couper.
  }
}
