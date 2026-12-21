/**
 * Assistant — discussion avec l'assistant, à la voix ou au clavier.
 *
 * - À l'ouverture, le micro écoute : ce que tu dis s'écrit en direct, puis part dans la
 *   discussion. L'assistant répond par écrit et à voix haute, puis le micro repart.
 * - Une phrase avec un montant ou un commerce devient un brouillon de transaction : questions
 *   naturelles s'il manque quelque chose, puis « Je l'ajoute ? » (oui à la voix ou bouton).
 * - Le reste est une discussion libre avec la mémoire de la conversation et tes données.
 * - Champ texte pour écrire, et pièce jointe (photo) envoyée à l'assistant.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  AppState,
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  Share,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BudgetCategoryIcon } from '@/components/budget/BudgetCategoryIcon';
import { AppIcon } from '@/components/icons/AppIcon';
import { PressScale } from '@/components/kit/motion';
import { showToast } from '@/components/kit/Toast';
import { PrimarySaveButton } from '@/components/PrimarySaveButton';
import { VoiceOrb } from '@/components/voice/VoiceOrb';
import {
  PAGE_PADDING_HORIZONTAL,
  jakartaBoldText,
  jakartaMediumText,
  jakartaSemiboldText,
  moneyAmountTypography,
  spacing,
} from '@/constants/theme';
import { useVoiceCapture } from '@/hooks/useVoiceCapture';
import { askVoiceAssistant, VoiceAssistantError, type VoiceChatTurn } from '@/lib/ai/voiceAssistant';
import { loadBudgetCategoriesForPicker } from '@/lib/budgetCategories';
import { getSimulatedAccounts, getTransactions } from '@/lib/db';
import { formatDisplayMoneyAbsoluteExact } from '@/lib/formatDisplayMoney';
import { withAlpha } from '@/components/kit';
import { tapHaptic } from '@/lib/haptics';
import { ensureDbReady } from '@/lib/init';
import { KNOWN_MERCHANT_NAMES, QUEBEC_DEMO_MERCHANT_NAMES } from '@/lib/merchantLogo';
import type { ParsedSpokenTransaction } from '@/lib/parseSpokenTransaction';
import { speakQuestion, stopSpeaking } from '@/lib/speakQuestion';
import { useAppTheme } from '@/lib/themeContext';
import {
  accountFromAnswer,
  buildVoiceMemory,
  isVoiceYes,
  mergeVoiceAnswer,
  nextVoiceQuestion,
  parseVoiceConversation,
  spokenAmount,
  type VoiceAccountOverride,
  type VoiceMemory,
  type VoiceQuestionField,
} from '@/lib/voiceFollowUp';
import type { Category, SimulatedAccount } from '@/types';

type Message = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  imageUri?: string;
  /** Brouillon de transaction affiché en carte sous le texte de l'assistant. */
  draft?: ParsedSpokenTransaction;
};

type Attachment = { uri: string; base64: string; mediaType: string };

/** Transaction en cours de dictée : phrase fusionnée, question posée, champs déjà demandés. */
type TxFlow = {
  conversation: string;
  override: VoiceAccountOverride | null;
  asked: Set<VoiceQuestionField>;
  field: VoiceQuestionField | null;
};

const GREETING =
  'Salut ! Je peux ajouter une dépense, chercher une transaction, créer une catégorie ou un compte, ou répondre à tes questions sur ton budget.';

/**
 * Hauteur du clavier, retenue d'une ouverture à l'autre. Android est en mode « pan » : si le champ
 * est déjà au-dessus du clavier quand il s'ouvre, l'écran ne glisse pas. On réserve donc la place
 * dès le toucher du champ, puis on corrige avec la vraie hauteur.
 */
let rememberedKeyboardHeight = 0;

let messageSeq = 0;
const nextId = () => `m${Date.now()}-${(messageSeq += 1)}`;

/** « oui / non » seuls ne sont pas des transactions même s'ils contiennent un chiffre. */
function looksLikeTransaction(draft: ParsedSpokenTransaction): boolean {
  return draft.amount !== null || Boolean(draft.merchant);
}

export function AssistantChatScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();

  const [messages, setMessages] = useState<Message[]>([{ id: 'hello', role: 'assistant', text: GREETING }]);
  const messagesRef = useRef(messages);
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  /** Discussion vocale en cours. On arrive en mode écrit : le micro ne s'ouvre que sur demande. */
  const [voiceOn, setVoiceOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [focused, setFocused] = useState(true);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  /** Place réservée au toucher du champ : retirée si le clavier ne s'ouvre finalement pas. */
  const reserveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Message en cours de lecture via le bouton play (pas la lecture automatique). */
  const [playingId, setPlayingId] = useState<string | null>(null);
  const { height: windowHeight } = useWindowDimensions();

  const flowRef = useRef<TxFlow | null>(null);
  /** Brouillon complet en attente de « oui ». */
  const pendingDraftRef = useRef<ParsedSpokenTransaction | null>(null);
  const cancelSpeechRef = useRef<(() => void) | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<SimulatedAccount[]>([]);
  const [merchantNames, setMerchantNames] = useState<string[]>([]);
  const [memory, setMemory] = useState<VoiceMemory>(() => new Map());

  // App en arrière-plan : plus de micro, plus de voix, et la réponse en cours est abandonnée.
  const [appActive, setAppActive] = useState(
    // Au lancement Android peut répondre « unknown » : seul un vrai arrière-plan coupe le micro.
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  );
  const appActiveRef = useRef(appActive);
  useEffect(() => {
    // Android signale « arrière-plan » une fraction de seconde pour un rien (vérification de
    // permission, panneau système). On ne coupe que si l'app reste vraiment partie.
    let leaveTimer: ReturnType<typeof setTimeout> | null = null;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        if (leaveTimer) clearTimeout(leaveTimer);
        leaveTimer = null;
        if (!appActiveRef.current) {
          appActiveRef.current = true;
          setAppActive(true);
        }
        return;
      }
      if (state !== 'background' || leaveTimer) return;
      leaveTimer = setTimeout(() => {
        leaveTimer = null;
        if (AppState.currentState === 'active') return;
        leaveApp();
      }, 1_000);
    });
    const leaveApp = () => {
      appActiveRef.current = false;
      setAppActive(false);
      abortRef.current?.abort();
      abortRef.current = null;
      cancelSpeechRef.current?.();
      cancelSpeechRef.current = null;
      stopSpeaking();
      setSpeaking(false);
      setThinking(false);
    };
    return () => {
      if (leaveTimer) clearTimeout(leaveTimer);
      subscription.remove();
    };
  }, []);

  const micWanted = focused && appActive && voiceOn && !speaking && !thinking;
  // Diagnostic : pourquoi le micro est fermé, visible dans Metro.
  useEffect(() => {
    console.log(
      `[Voice] micro ${micWanted ? 'voulu' : 'fermé'} (écran ${focused ? 'oui' : 'non'}, app ${appActive ? 'active' : 'arrière-plan'}, voix ${voiceOn ? 'oui' : 'non'}, parle ${speaking ? 'oui' : 'non'}, réfléchit ${thinking ? 'oui' : 'non'})`,
    );
  }, [appActive, focused, micWanted, speaking, thinking, voiceOn]);
  const capture = useVoiceCapture(micWanted);
  const { status, errorKind, transcript, liveTranscript, level, stop, retry, speechDetected } = capture;

  // L'écran passe derrière (formulaire ouvert) : on coupe le micro et la voix.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      // Revenu sur l'écran : l'état de l'app est relu, au cas où un changement aurait été manqué.
      appActiveRef.current = true;
      setAppActive(true);
      return () => {
        setFocused(false);
        cancelSpeechRef.current?.();
        stopSpeaking();
      };
    }, []),
  );

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (event) => {
      rememberedKeyboardHeight = event.endCoordinates.height;
      setKeyboardHeight(event.endCoordinates.height);
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setKeyboardHeight(0),
    );
    return () => {
      show.remove();
      hide.remove();
      if (reserveTimerRef.current) clearTimeout(reserveTimerRef.current);
    };
  }, []);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      cancelSpeechRef.current?.();
      stopSpeaking();
    },
    [],
  );

  // Comptes, catégories, commerces et habitudes, pour comprendre les transactions dites.
  useEffect(() => {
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
        // Sans données, la discussion marche quand même.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const context = useMemo(
    () => ({ accounts, categories, merchants: merchantNames }),
    [accounts, categories, merchantNames],
  );

  const pushMessage = useCallback((message: Omit<Message, 'id'>) => {
    messagesRef.current = [...messagesRef.current, { ...message, id: nextId() }];
    setMessages(messagesRef.current);
  }, []);

  /** Réponse de l'assistant : écrite, et lue à voix haute si la voix est active. */
  const say = useCallback(
    (text: string, draft?: ParsedSpokenTransaction) => {
      pushMessage({ role: 'assistant', text, draft });
      if (!voiceOn || !appActiveRef.current) return;
      setSpeaking(true);
      cancelSpeechRef.current = speakQuestion(text, () => {
        cancelSpeechRef.current = null;
        setSpeaking(false);
      });
    },
    [pushMessage, voiceOn],
  );

  const submitDraft = useCallback(
    (draft: ParsedSpokenTransaction, autoSave: boolean) => {
      tapHaptic();
      pendingDraftRef.current = null;
      flowRef.current = null;
      const params: Record<string, string> = { type: draft.type };
      if (autoSave) params.autoSave = '1';
      if (draft.amount !== null) params.amount = String(draft.amount);
      if (draft.merchant) params.label = draft.merchant;
      if (draft.type === 'expense' && draft.categoryId) params.categoryId = draft.categoryId;
      if (draft.accountId) params.accountId = draft.accountId;
      if (autoSave) pushMessage({ role: 'assistant', text: 'C’est noté, je l’ajoute.' });
      router.push({ pathname: '/add-transaction', params });
    },
    [pushMessage, router],
  );

  /** Brouillon complet : on le montre en carte et on demande « Je l'ajoute ? ». */
  const proposeDraft = useCallback(
    (draft: ParsedSpokenTransaction) => {
      flowRef.current = null;
      pendingDraftRef.current = draft;
      const category = categories.find((item) => item.id === draft.categoryId);
      const where = draft.merchant ? (draft.type === 'income' ? `de ${draft.merchant}` : `chez ${draft.merchant}`) : '';
      const details = [
        draft.amount !== null ? `${spokenAmount(draft.amount)} ${where}`.trim() : where,
        draft.type === 'expense' && category ? category.name : null,
        draft.accountLabel ? `avec ${draft.accountLabel}` : null,
      ].filter(Boolean);
      say(`${details.join(', ')}. Je l’ajoute ?`, draft);
    },
    [categories, say],
  );

  /** Fait avancer la dictée d'une transaction avec une nouvelle phrase. */
  const advanceTransaction = useCallback(
    (flow: TxFlow, heard: string) => {
      let text = flow.conversation;
      let override = flow.override;
      if (!flow.field) text = heard;
      else if (flow.field === 'account') override = accountFromAnswer(heard, context) ?? override;
      else text = mergeVoiceAnswer(flow.conversation, flow.field, heard);

      const draft = parseVoiceConversation(text, context, override, memory);
      const next = nextVoiceQuestion(draft, context, flow.asked);
      if (next) {
        flow.asked.add(next.field);
        flowRef.current = { conversation: text, override, asked: flow.asked, field: next.field };
        say(next.prompt);
        return;
      }
      proposeDraft(draft);
    },
    [context, memory, proposeDraft, say],
  );

  /** Discussion libre avec l'assistant. */
  const chatWithAssistant = useCallback(
    (text: string, image?: Attachment) => {
      const history: VoiceChatTurn[] = messagesRef.current
        .filter((message) => message.id !== 'hello' && message.text)
        .slice(0, -1)
        .map((message) => ({ role: message.role, content: message.text }));
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setThinking(true);
      void askVoiceAssistant(
        history,
        text,
        controller.signal,
        image ? { base64: image.base64, mediaType: image.mediaType } : undefined,
        // L'assistant peut ouvrir un écran (outil open_screen).
        (to) => router.push(to as never),
      )
        .then((reply) => {
          if (controller.signal.aborted) return;
          setThinking(false);
          say(reply);
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setThinking(false);
          const kind = error instanceof VoiceAssistantError ? error.kind : 'network';
          say(
            kind === 'quota'
              ? 'Mes crédits Gemini sont épuisés. Recharge-les dans Google AI Studio et on continue.'
              : kind === 'no-api-key'
                ? 'Il me manque une clé Gemini pour te répondre. Ajoute-la dans les réglages IA.'
                : 'Je n’arrive pas à répondre pour l’instant. Vérifie ta connexion et redemande-moi.',
          );
        });
    },
    [router, say],
  );

  /** Tout ce que la personne envoie, dit ou écrit, passe par ici. */
  const handleUser = useCallback(
    (raw: string, image?: Attachment) => {
      const text = raw.trim();
      if (!text && !image) return;
      pushMessage({ role: 'user', text, imageUri: image?.uri });

      // Réponse à « Je l'ajoute ? ».
      const pending = pendingDraftRef.current;
      if (pending && !image) {
        if (isVoiceYes(text)) {
          submitDraft(pending, true);
          return;
        }
        pendingDraftRef.current = null;
        const correction = parseVoiceConversation(text, context, null, memory);
        if (!looksLikeTransaction(correction)) {
          say('Pas de problème, je ne l’ajoute pas.');
          return;
        }
      }

      // Réponse à une question de la dictée en cours.
      const flow = flowRef.current;
      if (flow && flow.field && !image) {
        advanceTransaction(flow, text);
        return;
      }

      if (!image) {
        const draft = parseVoiceConversation(text, context, null, memory);
        if (looksLikeTransaction(draft)) {
          advanceTransaction({ conversation: '', override: null, asked: new Set(), field: null }, text);
          return;
        }
      }
      chatWithAssistant(text, image);
    },
    [advanceTransaction, chatWithAssistant, context, memory, pushMessage, say, submitDraft],
  );

  // Phrase dite au micro → dans la discussion.
  const handledRef = useRef(false);
  useEffect(() => {
    if (status !== 'ready') {
      handledRef.current = false;
      return;
    }
    if (handledRef.current) return;
    handledRef.current = true;
    handleUser(transcript);
    // La réponse relance le micro quand elle a fini d'être lue. Sans voix (texte seul) : on réécoute.
    if (!voiceOn) return;
    const timer = setTimeout(() => {
      if (!cancelSpeechRef.current) retry();
    }, 50);
    return () => clearTimeout(timer);
  }, [handleUser, retry, status, transcript, voiceOn]);

  // Rien entendu (silence) : on réécoute tout seul tant que la voix est active.
  useEffect(() => {
    if (!voiceOn || status !== 'error' || errorKind !== 'no-speech' || speaking || thinking) return;
    const timer = setTimeout(retry, 300);
    return () => clearTimeout(timer);
  }, [errorKind, retry, speaking, status, thinking, voiceOn]);

  // Nouveau message : on descend en bas de la discussion.
  useEffect(() => {
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(timer);
  }, [messages.length, liveTranscript, thinking, keyboardHeight]);

  const interrupt = useCallback(() => {
    tapHaptic();
    setPlayingId(null);
    cancelSpeechRef.current?.();
    cancelSpeechRef.current = null;
    stopSpeaking();
    setSpeaking(false);
  }, []);

  const copyMessage = useCallback((text: string) => {
    tapHaptic();
    try {
      // Presse-papiers intégré de React Native (pas de module natif à ajouter au build).
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const clipboard = require('react-native').Clipboard as { setString: (value: string) => void } | undefined;
      if (!clipboard) throw new Error('clipboard');
      clipboard.setString(text);
      showToast({ title: 'Copié', icon: 'copy-outline' });
    } catch {
      void Share.share({ message: text });
    }
  }, []);

  const togglePlay = useCallback(
    (message: Message) => {
      tapHaptic();
      cancelSpeechRef.current?.();
      cancelSpeechRef.current = null;
      stopSpeaking();
      if (playingId === message.id) {
        setPlayingId(null);
        setSpeaking(false);
        return;
      }
      setPlayingId(message.id);
      setSpeaking(true);
      cancelSpeechRef.current = speakQuestion(message.text, () => {
        cancelSpeechRef.current = null;
        setPlayingId(null);
        setSpeaking(false);
      });
    },
    [playingId],
  );

  const resetChat = useCallback(() => {
    tapHaptic();
    abortRef.current?.abort();
    cancelSpeechRef.current?.();
    cancelSpeechRef.current = null;
    stopSpeaking();
    setSpeaking(false);
    setThinking(false);
    flowRef.current = null;
    pendingDraftRef.current = null;
    messagesRef.current = [{ id: 'hello', role: 'assistant', text: GREETING }];
    setMessages(messagesRef.current);
  }, []);

  const send = useCallback(() => {
    tapHaptic();
    const text = input;
    const image = attachment ?? undefined;
    setInput('');
    setAttachment(null);
    if (speaking) interrupt();
    handleUser(text, image);
  }, [attachment, handleUser, input, interrupt, speaking]);

  const pickAttachment = useCallback(async () => {
    tapHaptic();
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) return;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.6,
        base64: true,
        allowsEditing: false,
      });
      const asset = result.canceled ? null : result.assets[0];
      if (!asset?.base64) return;
      setAttachment({ uri: asset.uri, base64: asset.base64, mediaType: asset.mimeType ?? 'image/jpeg' });
    } catch {
      // Galerie indisponible : rien à joindre.
    }
  }, []);

  const toggleVoice = useCallback(() => {
    tapHaptic();
    if (speaking) {
      interrupt();
      return;
    }
    if (!voiceOn) {
      Keyboard.dismiss();
      setVoiceOn(true);
      return;
    }
    // Il t'entend déjà : un toucher envoie la phrase sans attendre le silence.
    if (status === 'listening') {
      if (speechDetected) stop();
      return;
    }
    // Micro qui s'ouvre ou phrase en transcription : rien à faire, ça suit son cours.
    if (status === 'starting' || status === 'transcribing') return;
    retry();
  }, [interrupt, retry, speaking, speechDetected, status, stop, voiceOn]);

  /** Fin de la discussion vocale : micro fermé, lecture coupée. Les réponses restent écrites. */
  const endVoice = useCallback(() => {
    cancelSpeechRef.current?.();
    cancelSpeechRef.current = null;
    stopSpeaking();
    setSpeaking(false);
    setPlayingId(null);
    stop();
    setVoiceOn(false);
  }, [stop]);

  const listening = voiceOn && status === 'listening' && !speaking && !thinking;
  const transcribing = voiceOn && status === 'transcribing' && !speaking && !thinking;
  // Silence ou bruit : le micro repart tout seul en une fraction de seconde. Ces redémarrages
  // ne doivent rien changer à l'écran (avant, l'état clignotait entre écoute et pause).
  const autoRestart =
    voiceOn && !speaking && !thinking && (status === 'starting' || (status === 'error' && errorKind === 'no-speech'));
  const paused = voiceOn && !speaking && !thinking && status === 'error' && errorKind !== 'no-speech';
  const waiting = listening || autoRestart;
  const heard = listening && speechDetected;

  // Petit tic quand le micro s'ouvre : tu sais que c'est ton tour sans regarder l'écran.
  const wasListeningRef = useRef(false);
  useEffect(() => {
    if (waiting && !wasListeningRef.current) tapHaptic();
    wasListeningRef.current = waiting;
  }, [waiting]);
  const canSend = Boolean(input.trim() || attachment);
  const live = listening ? liveTranscript.trim() : '';

  const voiceHint = !voiceOn
    ? null
    : speaking
      ? 'Touche le micro pour me couper'
      : thinking
        ? 'Je réfléchis…'
        : transcribing
          ? 'Je t’ai entendu, je transcris…'
          : waiting
              ? live
                ? 'Touche le micro quand tu as fini'
                : heard
                  ? 'Je t’entends…'
                  : 'À toi, je t’écoute…'
          : paused
            ? errorKind === 'permission'
              ? 'Autorise le micro pour parler'
              : 'Touche le micro pour parler'
            : null;

  function renderDraft(draft: ParsedSpokenTransaction) {
    const category = categories.find((item) => item.id === draft.categoryId) ?? null;
    const chips: { key: string; label: string; icon?: React.ReactNode }[] = [
      { key: 'type', label: draft.type === 'income' ? 'Revenu' : 'Dépense' },
    ];
    if (draft.type === 'expense' && category) {
      chips.push({
        key: 'category',
        label: category.name,
        icon: (
          <BudgetCategoryIcon
            icon={category.icon}
            name={category.name}
            id={category.id}
            tint={colors.text}
            bare
            wellSize={16}
            glyphSize={13}
          />
        ),
      });
    }
    if (draft.accountLabel) chips.push({ key: 'account', label: draft.accountLabel });
    return (
      <View style={[styles.draftCard, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
        {draft.amount !== null ? (
          <Text style={[styles.draftAmount, { color: colors.text }]} numberOfLines={1}>
            {`${draft.type === 'income' ? '+' : '−'}${formatDisplayMoneyAbsoluteExact(draft.amount)}`}
          </Text>
        ) : null}
        {draft.merchant ? (
          <Text style={[styles.draftMerchant, { color: colors.text }]} numberOfLines={1}>
            {draft.merchant}
          </Text>
        ) : null}
        <View style={styles.chips}>
          {chips.map((chip) => (
            <View key={chip.key} style={[styles.chip, { backgroundColor: colors.surfaceElevated }]}>
              {chip.icon}
              <Text style={[styles.chipText, { color: colors.text }]} numberOfLines={1}>
                {chip.label}
              </Text>
            </View>
          ))}
        </View>
        <View style={styles.draftActions}>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Modifier dans le formulaire"
            onPress={() => submitDraft(draft, false)}
            scaleTo={0.95}
            style={[styles.secondaryPill, { backgroundColor: colors.surfaceElevated }]}
          >
            <Text style={[styles.secondaryPillText, { color: colors.text }]}>Modifier</Text>
          </PressScale>
          <PrimarySaveButton label="Ajouter" onPress={() => submitDraft(draft, true)} style={styles.flex} />
        </View>
      </View>
    );
  }

  const bottomGap = keyboardHeight > 0 ? keyboardHeight + spacing.xs : Math.max(insets.bottom, spacing.sm) + spacing.sm;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      {/* En-tête compact : retour, avatar de l'assistant avec son état en direct, nouvelle discussion. */}
      <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
        <PressScale accessibilityRole="button" accessibilityLabel="Retour" onPress={() => router.back()} scaleTo={0.92}>
          <View style={[styles.headerButton, { backgroundColor: colors.surfaceElevated }]}>
            <AppIcon family="ionicons" name="chevron-back" size={20} color={colors.text} />
          </View>
        </PressScale>
        <View style={styles.headerIdentity}>
          <View style={styles.avatar}>
            <LinearGradient
              colors={['rgba(70, 150, 255, 0.9)', 'rgba(120, 90, 255, 0.75)']}
              start={{ x: 0.1, y: 0 }}
              end={{ x: 0.9, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <AppIcon family="ionicons" name="sparkles" size={16} color="#FFFFFF" />
          </View>
          <View style={styles.headerCopy}>
            <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
              Assistant
            </Text>
            <Text style={[styles.headerStatus, { color: colors.textMuted }]} numberOfLines={1}>
              {speaking
                ? 'Parle…'
                : thinking
                  ? 'Réfléchit…'
                  : waiting || transcribing
                    ? 'À l’écoute'
                    : voiceOn
                      ? 'En pause'
                      : 'Prêt'}
            </Text>
          </View>
        </View>
        <PressScale accessibilityRole="button" accessibilityLabel="Nouvelle discussion" onPress={resetChat} scaleTo={0.92}>
          <View style={[styles.headerButton, { backgroundColor: colors.surfaceElevated }]}>
            <AppIcon family="ionicons" name="create-outline" size={19} color={colors.text} />
          </View>
        </PressScale>
      </View>

      <View style={styles.flex}>
      <ScrollView
        ref={scrollRef}
        style={styles.flex}
        contentContainerStyle={styles.thread}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {messages.map((message) =>
          message.role === 'user' ? (
            <View key={message.id} style={styles.userRow}>
              <View style={[styles.userBubble, { backgroundColor: withAlpha(colors.text, 0.13) }]}>
                {message.imageUri ? <Image source={{ uri: message.imageUri }} style={styles.userImage} /> : null}
                {message.text ? (
                  <Text style={[styles.userText, { color: colors.text }]}>{message.text}</Text>
                ) : null}
              </View>
            </View>
          ) : (
            <View key={message.id} style={styles.assistantRow}>
              {/* L'assistant parle en texte libre ; seuls tes messages sont en bulles. */}
              <Text style={[styles.assistantText, { color: colors.text }]}>{message.text}</Text>
              {message.id !== 'hello' ? (
                <View style={styles.messageActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Copier le message"
                    hitSlop={10}
                    onPress={() => copyMessage(message.text)}
                    style={({ pressed }) => [styles.messageAction, pressed && styles.pressed]}
                  >
                    <AppIcon family="ionicons" name="copy-outline" size={17} color={colors.textMuted} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={playingId === message.id ? 'Arrêter la lecture' : 'Écouter le message'}
                    hitSlop={10}
                    onPress={() => togglePlay(message)}
                    style={({ pressed }) => [styles.messageAction, pressed && styles.pressed]}
                  >
                    <AppIcon
                      family="ionicons"
                      name={playingId === message.id ? 'stop-outline' : 'play-outline'}
                      size={18}
                      color={playingId === message.id ? colors.text : colors.textMuted}
                    />
                  </Pressable>
                </View>
              ) : null}
              {message.draft ? renderDraft(message.draft) : null}
            </View>
          ),
        )}
        {thinking ? (
          <View style={styles.assistantRow}>
            <VoiceOrb mode="thinking" level={0} silenceProgress={0} />
          </View>
        ) : null}
      </ScrollView>
        {/* Fondu doux aux bords : le texte ne se coupe pas net sous l'en-tête ni sur le champ. */}
        <LinearGradient
          pointerEvents="none"
          colors={[colors.background, withAlpha(colors.background, 0)]}
          style={[styles.edgeFade, styles.edgeFadeTop]}
        />
        <LinearGradient
          pointerEvents="none"
          colors={[withAlpha(colors.background, 0), colors.background]}
          style={[styles.edgeFade, styles.edgeFadeBottom]}
        />
      </View>

      <View style={[styles.composerWrap, { paddingBottom: bottomGap }]}>
        {/* Ce que tu dis s'écrit ici, au-dessus de l'onde, tant que la phrase n'est pas finie. */}
        {live && keyboardHeight === 0 ? (
          <Text style={[styles.liveText, { color: colors.text }]} numberOfLines={5}>
            {live}
          </Text>
        ) : null}
        {(voiceHint || waiting) && keyboardHeight === 0 ? (
          <View style={styles.voiceStatus}>
            {waiting || transcribing ? (
              <VoiceOrb mode="listening" level={listening ? level : 0} silenceProgress={0} />
            ) : null}
            {voiceHint ? (
              <Text style={[styles.voiceHint, { color: listening ? colors.text : colors.textMuted }]} numberOfLines={2}>
                {voiceHint}
              </Text>
            ) : null}
            {voiceOn ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Terminer la discussion vocale"
                hitSlop={8}
                onPress={() => {
                  tapHaptic();
                  endVoice();
                }}
                style={[styles.endVoice, { backgroundColor: colors.surfaceElevated }]}
              >
                <AppIcon family="ionicons" name="close" size={15} color={colors.text} />
                <Text style={[styles.endVoiceText, { color: colors.text }]}>Terminer</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {attachment ? (
          <View style={styles.attachmentRow}>
            <Image source={{ uri: attachment.uri }} style={styles.attachmentThumb} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retirer la pièce jointe"
              hitSlop={10}
              onPress={() => setAttachment(null)}
              style={[styles.attachmentRemove, { backgroundColor: colors.surfaceElevated }]}
            >
              <AppIcon family="ionicons" name="close" size={14} color={colors.text} />
            </Pressable>
          </View>
        ) : null}
        <View style={styles.composer}>
          <PressScale
            accessibilityRole="button"
            accessibilityLabel="Joindre une photo"
            onPress={() => void pickAttachment()}
            scaleTo={0.92}
          >
            <View style={[styles.roundButton, { backgroundColor: colors.surfaceElevated }]}>
              <AppIcon family="ionicons" name="add" size={22} color={colors.text} />
            </View>
          </PressScale>
          <View style={[styles.inputPill, { backgroundColor: colors.surfaceElevated }]}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Écris à l’assistant"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.text }]}
              multiline
              onPressIn={() => {
                // Réserve la place avant que le clavier s'ouvre (voir rememberedKeyboardHeight).
                // Un peu plus haut que la dernière fois (barre d'outils du clavier) : si le champ est
                // déjà au-dessus, Android ne fait pas glisser tout l'écran sous la barre d'état.
                if (keyboardHeight === 0) {
                  setKeyboardHeight(
                    rememberedKeyboardHeight
                      ? rememberedKeyboardHeight + 56
                      : Math.round(windowHeight * 0.5),
                  );
                }
                if (reserveTimerRef.current) clearTimeout(reserveTimerRef.current);
                reserveTimerRef.current = setTimeout(() => {
                  if (!Keyboard.isVisible()) setKeyboardHeight(0);
                }, 900);
              }}
              onFocus={() => {
                // Tu écris : la discussion passe en mode écrit, sans réponse à voix haute.
                if (voiceOn) endVoice();
              }}
              onBlur={() => {
                if (!Keyboard.isVisible()) setKeyboardHeight(0);
              }}
            />
          </View>
          {canSend ? (
            <PressScale accessibilityRole="button" accessibilityLabel="Envoyer" onPress={send} scaleTo={0.92}>
              <View style={[styles.roundButton, { backgroundColor: colors.text }]}>
                <AppIcon family="ionicons" name="arrow-up" size={20} color={colors.background} />
              </View>
            </PressScale>
          ) : (
            <PressScale
              accessibilityRole="button"
              accessibilityLabel={
                speaking
                  ? 'Interrompre et parler'
                  : voiceOn
                    ? heard
                      ? 'Envoyer ce que j’ai dit'
                      : 'Parler'
                    : 'Démarrer une discussion vocale'
              }
              // Mode écrit : démarre la discussion vocale. En vocal : parler, ou envoyer tout de suite.
              onPress={toggleVoice}
              scaleTo={0.92}
            >
              <View style={[styles.roundButton, { backgroundColor: colors.text }]}>
                {voiceOn ? (
                  <AppIcon family="ionicons" name="mic" size={20} color={colors.background} />
                ) : (
                  <AppIcon family="material-community" name="waveform" size={22} color={colors.background} />
                )}
              </View>
            </PressScale>
          )}
        </View>
      </View>
    </View>
  );
}

const ROUND = 44;

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: PAGE_PADDING_HORIZONTAL,
    paddingBottom: spacing.sm,
  },
  headerButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  headerIdentity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: { flexShrink: 1, minWidth: 0 },
  headerTitle: { ...jakartaBoldText, fontSize: 17, lineHeight: 22 },
  headerStatus: { ...jakartaMediumText, fontSize: 12.5, lineHeight: 16 },
  thread: { paddingHorizontal: PAGE_PADDING_HORIZONTAL, paddingTop: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md + 2 },
  userRow: { alignItems: 'flex-end' },
  // Bulles : coin « queue » resserré du côté de l'auteur, comme une messagerie, sans couleur.
  userBubble: {
    maxWidth: '82%',
    borderRadius: 22,
    borderBottomRightRadius: 6,
    paddingHorizontal: 16,
    paddingVertical: 11,
    gap: 8,
  },
  userText: { ...jakartaMediumText, fontSize: 15.5, lineHeight: 22 },
  userImage: { width: 180, height: 180, borderRadius: 14 },
  assistantRow: { alignItems: 'flex-start', gap: spacing.sm },
  messageActions: { flexDirection: 'row', gap: spacing.md, marginTop: -2 },
  messageAction: { paddingVertical: 4, paddingRight: 2 },
  pressed: { opacity: 0.5 },
  assistantText: { ...jakartaMediumText, fontSize: 16, lineHeight: 24, paddingRight: spacing.lg },
  draftCard: { alignSelf: 'stretch', borderRadius: 24, borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg, gap: spacing.sm },
  draftAmount: { ...moneyAmountTypography, fontSize: 34, lineHeight: 40 },
  draftMerchant: { ...jakartaBoldText, fontSize: 19, lineHeight: 24 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 30, paddingHorizontal: 11, borderRadius: 15, maxWidth: '100%' },
  chipText: { ...jakartaSemiboldText, fontSize: 13, lineHeight: 17 },
  draftActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  secondaryPill: { height: 48, paddingHorizontal: 18, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  secondaryPillText: { ...jakartaSemiboldText, fontSize: 14.5, lineHeight: 19 },
  composerWrap: { paddingHorizontal: PAGE_PADDING_HORIZONTAL, paddingTop: spacing.sm, gap: spacing.sm },
  voiceStatus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md, minHeight: 44 },
  voiceHint: { ...jakartaMediumText, fontSize: 13.5, lineHeight: 18, flexShrink: 1, textAlign: 'center' },
  endVoice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingLeft: 10,
    paddingRight: 12,
    borderRadius: 16,
    flexShrink: 0,
  },
  endVoiceText: { ...jakartaSemiboldText, fontSize: 13, lineHeight: 17 },
  edgeFade: { position: 'absolute', left: 0, right: 0, height: 22 },
  edgeFadeTop: { top: 0 },
  edgeFadeBottom: { bottom: 0 },
  liveText: { ...jakartaSemiboldText, fontSize: 21, lineHeight: 28, textAlign: 'center', paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  attachmentRow: { flexDirection: 'row', alignItems: 'flex-start' },
  attachmentThumb: { width: 64, height: 64, borderRadius: 14 },
  attachmentRemove: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: -14,
    marginTop: -6,
  },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  roundButton: { width: ROUND, height: ROUND, borderRadius: ROUND / 2, alignItems: 'center', justifyContent: 'center' },
  inputPill: { flex: 1, minHeight: ROUND, borderRadius: ROUND / 2, paddingHorizontal: 16, justifyContent: 'center' },
  input: { ...jakartaMediumText, fontSize: 15.5, lineHeight: 21, paddingVertical: 10, maxHeight: 120 },
});
