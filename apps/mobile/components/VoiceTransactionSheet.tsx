/**
 * Dictée vocale d'une transaction (bouton micro d'Accueil et d'Activité).
 *
 * En conversation : s'il manque le montant, le commerce ou le compte, l'app pose la
 * question (à voix haute et à l'écran), réécoute, et fusionne la réponse.
 *
 * Le micro s'active tout seul à l'ouverture et s'arrête quand tu as fini de parler
 * (détection adaptative dans `useVoiceCapture`). Pendant l'écoute, l'orbe respire avec ta
 * voix et un anneau se remplit pendant le silence final. Puis : « Voici ce que j'ai compris »
 * — montant, commerce, type / catégorie / compte en puces, ce qui manque en « + ».
 * Rien n'est enregistré sans confirmation : « Ajouter » ouvre le formulaire pré-rempli.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheet } from '@/components/BottomSheet';
import { BudgetCategoryIcon } from '@/components/budget/BudgetCategoryIcon';
import { AppIcon } from '@/components/icons/AppIcon';
import { PressScale, Reveal } from '@/components/kit/motion';
import { PrimarySaveButton } from '@/components/PrimarySaveButton';
import { VoiceOrb } from '@/components/voice/VoiceOrb';
import { jakartaBoldText, jakartaMediumText, jakartaSemiboldText, moneyAmountTypography, spacing } from '@/constants/theme';
import { useVoiceCapture, type VoiceCaptureErrorKind } from '@/hooks/useVoiceCapture';
import { loadBudgetCategoriesForPicker } from '@/lib/budgetCategories';
import { getSimulatedAccounts, getTransactions } from '@/lib/db';
import { ensureDbReady } from '@/lib/init';
import { KNOWN_MERCHANT_NAMES, QUEBEC_DEMO_MERCHANT_NAMES } from '@/lib/merchantLogo';
import {
  accountFromAnswer,
  buildVoiceMemory,
  isVoiceYes,
  spokenAmount,
  mergeVoiceAnswer,
  nextVoiceQuestion,
  parseVoiceConversation,
  type VoiceAccountOverride,
  type VoiceMemory,
  type VoiceQuestion,
  type VoiceQuestionField,
} from '@/lib/voiceFollowUp';
import { formatDisplayMoneyAbsoluteExact } from '@/lib/formatDisplayMoney';
import { tapHaptic } from '@/lib/haptics';
import { speakQuestion, stopSpeaking } from '@/lib/speakQuestion';
import { isUserBargeIn, stripEcho } from '@/lib/voiceEcho';
import { isNativeSpeechAvailable } from '@/hooks/useNativeVoiceCapture';
import { VoiceAssistantError, askVoiceAssistant, type VoiceChatTurn } from '@/lib/ai/voiceAssistant';
import { SHEET_HANDLE_DRAG_ZONE_HEIGHT } from '@/lib/sheet/useDraggableSheetGesture';
import { useAppTheme } from '@/lib/themeContext';
import type { Category, SimulatedAccount } from '@/types';

const EXAMPLE = '« 50 $ d’essence chez Petro-Canada »';
/** One height for every phase — the sheet never jumps. */
/** Compact while listening (orb + one line + Terminer); taller only for the recap form. */
const SHEET_HEIGHT_RATIO = 0.36;
const SHEET_RESULT_HEIGHT_RATIO = 0.52;
/** Discussion libre : place pour la réponse de l'assistant. */
const SHEET_CHAT_HEIGHT_RATIO = 0.58;
/** Orb + titre + indice + « Terminer » : la feuille d'écoute grandit pour ne jamais passer sous la barre Android. */
const LISTENING_CONTENT_HEIGHT = 290;
/** Part of the content made of text, which grows with the Android font scale. */
const LISTENING_TEXT_HEIGHT = 80;
const SHEET_MAX_LISTENING_RATIO = 0.62;

const ERROR_COPY: Record<VoiceCaptureErrorKind, { icon: string; title: string; message: string }> = {
  permission: { icon: 'mic-off-outline', title: 'Micro non autorisé', message: 'Autorise le micro dans les réglages de l’appareil.' },
  recording: { icon: 'mic-off-outline', title: 'Micro indisponible', message: 'L’enregistrement n’a pas démarré. Réessaie.' },
  'no-speech': { icon: 'volume-mute-outline', title: 'Je n’ai rien entendu', message: `Essaie par ex. ${EXAMPLE}.` },
  'no-api-key': { icon: 'key-outline', title: 'Clé Gemini absente', message: 'Ajoute ta clé API Gemini dans les réglages IA.' },
  quota: { icon: 'wallet-outline', title: 'Crédits Gemini épuisés', message: 'Recharge tes crédits dans Google AI Studio, puis réessaie.' },
  network: { icon: 'cloud-offline-outline', title: 'Transcription impossible', message: 'Vérifie ta connexion puis réessaie.' },
};

type Props = {
  visible: boolean;
  onClose: () => void;
};

export function VoiceTransactionSheet({ visible, onClose }: Props) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight, fontScale } = useWindowDimensions();
  const bottomPadding = Math.max(insets.bottom, spacing.sm) + spacing.md;
  const listeningRatio = Math.min(
    SHEET_MAX_LISTENING_RATIO,
    Math.max(
      SHEET_HEIGHT_RATIO,
      (SHEET_HANDLE_DRAG_ZONE_HEIGHT +
        LISTENING_CONTENT_HEIGHT +
        LISTENING_TEXT_HEIGHT * Math.max(0, fontScale - 1) +
        bottomPadding) /
        windowHeight,
    ),
  );
  /** Brouillon complet : plus de question, on montre le récapitulatif. */
  const [finished, setFinished] = useState(false);
  /** Pendant que l'app lit la question, le micro est coupé (sinon il s'entendrait). */
  const [speaking, setSpeaking] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<SimulatedAccount[]>([]);
  const [merchantNames, setMerchantNames] = useState<string[]>([]);
  /** Habitudes : catégorie de la dernière dépense chez chaque commerce. */
  const [memory, setMemory] = useState<VoiceMemory>(() => new Map());
  const [editing, setEditing] = useState(false);
  /** Phrase d'origine + réponses fusionnées. */
  const [conversation, setConversation] = useState('');
  const [accountOverride, setAccountOverride] = useState<VoiceAccountOverride | null>(null);
  const [question, setQuestion] = useState<VoiceQuestion | null>(null);
  const askedRef = useRef(new Set<VoiceQuestionField>());
  /** Discussion libre avec l'assistant (tout ce qui n'est pas une transaction). */
  const [chatMode, setChatMode] = useState(false);
  const [chat, setChat] = useState<VoiceChatTurn[]>([]);
  const chatRef = useRef<VoiceChatTurn[]>([]);
  const [thinkingReply, setThinkingReply] = useState(false);
  const [chatError, setChatError] = useState<VoiceCaptureErrorKind | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const cancelReplySpeechRef = useRef<(() => void) | null>(null);
  const handledRef = useRef(false);
  /** Brouillon complet lu à voix haute : on attend « oui » pour l'ajouter. */
  const [confirming, setConfirming] = useState(false);
  const confirmHandledRef = useRef(false);
  const lastReply = [...chat].reverse().find((turn) => turn.role === 'assistant')?.content ?? '';
  /**
   * Parler par-dessus l'assistant : le micro reste ouvert pendant qu'il lit sa réponse
   * (reconnaissance native seulement). L'écho de sa voix est filtré (lib/voiceEcho).
   */
  const [nativeSpeech] = useState(isNativeSpeechAvailable);
  const bargeIn = nativeSpeech && chatMode && speaking && !thinkingReply;
  const { status, errorKind, transcript, liveTranscript, level, silenceProgress, speechDetected, stop, retry } = useVoiceCapture(
    visible && (!finished || confirming) && (!speaking || bargeIn),
  );

  const resetConversation = useCallback(() => {
    setFinished(false);
    setSpeaking(false);
    setConversation('');
    setAccountOverride(null);
    setQuestion(null);
    setEditing(false);
    askedRef.current = new Set();
    handledRef.current = false;
    chatAbortRef.current?.abort();
    chatAbortRef.current = null;
    cancelReplySpeechRef.current?.();
    cancelReplySpeechRef.current = null;
    chatRef.current = [];
    setChat([]);
    setChatMode(false);
    setThinkingReply(false);
    setChatError(null);
    setConfirming(false);
  }, []);

  /** La personne coupe la voix pour parler tout de suite : voix arrêtée, micro rouvert. */
  const interruptSpeech = useCallback(() => {
    tapHaptic();
    cancelReplySpeechRef.current?.();
    cancelReplySpeechRef.current = null;
    stopSpeaking();
    setSpeaking(false);
  }, []);

  /** Envoie une phrase à l'assistant, affiche et lit sa réponse, puis le micro repart. */
  const sendChat = useCallback((text: string) => {
    const history = chatRef.current;
    chatRef.current = [...history, { role: 'user', content: text }];
    setChat(chatRef.current);
    setChatMode(true);
    setChatError(null);
    setSpeaking(true);
    setThinkingReply(true);

    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;
    void askVoiceAssistant(history, text, controller.signal)
      .then((reply) => {
        if (controller.signal.aborted) return;
        chatRef.current = [...chatRef.current, { role: 'assistant', content: reply }];
        setChat(chatRef.current);
        setThinkingReply(false);
        cancelReplySpeechRef.current = speakQuestion(reply, () => {
          cancelReplySpeechRef.current = null;
          setSpeaking(false);
        });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setThinkingReply(false);
        setChatError(error instanceof VoiceAssistantError ? error.kind : 'network');
      });
  }, []);

  // Comptes, catégories et commerces connus, chargés à l'ouverture (la feuille vit sous la barre d'onglets).
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void (async () => {
      try {
        await ensureDbReady();
        const [loadedCategories, loadedAccounts, transactions] = await Promise.all([
          loadBudgetCategoriesForPicker().catch(() => [] as Category[]),
          getSimulatedAccounts(),
          getTransactions(),
        ]);
        if (cancelled) return;
        const names = new Set<string>([...QUEBEC_DEMO_MERCHANT_NAMES, ...KNOWN_MERCHANT_NAMES]);
        for (const tx of transactions) {
          const label = tx.type === 'expense' ? tx.label.trim() : '';
          if (label) names.add(label);
        }
        setCategories(loadedCategories);
        setAccounts(loadedAccounts);
        setMerchantNames([...names]);
        setMemory(buildVoiceMemory(transactions));
      } catch {
        // Sans données, la dictée marche quand même ; il y aura juste plus de questions.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  const context = useMemo(
    () => ({ accounts, categories, merchants: merchantNames }),
    [accounts, categories, merchantNames],
  );

  // Chaque phrase entendue : on la fusionne, puis on pose la prochaine question ou on montre le brouillon.
  useEffect(() => {
    if (status !== 'ready') {
      handledRef.current = false;
      return;
    }
    if (handledRef.current || confirming) return;
    handledRef.current = true;

    // Pas de question en cours : transaction, ou discussion libre avec l'assistant.
    // En discussion, le début peut être l'écho de la réponse lue : on ne garde que la personne.
    const heard = !question && chatMode ? stripEcho(transcript, lastReply) : transcript;
    if (!heard) {
      retry();
      return;
    }
    if (!question) {
      const first = parseVoiceConversation(heard, context, null, memory);
      // En discussion, il faut montant ET commerce pour basculer vers une transaction.
      const isTransaction = chatMode
        ? first.amount !== null && Boolean(first.merchant)
        : first.amount !== null || Boolean(first.merchant);
      if (!isTransaction) {
        sendChat(heard);
        return;
      }
      // Une transaction dite pendant la discussion : on repasse en mode transaction.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (chatMode) setChatMode(false);
    }

    let text = conversation;
    let override = accountOverride;
    if (!question) text = heard;
    else if (question.field === 'account') override = accountFromAnswer(transcript, context) ?? override;
    else text = mergeVoiceAnswer(conversation, question.field, transcript);

    const draft = parseVoiceConversation(text, context, override, memory);
    const next = nextVoiceQuestion(draft, context, askedRef.current);
    if (next) {
      askedRef.current.add(next.field);
      setSpeaking(true);
    }
    setConversation(text);
    setAccountOverride(override);
    setQuestion(next);
    if (!next) setFinished(true);
  }, [accountOverride, chatMode, confirming, context, conversation, lastReply, memory, question, retry, sendChat, status, transcript]);

  // La personne parle par-dessus la réponse (mots qui ne viennent pas de l'écho) : on coupe la voix.
  useEffect(() => {
    if (!bargeIn || !isUserBargeIn(liveTranscript, lastReply)) return;
    cancelReplySpeechRef.current?.();
    cancelReplySpeechRef.current = null;
    stopSpeaking();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSpeaking(false);
  }, [bargeIn, lastReply, liveTranscript]);

  // Le moteur s'est arrêté sur l'écho seul pendant (ou juste après) la réponse : on réécoute.
  const wasSpeakingRef = useRef(false);
  useEffect(() => {
    const justFinished = wasSpeakingRef.current && !speaking;
    wasSpeakingRef.current = speaking;
    if (!chatMode || status !== 'error' || errorKind !== 'no-speech') return;
    if (bargeIn || justFinished) retry();
  }, [bargeIn, chatMode, errorKind, retry, speaking, status]);

  // Lire la question à voix haute, puis rouvrir le micro (le hook redémarre dès que `speaking` repasse à false).
  useEffect(() => {
    if (!question || finished) return;
    const cancel = speakQuestion(question.prompt, () => setSpeaking(false));
    return () => {
      cancel();
      setSpeaking(false);
    };
  }, [finished, question]);

  const parsed = useMemo(
    () => parseVoiceConversation(conversation, context, accountOverride, memory),
    [accountOverride, context, conversation, memory],
  );

  /** « Passer » : question suivante, ou le brouillon s'il n'y en a plus. */
  const handleSkip = useCallback(() => {
    tapHaptic();
    const next = nextVoiceQuestion(parsed, context, askedRef.current);
    if (next) {
      askedRef.current.add(next.field);
      setSpeaking(true);
      setQuestion(next);
    } else {
      setQuestion(null);
      setFinished(true);
    }
  }, [context, parsed]);
  const category = useMemo(
    () => categories.find((c) => c.id === parsed.categoryId) ?? null,
    [categories, parsed.categoryId],
  );
  const understood = parsed.amount !== null || Boolean(parsed.merchant);

  /** Ouvre le formulaire prérempli ; `autoSave` l'enregistre tout de suite (« oui » dit à voix haute). */
  const submitDraft = useCallback((autoSave: boolean) => {
    tapHaptic();
    const params: Record<string, string> = { type: parsed.type };
    if (autoSave) params.autoSave = '1';
    if (parsed.amount !== null) params.amount = String(parsed.amount);
    if (parsed.merchant) params.label = parsed.merchant;
    if (parsed.type === 'expense' && parsed.categoryId) params.categoryId = parsed.categoryId;
    if (parsed.accountId) params.accountId = parsed.accountId;
    resetConversation();
    onClose();
    router.push({ pathname: '/add-transaction', params });
  }, [onClose, parsed, resetConversation, router]);
  const handleConfirm = useCallback(() => submitDraft(false), [submitDraft]);

  // Brouillon complet : on le lit à voix haute et on demande « Je l'ajoute ? ».
  useEffect(() => {
    if (!finished || parsed.amount === null || !parsed.merchant) return;
    const where = parsed.type === 'income' ? `de ${parsed.merchant}` : `chez ${parsed.merchant}`;
    const details = [
      `${spokenAmount(parsed.amount)} ${where}`,
      parsed.type === 'expense' && category ? category.name : null,
      parsed.accountLabel ? `avec ${parsed.accountLabel}` : null,
    ].filter(Boolean);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setConfirming(true);
    setSpeaking(true);
    const cancel = speakQuestion(`${details.join(', ')}. Je l’ajoute ?`, () => setSpeaking(false));
    return cancel;
    // Une seule fois, quand le brouillon devient complet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  // Réponse à « Je l'ajoute ? » : oui → enregistré ; sinon on reste sur le récapitulatif.
  useEffect(() => {
    if (!confirming) return;
    if (status === 'error') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setConfirming(false);
      return;
    }
    if (status !== 'ready') {
      confirmHandledRef.current = false;
      return;
    }
    if (confirmHandledRef.current) return;
    confirmHandledRef.current = true;
    setConfirming(false);
    if (isVoiceYes(transcript)) submitDraft(true);
  }, [confirming, status, submitDraft, transcript]);

  /** « Redire » repart de zéro ; « Réessayer » après une erreur réécoute la même question. */
  const handleRetry = useCallback(() => {
    tapHaptic();
    if (chatError) {
      // Erreur de l'assistant : on rouvre simplement le micro.
      setChatError(null);
      setSpeaking(false);
      return;
    }
    if (finished) resetConversation();
    else retry();
  }, [chatError, finished, resetConversation, retry]);

  const handleClose = useCallback(() => {
    tapHaptic();
    resetConversation();
    onClose();
  }, [onClose, resetConversation]);

  const handle = (
    <View style={styles.handleBar}>
      <View style={[styles.handlePill, { backgroundColor: colors.borderStrong }]} />
      <Pressable accessibilityRole="button" accessibilityLabel="Fermer" hitSlop={14} onPress={handleClose} style={styles.close}>
        <AppIcon family="ionicons" name="close" size={22} color={colors.textMuted} />
      </Pressable>
    </View>
  );

  function renderListening() {
    const thinking = status === 'transcribing';
    const draftLine = question
      ? [
          parsed.amount !== null ? formatDisplayMoneyAbsoluteExact(parsed.amount) : null,
          parsed.merchant,
          parsed.accountLabel,
        ]
          .filter(Boolean)
          .join(' · ')
      : '';
    // Ce qui est dit s'écrit pendant que la personne parle (reconnaissance native).
    const live = status === 'listening' || thinking ? liveTranscript.trim() : '';
    const title = live && !question
      ? live
      : thinking
      ? 'Je comprends…'
      : question
        ? question.prompt
        : status === 'starting'
          ? 'Un instant…'
          : speechDetected
            ? 'Je t’écoute…'
            : 'Parle naturellement';
    const hint = live && question
      ? live
      : thinking
      ? 'Analyse de ce que tu viens de dire'
      : silenceProgress > 0
        ? 'Je termine…'
        : question
          ? question.hint
          : speechDetected
            ? 'Je m’arrête quand tu as fini'
            : `Par ex. ${EXAMPLE}`;
    return (
      <View style={styles.center}>
        {draftLine ? (
          <Text style={[styles.draftLine, { color: colors.textMuted }]} numberOfLines={1}>
            {draftLine}
          </Text>
        ) : null}
        <VoiceOrb mode={thinking ? 'thinking' : status === 'listening' ? 'listening' : 'idle'} level={level} silenceProgress={silenceProgress} />
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={3}>
          {title}
        </Text>
        <Text style={[styles.hint, { color: live && question ? colors.text : colors.textMuted }]} numberOfLines={2}>
          {hint}
        </Text>
        <View style={styles.pillRow}>
        {speaking && question ? renderInterruptButton() : null}
        {question && !thinking ? (
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Passer cette question"
            onPress={handleSkip}
            scaleTo={0.95}
            style={[styles.secondaryPill, { backgroundColor: colors.surfaceElevated }]}
          >
            <Text style={[styles.secondaryPillText, { color: colors.text }]}>Passer</Text>
          </PressScale>
        ) : null}
        {status === 'listening' ? (
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Terminer l’écoute"
            onPress={() => {
              tapHaptic();
              stop();
            }}
            scaleTo={0.92}
            style={styles.stopButtonPress}
          >
            <View style={[styles.stopButton, { backgroundColor: colors.text }]}>
              <View style={[styles.stopGlyph, { backgroundColor: colors.background }]} />
            </View>
          </PressScale>
        ) : null}
        </View>
      </View>
    );
  }

  /** Discussion : ta dernière phrase, la réponse de l'assistant, puis le micro qui repart. */
  function renderChat() {
    const lastUser = [...chat].reverse().find((turn) => turn.role === 'user')?.content ?? '';
    const listening = status === 'listening' && !speaking;
    const live = listening ? liveTranscript.trim() : '';
    const idle = status === 'error' || status === 'idle';
    return (
      <View style={styles.chat}>
        {live ? (
          <Text style={[styles.chatUser, { color: colors.text }]} numberOfLines={3}>
            {live}
          </Text>
        ) : lastUser ? (
          <Text style={[styles.chatUser, { color: colors.textMuted }]} numberOfLines={2}>
            {lastUser}
          </Text>
        ) : null}
        {thinkingReply ? (
          <VoiceOrb mode="thinking" level={0} silenceProgress={0} />
        ) : lastReply && !live ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Interrompre et parler"
            disabled={!speaking}
            onPress={interruptSpeech}
          >
            <Text style={[styles.chatReply, { color: colors.text }]} numberOfLines={9}>
              {lastReply}
            </Text>
          </Pressable>
        ) : null}
        {listening ? (
          <>
            <VoiceOrb mode="listening" level={level} silenceProgress={silenceProgress} />
            <PressScale
              accessibilityRole="button"
              accessibilityLabel="Terminer l’écoute"
              onPress={() => {
                tapHaptic();
                stop();
              }}
              scaleTo={0.92}
              style={styles.stopButtonPress}
            >
              <View style={[styles.stopButton, { backgroundColor: colors.text }]}>
                <View style={[styles.stopGlyph, { backgroundColor: colors.background }]} />
              </View>
            </PressScale>
          </>
        ) : speaking && !thinkingReply ? (
          renderInterruptButton()
        ) : idle && !thinkingReply && !speaking ? (
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Parler"
            onPress={() => {
              tapHaptic();
              retry();
            }}
            scaleTo={0.92}
            style={styles.stopButtonPress}
          >
            <View style={[styles.stopButton, { backgroundColor: colors.text }]}>
              <AppIcon family="ionicons" name="mic" size={24} color={colors.background} />
            </View>
          </PressScale>
        ) : null}
      </View>
    );
  }

  /** Pendant que l'app parle : un appui coupe la voix et rouvre le micro. */
  function renderInterruptButton() {
    return (
      <PressScale
        accessibilityRole="button"
        accessibilityLabel="Interrompre et parler"
        onPress={interruptSpeech}
        scaleTo={0.92}
        style={styles.stopButtonPress}
      >
        <View style={[styles.stopButton, { backgroundColor: colors.text }]}>
          <AppIcon family="ionicons" name="mic" size={24} color={colors.background} />
        </View>
      </PressScale>
    );
  }

  function renderError(kind: VoiceCaptureErrorKind) {
    const copy = ERROR_COPY[kind];
    return (
      <View style={styles.center}>
        <View style={[styles.errorIcon, { backgroundColor: colors.surfaceElevated }]}>
          <AppIcon family="ionicons" name={copy.icon} size={28} color={colors.text} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>{copy.title}</Text>
        <Text style={[styles.hint, { color: colors.textMuted }]} numberOfLines={2}>
          {copy.message}
        </Text>
        <PrimarySaveButton label="Réessayer" onPress={handleRetry} style={styles.fullWidth} />
      </View>
    );
  }

  function renderTranscript() {
    return editing ? (
      <TextInput
        value={conversation}
        onChangeText={setConversation}
        autoFocus
        onBlur={() => setEditing(false)}
        style={[styles.quoteInput, { color: colors.text, backgroundColor: colors.surfaceElevated }]}
        accessibilityLabel="Transcription — modifiable"
      />
    ) : (
      <Pressable accessibilityRole="button" accessibilityLabel="Modifier la transcription" onPress={() => setEditing(true)} hitSlop={6}>
        <Text style={[styles.quote, { color: colors.textMuted }]} numberOfLines={2}>
          « {conversation} »  <Text style={{ color: colors.textSecondary }}>Modifier</Text>
        </Text>
      </Pressable>
    );
  }

  function renderResult() {
    if (!understood) {
      return (
        <View style={styles.result}>
          <Text style={[styles.eyebrow, { color: colors.textMuted }]}>Je n’ai pas tout compris</Text>
          {renderTranscript()}
          <Text style={[styles.hint, styles.left, { color: colors.textMuted }]}>Il me faut au moins un montant ou un commerce.</Text>
          <View style={styles.actions}>
            <RetryButton onPress={handleRetry} />
            <PrimarySaveButton label="Remplir à la main" onPress={handleConfirm} style={styles.flex} />
          </View>
        </View>
      );
    }

    const chips: { key: string; label: string; icon?: React.ReactNode; missing?: boolean }[] = [
      { key: 'type', label: parsed.type === 'income' ? 'Revenu' : 'Dépense' },
    ];
    if (parsed.type === 'expense') {
      chips.push(
        category
          ? {
              key: 'category',
              label: category.name,
              icon: <BudgetCategoryIcon icon={category.icon} name={category.name} id={category.id} tint={colors.text} bare wellSize={16} glyphSize={13} />,
            }
          : { key: 'category', label: 'Catégorie', missing: true },
      );
    }
    chips.push(parsed.accountLabel ? { key: 'account', label: parsed.accountLabel } : { key: 'account', label: 'Compte', missing: true });

    return (
      <View style={styles.result}>
        <Text style={[styles.eyebrow, { color: colors.textMuted }]}>Voici ce que j’ai compris</Text>
        <Reveal>
          <Text style={[moneyAmountTypography({ tier: 'stat', fontSize: 34 }), { color: colors.text }]}>
            {parsed.amount !== null ? `${parsed.type === 'income' ? '+' : '−'}${formatDisplayMoneyAbsoluteExact(parsed.amount)}` : '— $'}
          </Text>
          <Text style={[styles.merchant, { color: parsed.merchant ? colors.text : colors.textMuted }]} numberOfLines={1}>
            {parsed.merchant ?? 'Commerce à préciser'}
          </Text>
        </Reveal>
        <Reveal index={1} style={styles.chips}>
          {chips.map((chip) => (
            <View
              key={chip.key}
              style={[
                styles.chip,
                chip.missing
                  ? { borderColor: colors.borderStrong, borderStyle: 'dashed', borderWidth: 1 }
                  : { backgroundColor: colors.surfaceElevated },
              ]}
            >
              {chip.missing ? <AppIcon family="ionicons" name="add" size={13} color={colors.textMuted} /> : chip.icon ?? null}
              <Text style={[styles.chipText, { color: chip.missing ? colors.textMuted : colors.text }]} numberOfLines={1}>
                {chip.label}
              </Text>
            </View>
          ))}
        </Reveal>
        {renderTranscript()}
        {confirming && status === 'listening' && !speaking ? (
          <Text style={[styles.hint, styles.left, { color: colors.text }]} numberOfLines={2}>
            {liveTranscript.trim() || 'Dis « oui » pour l’ajouter'}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <RetryButton onPress={handleRetry} />
          <PrimarySaveButton label="Ajouter" onPress={handleConfirm} style={styles.flex} />
        </View>
      </View>
    );
  }

  return (
    <BottomSheet
      visible={visible}
      onClose={handleClose}
      hideTitleRow
      handle={handle}
      heightRatio={
        finished
          ? Math.max(SHEET_RESULT_HEIGHT_RATIO, listeningRatio)
          : chatMode
            ? Math.max(SHEET_CHAT_HEIGHT_RATIO, listeningRatio)
            : listeningRatio
      }
      scrollable={false}
      sheetStyle={styles.sheet}
      scrollContentContainerStyle={{
        paddingHorizontal: spacing.lg,
        paddingBottom: bottomPadding,
        flex: 1,
        minHeight: SHEET_HANDLE_DRAG_ZONE_HEIGHT,
      }}
    >
      <View style={styles.body}>
        {finished
          ? renderResult()
          : chatError
            ? renderError(chatError)
            : status === 'error' && errorKind && !(chatMode && errorKind === 'no-speech')
              ? renderError(errorKind)
              : chatMode
                ? renderChat()
                : renderListening()}
      </View>
    </BottomSheet>
  );
}

/** Round « Redire » mic button next to the primary action. */
function RetryButton({ onPress }: { onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <PressScale
      accessibilityRole="button"
      accessibilityLabel="Redire"
      onPress={onPress}
      scaleTo={0.92}
      style={[styles.retry, { backgroundColor: colors.surfaceElevated }]}
    >
      <AppIcon family="ionicons" name="mic" size={20} color={colors.text} />
    </PressScale>
  );
}

const styles = StyleSheet.create({
  sheet: { paddingBottom: 0 },
  handleBar: { alignSelf: 'stretch', width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  handlePill: { width: 36, height: 4, borderRadius: 2 },
  close: { position: 'absolute', right: spacing.lg, top: '50%', marginTop: -11 },
  body: { flex: 1, minHeight: 0, justifyContent: 'center' },
  center: { alignItems: 'center', gap: spacing.sm },
  title: { ...jakartaBoldText, fontSize: 22, lineHeight: 28, textAlign: 'center', marginTop: spacing.md },
  hint: { ...jakartaMediumText, fontSize: 13.5, lineHeight: 19, textAlign: 'center', paddingHorizontal: spacing.md },
  left: { textAlign: 'left', paddingHorizontal: 0 },
  secondaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 16,
    borderRadius: 19,
    marginTop: spacing.sm,
  },
  pillRow: { flexDirection: 'row', gap: spacing.sm },
  draftLine: { ...jakartaSemiboldText, fontSize: 13, marginBottom: spacing.xs },
  secondaryPillText: { ...jakartaSemiboldText, fontSize: 13.5 },
  stopGlyph: { width: 16, height: 16, borderRadius: 4 },
  stopButtonPress: { marginTop: spacing.md },
  stopButton: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  errorIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
  fullWidth: { alignSelf: 'stretch', marginTop: spacing.md },

  result: { gap: spacing.md },
  chat: { alignItems: 'center', gap: spacing.md },
  chatUser: { ...jakartaMediumText, fontSize: 15, lineHeight: 21, textAlign: 'center' },
  chatReply: { ...jakartaSemiboldText, fontSize: 19, lineHeight: 27, textAlign: 'center' },
  eyebrow: { ...jakartaSemiboldText, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase' },
  merchant: { ...jakartaSemiboldText, fontSize: 17, marginTop: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 30, paddingHorizontal: 11, borderRadius: 15, maxWidth: '100%' },
  chipText: { ...jakartaSemiboldText, fontSize: 12.5, flexShrink: 1 },
  quote: { ...jakartaMediumText, fontSize: 13, lineHeight: 18, fontStyle: 'italic' },
  quoteInput: { ...jakartaMediumText, fontSize: 14, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  retry: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
});
