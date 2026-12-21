/**
 * Voix naturelle de l'assistant : Gemini TTS (voix humaine, ton chaleureux) au lieu de la
 * voix robotique du téléphone. Le modèle renvoie un WAV qu'on écrit en cache puis qu'on joue.
 *
 * Coût : quelques fractions de cent par réponse (modèle « lite »). Sans clé, sans réseau ou
 * en cas d'erreur, l'appelant retombe sur la voix du téléphone.
 */

import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';

import { getGeminiApiKey } from '@/lib/ai/env';

const TTS_MODEL = 'gemini-3.8-flash-lite-tts';
/** Voix féminine douce et posée ; Gemini adapte l'accent à la consigne. */
const VOICE_NAME = 'Kore';
const TIMEOUT_MS = 9_000;

/** Dernières phrases synthétisées : « Je l'ajoute ? » et les questions reviennent souvent. */
const cache = new Map<string, string>();
const MAX_CACHE = 30;

function base64ToBytes(base64: string): Uint8Array {
  const binary = globalThis.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function synthesize(text: string, signal: AbortSignal): Promise<string | null> {
  const cached = cache.get(text);
  if (cached) return cached;
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${TTS_MODEL}:generateContent?key=${apiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                // Le texte seul : une consigne de ton ajoutée ici serait lue à voix haute.
                text,
              },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE_NAME } } },
        },
      }),
    },
  );
  if (!response.ok) {
    console.log(`[Voix] Gemini TTS indisponible (${response.status}), voix du téléphone`);
    return null;
  }
  const payload = (await response.json()) as {
    candidates?: { content?: { parts?: { inlineData?: { data?: string; mimeType?: string } }[] } }[];
  };
  const data = payload.candidates?.[0]?.content?.parts?.find((part) => part.inlineData?.data)?.inlineData?.data;
  if (!data) return null;

  const file = new File(Paths.cache, `assistant-voice-${Date.now()}.wav`);
  await file.write(base64ToBytes(data));
  if (cache.size >= MAX_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(text, file.uri);
  return file.uri;
}

/**
 * Découpe la réponse en morceaux lus l'un après l'autre : la première phrase est synthétisée
 * seule (rapide), donc la voix démarre presque tout de suite au lieu d'attendre tout le texte.
 */
/** Premier morceau court = première voix plus tôt (la synthèse prend le temps de l'audio à produire). */
const FIRST_CHUNK_MAX = 70;

function splitForSpeech(text: string): string[] {
  const sentences = text.match(/[^.!?…]+[.!?…]+["»)]*\s*|[^.!?…]+$/g)?.map((part) => part.trim()).filter(Boolean) ?? [text];
  // Première phrase longue : on la coupe à la première virgule utile.
  const first = sentences[0];
  if (first && first.length > FIRST_CHUNK_MAX) {
    const comma = first.indexOf(', ', 20);
    if (comma > 0 && comma < first.length - 15) sentences.splice(0, 1, first.slice(0, comma + 1), first.slice(comma + 2));
  }
  const chunks: string[] = [];
  for (const sentence of sentences) {
    const last = chunks[chunks.length - 1];
    // Le premier morceau reste court ; les suivants regroupent les petites phrases.
    if (chunks.length > 1 && last && last.length + sentence.length < 160) chunks[chunks.length - 1] = `${last} ${sentence}`;
    else chunks.push(sentence);
  }
  return chunks.length > 0 ? chunks : [text];
}

/**
 * Lit `text` avec la voix Gemini. `onDone` à la fin de la lecture.
 * Tous les morceaux sont demandés en même temps et joués dans l'ordre dès qu'ils sont prêts.
 * Retourne une fonction d'annulation. Si la première phrase échoue, `onUnavailable` (l'appelant
 * prend alors la voix du téléphone).
 */
export function speakWithGemini(text: string, onDone: () => void, onUnavailable: () => void): () => void {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let player: AudioPlayer | null = null;
  let cancelled = false;

  const chunks = splitForSpeech(text);
  const startedAt = Date.now();
  const pending = chunks.map((chunk) => synthesize(chunk, controller.signal).catch(() => null));
  void pending[0]?.then((uri) => {
    if (uri) console.log(`[Voix] première phrase prête en ${Date.now() - startedAt} ms (${chunks[0]?.length ?? 0} caractères)`);
  });

  const playUri = (uri: string) =>
    new Promise<void>((resolve) => {
      if (cancelled) return resolve();
      player = createAudioPlayer({ uri });
      player.addListener('playbackStatusUpdate', (status) => {
        if (status.didJustFinish) resolve();
      });
      player.play();
    });

  void (async () => {
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      for (let index = 0; index < pending.length; index += 1) {
        const uri = await pending[index];
        if (index === 0) clearTimeout(timeout);
        if (cancelled) return;
        if (!uri) {
          // Rien de lu encore : voix du téléphone pour tout. Sinon on s'arrête là.
          if (index === 0) onUnavailable();
          else onDone();
          return;
        }
        await playUri(uri);
        (player as AudioPlayer | null)?.remove();
        player = null;
        if (cancelled) return;
      }
      onDone();
    } catch {
      clearTimeout(timeout);
      if (!cancelled) onUnavailable();
    }
  })();

  return () => {
    cancelled = true;
    clearTimeout(timeout);
    controller.abort();
    try {
      player?.pause();
      player?.remove();
    } catch {
      // Déjà libéré.
    }
    player = null;
  };
}
