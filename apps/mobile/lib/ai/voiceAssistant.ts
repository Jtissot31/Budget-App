/**
 * Assistant vocal : discussion libre (pas seulement les transactions), avec la mémoire
 * de la conversation en cours et les données financières de la personne.
 *
 * Les réponses sont lues à voix haute : courtes, naturelles, sans markdown ni listes.
 */

import { buildFreshFynContextDigest } from '@/lib/ai/fynFinancialContext';
import {
  ASSISTANT_TOOL_DECLARATIONS,
  runAssistantTool,
  type AssistantNavigation,
} from '@/lib/ai/assistantTools';
import { getGeminiApiKey } from '@/lib/ai/env';
import { GEMINI_MODEL, GeminiApiError, type GeminiChatImage, type GeminiChatTurn } from '@/lib/ai/geminiClient';
import { isAbortError } from '@/lib/abortError';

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
    'Tu as accès à toute l’app avec tes outils : lire et modifier les comptes, soldes, catégories de budget, transactions, objectifs, prêts et paiements récurrents, et ouvrir un écran.',
    'Utilise les outils au lieu de deviner : cherche les ids avec les outils de liste avant de modifier quelque chose.',
    'Quand tu as fait une action, dis simplement ce que tu as fait, avec le nom et le montant.',
    'Avant toute suppression, demande une confirmation claire en nommant l’élément ; n’appelle l’outil de suppression qu’après un « oui ».',
    'Si une demande est ambiguë (quel compte, quelle catégorie), pose une courte question avec les choix possibles.',
    'Dettes et épargne : quand une dette coûteuse (carte de crédit, marge, dépassement de limite) coexiste avec de l’épargne disponible, fais le lien et propose d’utiliser une partie de l’épargne, en priorité pour ramener la carte sous sa limite.',
    'Ne propose jamais de vider le coussin : garde au moins un mois de dépenses essentielles (ou environ 1 000 $ si les dépenses sont inconnues), sinon la prochaine urgence retourne sur la carte.',
    'Ne le propose pas pour une dette à faible taux (hypothèque, prêt auto bas), pour de l’épargne bloquée ou imposable au retrait (REER, placements immobilisés), ni si les revenus sont instables ; dans ces cas, garde l’épargne et vise plutôt un remboursement mensuel.',
    'Si les dépenses dépassent les revenus, rappelle que régler le déficit vient avec le remboursement, sinon la carte se remplira de nouveau.',
    'Présente ça comme une option à considérer, avec le montant suggéré, pas comme un ordre.',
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
  navigate?: (to: AssistantNavigation) => void,
): Promise<string> {
  const t0 = Date.now();
  const digest = await buildFreshFynContextDigest(userText).catch(() => '');
  const t1 = Date.now();
  try {
    const reply = await runAgent({
      system: systemInstruction(digest),
      history: history.slice(-MAX_HISTORY_TURNS),
      userText: userText || (image ? 'Regarde cette image et dis-moi ce que tu en comprends pour mon budget.' : ''),
      image,
      signal,
      lastUserText: userText,
      navigate: navigate ?? (() => {}),
    });
    console.log(`[Voice] temps : contexte ${t1 - t0} ms, réponse ${Date.now() - t1} ms`);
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

type Part = {
  text?: string;
  inlineData?: { mimeType: string; data: string };
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
  thoughtSignature?: string;
};
type Content = { role: 'user' | 'model'; parts: Part[] };

/** Nombre max d'allers-retours outils par question (lister → modifier → confirmer). */
const MAX_TOOL_ROUNDS = 6;

/** Boucle d'appels d'outils Gemini : le modèle demande un outil, on l'exécute, on renvoie le résultat. */
async function runAgent(options: {
  system: string;
  history: readonly VoiceChatTurn[];
  userText: string;
  image?: GeminiChatImage;
  signal?: AbortSignal;
  lastUserText: string;
  navigate: (to: AssistantNavigation) => void;
}): Promise<string> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) throw new GeminiApiError('Clé API Gemini absente', { userMessage: 'clé API absente' });

  const userParts: Part[] = [];
  if (options.image) userParts.push({ inlineData: { mimeType: options.image.mediaType, data: options.image.base64 } });
  userParts.push({ text: options.userText });
  const contents: Content[] = [
    ...options.history.map((turn): Content => ({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.content }],
    })),
    { role: 'user', parts: userParts },
  ];

  // Sans « réflexion » : réponse bien plus rapide. Si le modèle refuse le réglage (400), on le retire.
  let thinking: Record<string, unknown> | undefined = { thinkingBudget: 0 };
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    const body = {
      systemInstruction: { parts: [{ text: options.system }] },
      contents,
      tools: [{ functionDeclarations: ASSISTANT_TOOL_DECLARATIONS }],
      generationConfig: { temperature: 0.5, maxOutputTokens: 600, ...(thinking ? { thinkingConfig: thinking } : {}) },
    };
    let response: Response;
    try {
      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: options.signal,
        },
      );
    } catch (error) {
      if (isAbortError(error)) throw error;
      throw new GeminiApiError(error instanceof Error ? error.message : 'réseau', { userMessage: 'connexion impossible' });
    }
    const payload = (await response.json()) as {
      candidates?: { content?: { parts?: Part[] } }[];
      error?: { message?: string };
    };
    if (!response.ok && response.status === 400 && thinking) {
      thinking = undefined;
      round -= 1;
      continue;
    }
    if (!response.ok) {
      throw new GeminiApiError(payload.error?.message ?? `Requête Gemini échouée (${response.status})`, {
        status: response.status,
      });
    }

    const parts = payload.candidates?.[0]?.content?.parts ?? [];
    const calls = parts.filter((part) => part.functionCall);
    if (calls.length === 0 || round === MAX_TOOL_ROUNDS) {
      return parts
        .map((part) => part.text ?? '')
        .join('')
        .trim();
    }

    // On renvoie la réponse du modèle telle quelle (signatures de réflexion comprises).
    contents.push({ role: 'model', parts });
    const results: Part[] = [];
    for (const part of calls) {
      const call = part.functionCall!;
      let result: Record<string, unknown>;
      try {
        result = await runAssistantTool(call.name, call.args ?? {}, {
          lastUserText: options.lastUserText,
          navigate: options.navigate,
        });
      } catch (error) {
        result = { ok: false, erreur: error instanceof Error ? error.message : 'Erreur' };
      }
      console.log(`[Assistant] outil ${call.name} → ${result.ok === false ? 'refusé' : 'ok'}`);
      results.push({ functionResponse: { name: call.name, response: result } });
    }
    contents.push({ role: 'user', parts: results });
  }
  return '';
}
