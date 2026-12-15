/** Contrat commun des captures vocales (native en direct, ou Gemini en secours). */

export type VoiceCaptureStatus =
  | 'idle'
  | 'starting'
  | 'listening'
  | 'transcribing'
  | 'ready'
  | 'error';

export type VoiceCaptureErrorKind =
  | 'permission'
  | 'recording'
  | 'no-speech'
  | 'no-api-key'
  | 'quota'
  | 'network';

export type VoiceCapture = {
  status: VoiceCaptureStatus;
  errorKind: VoiceCaptureErrorKind | null;
  transcript: string;
  /** Niveau sonore normalisé 0..1 — pilote l'onde animée. */
  level: number;
  durationMillis: number;
  /**
   * True quand la plateforme remonte bien le niveau micro : la capture se coupe
   * alors seule après un silence. Sinon, seul le bouton stop (ou le cap 30s) coupe.
   */
  silenceAutoStop: boolean;
  /** 0..1 pendant un silence après la parole — la capture s'arrête à 1 (compte à rebours UI). */
  silenceProgress: number;
  /** True dès qu'une parole a été détectée dans la capture en cours. */
  speechDetected: boolean;
  /** Texte reconnu pendant que la personne parle (vide sans reconnaissance native). */
  liveTranscript: string;
  /** Coupe le micro et lance la transcription. */
  stop: () => void;
  /** Relance une capture complète (permission incluse). */
  retry: () => void;
  /** Correction manuelle du texte reconnu. */
  editTranscript: (value: string) => void;
};

