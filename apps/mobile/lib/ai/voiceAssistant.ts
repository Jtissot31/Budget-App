/**
 * Assistant vocal : discussion libre (pas seulement les transactions), avec la mémoire
 * de la conversation en cours et les données financières de la personne.
 *
 * Les réponses sont lues à voix haute : courtes, naturelles, sans markdown ni listes.
 */

import { buildFreshFynContextDigest } from '@/lib/ai/fynFinancialContext';
import { GeminiApiError, generateGeminiChat, type GeminiChatImage, type GeminiChatTurn } from '@/lib/ai/geminiClient';

export type VoiceChatTurn = GeminiChatTurn;

export class VoiceAssistantError extends Error {
  readonly kind: 'quota' | 'no-api-key' | 'network';
  constructor(kind: 'quota' | 'no-api-key' | 'network', message: string) {
    super(message);
    this.name = 'VoiceAssistantError';
    this.kind = kind;
  }
}

/** Garde la fin de la conversation : assez de contexte, requête légère. */
const MAX_HISTORY_TURNS = 12;

function systemInstruction(digest: string): string {
  const today = new Date().toLocaleDateString('fr-CA', { weekday: 'long', day: 'numeric', month: 'long' });
  return [
    "Tu es l'assistant vocal de Budget OX, l'app de budget de la personne. On se tutoie.",
    'Tu parles français québécois naturel, chaleureux et simple, comme un ami qui s’y connaît en argent.',
    'Ta réponse est lue à voix haute : 1 à 3 phrases courtes, pas de markdown, pas de listes, pas d’emoji, pas de symboles.',
    'Tu peux discuter de tout, mais tu es surtout bon pour le budget, les dépenses, les paiements à venir et les objectifs.',
    'Quand tu parles des finances, base-toi seulement sur les données ci-dessous, avec des montants arrondis au dollar.',
    'Si une donnée manque, dis-le simplement au lieu d’inventer.',
    'Souviens-toi de ce qui a été dit plus tôt dans la conversation et fais-y référence quand c’est utile.',
    'Si la personne veut ajouter une dépense ou un revenu, dis-lui de dire le montant et le commerce, par exemple « 25 dollars chez IGA ».',
    'Ton encourageant, jamais alarmiste. Finis parfois par une courte question pour relancer, mais pas à chaque fois.',
    `Aujourd’hui : ${today}.`,
    digest ? `Données financières (JSON) : ${digest}` : 'Données financières : indisponibles pour le moment.',
  ].join('\n');
}

/** Retire ce qui ne se lit pas bien à voix haute. */
function forSpeech(text: string): string {
  return text
    .replace(/[*_#`>]/g, '')
    .replace(/\s+\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export async function askVoiceAssistant(
  history: readonly VoiceChatTurn[],
  userText: string,
  signal?: AbortSignal,
  image?: GeminiChatImage,
): Promise<string> {
  const digest = await buildFreshFynContextDigest(userText).catch(() => '');
  try {
    const reply = await generateGeminiChat({
      systemInstruction: systemInstruction(digest),
      history: history.slice(-MAX_HISTORY_TURNS),
      userText: userText || (image ? 'Regarde cette image et dis-moi ce que tu en comprends pour mon budget.' : ''),
      image,
      temperature: 0.7,
      maxOutputTokens: 400,
      signal,
    });
    const spoken = forSpeech(reply);
    if (!spoken) throw new VoiceAssistantError('network', 'Réponse vide');
    return spoken;
  } catch (error) {
    if (error instanceof VoiceAssistantError) throw error;
    if (error instanceof GeminiApiError) {
      if (error.status === 402 || error.status === 429) throw new VoiceAssistantError('quota', error.message);
      if (error.userMessage === 'clé API absente') throw new VoiceAssistantError('no-api-key', error.message);
    }
    throw new VoiceAssistantError('network', error instanceof Error ? error.message : 'Erreur inconnue');
  }
}
