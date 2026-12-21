/**
 * Capture vocale de la feuille « Dicter une transaction ».
 *
 * Reconnaissance native d'abord (texte en direct, fin de phrase détectée par le moteur).
 * Sans elle (ancien build, pas de service de reconnaissance), enregistrement + Gemini.
 * La capture démarre seule quand `active` passe à true et s'arrête seule à la fin de la phrase.
 */

import { useCallback, useState } from 'react';

import { useGeminiVoiceCapture } from '@/hooks/useGeminiVoiceCapture';
import { isNativeSpeechAvailable, isNativeSpeechBroken, useNativeVoiceCapture } from '@/hooks/useNativeVoiceCapture';
import type { VoiceCapture } from '@/hooks/voiceCaptureTypes';

export type { VoiceCapture, VoiceCaptureErrorKind, VoiceCaptureStatus } from '@/hooks/voiceCaptureTypes';

export function useVoiceCapture(active: boolean): VoiceCapture {
  const [native, setNative] = useState(() => {
    const available = isNativeSpeechAvailable() && !isNativeSpeechBroken();
    // Diagnostic visible dans Metro : quel moteur écoute.
    console.log(`[Voice] moteur : ${available ? 'reconnaissance native' : 'enregistrement + Gemini'}`);
    return available;
  });
  const fallBackToGemini = useCallback(() => setNative(false), []);
  const nativeCapture = useNativeVoiceCapture(active && native, fallBackToGemini);
  const geminiCapture = useGeminiVoiceCapture(active && !native);
  return native ? nativeCapture : geminiCapture;
}
