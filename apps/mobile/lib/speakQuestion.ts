/**
 * Lit une question à voix haute (expo-speech), puis appelle `onDone`.
 *
 * expo-speech est un module natif : tant que la version installée sur le téléphone
 * ne l'inclut pas, on saute la voix (la question reste affichée) et on enchaîne.
 */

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

/** Délai quand il n'y a pas de voix : le temps de lire la question avant que le micro reparte. */
const SILENT_DELAY_MS = 700;

/** Retourne une fonction qui annule (voix coupée, `onDone` jamais appelé). */
export function speakQuestion(text: string, onDone: () => void): () => void {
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

  try {
    module.speak(text, {
      language: 'fr-CA',
      rate: 1.05,
      onDone: finish,
      onStopped: finish,
      onError: finish,
    });
  } catch {
    const timer = setTimeout(finish, SILENT_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }

  return () => {
    cancelled = true;
    try {
      void module.stop();
    } catch {
      // Rien à couper.
    }
  };
}
