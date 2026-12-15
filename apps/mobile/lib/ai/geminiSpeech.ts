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
                text: `Dis ceci en français québécois, d'un ton chaleureux, naturel et détendu, comme une amie : ${text}`,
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
 * Lit `text` avec la voix Gemini. `onDone` à la fin de la lecture.
 * Retourne une fonction d'annulation, ou rejette si la voix Gemini n'est pas disponible
 * (l'appelant prend alors la voix du téléphone).
 */
export function speakWithGemini(text: string, onDone: () => void, onUnavailable: () => void): () => void {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let player: AudioPlayer | null = null;
  let finished = false;
  let cancelled = false;

  const finish = () => {
    if (finished || cancelled) return;
    finished = true;
    player?.remove();
    player = null;
    onDone();
  };

  void (async () => {
    try {
      const uri = await synthesize(text, controller.signal);
      clearTimeout(timeout);
      if (cancelled) return;
      if (!uri) {
        onUnavailable();
        return;
      }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (cancelled) return;
      player = createAudioPlayer({ uri });
      player.addListener('playbackStatusUpdate', (status) => {
        if (status.didJustFinish) finish();
      });
      player.play();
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
