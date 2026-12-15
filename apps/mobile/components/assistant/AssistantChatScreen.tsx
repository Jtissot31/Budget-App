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
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BudgetCategoryIcon } from '@/components/budget/BudgetCategoryIcon';
import { FixedScreenHeader } from '@/components/FixedScreenHeader';
import { AppIcon } from '@/components/icons/AppIcon';
import { PressScale } from '@/components/kit/motion';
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
  const [voiceOn, setVoiceOn] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [focused, setFocused] = useState(true);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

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

  const capture = useVoiceCapture(focused && voiceOn && !speaking && !thinking);
  const { status, errorKind, transcript, liveTranscript, level, stop, retry } = capture;

  // L'écran passe derrière (formulaire ouvert) : on coupe le micro et la voix.
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => {
        setFocused(false);
        cancelSpeechRef.current?.();
        stopSpeaking();
      };
    }, []),
  );

  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (event) =>
      setKeyboardHeight(event.endCoordinates.height),
    );
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setKeyboardHeight(0),
    );
    return () => {
      show.remove();
      hide.remove();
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
      if (!voiceOn) return;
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

  // Nouveau message : on descend en bas de la discussion.
  useEffect(() => {
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 60);
    return () => clearTimeout(timer);
  }, [messages.length, liveTranscript, thinking]);

  const interrupt = useCallback(() => {
    tapHaptic();
    cancelSpeechRef.current?.();
    cancelSpeechRef.current = null;
    stopSpeaking();
    setSpeaking(false);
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
    if (voiceOn && (status === 'error' || status === 'idle' || status === 'ready')) {
      retry();
      return;
    }
    setVoiceOn((on) => !on);
  }, [interrupt, retry, speaking, status, voiceOn]);

  const listening = voiceOn && status === 'listening' && !speaking && !thinking;
  const paused = voiceOn && !speaking && !thinking && status === 'error';
  const canSend = Boolean(input.trim() || attachment);
  const live = listening ? liveTranscript.trim() : '';

  const voiceHint = !voiceOn
    ? null
    : speaking
      ? 'Touche le micro pour parler'
      : thinking
        ? 'Je réfléchis…'
        : listening
          ? live
            ? null
            : 'Je t’écoute…'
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

  const bottomGap = keyboardHeight > 0 ? keyboardHeight + spacing.sm : Math.max(insets.bottom, spacing.sm) + spacing.sm;

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <FixedScreenHeader title="Assistant" onBack={() => router.back()} style={styles.header} />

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
              <View style={[styles.assistantBubble, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
                <Text style={[styles.assistantText, { color: colors.text }]}>{message.text}</Text>
              </View>
              {message.draft ? renderDraft(message.draft) : null}
            </View>
          ),
        )}
        {live ? (
          <View style={styles.userRow}>
            <View style={[styles.userBubble, styles.liveBubble, { borderColor: colors.borderStrong }]}>
              <Text style={[styles.userText, { color: colors.textMuted }]}>{live}</Text>
            </View>
          </View>
        ) : null}
        {thinking ? (
          <View style={styles.assistantRow}>
            <View style={[styles.assistantBubble, styles.thinkingBubble, { backgroundColor: colors.surface, borderColor: colors.borderSubtle }]}>
              <VoiceOrb mode="thinking" level={0} silenceProgress={0} />
            </View>
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.composerWrap, { paddingBottom: bottomGap }]}>
        {voiceHint || listening ? (
          <View style={styles.voiceStatus}>
            {listening ? <VoiceOrb mode="listening" level={level} silenceProgress={0} /> : null}
            {voiceHint ? (
              <Text style={[styles.voiceHint, { color: colors.textMuted }]} numberOfLines={1}>
                {voiceHint}
              </Text>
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
              onFocus={() => {
                if (listening) stop();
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
                speaking ? 'Interrompre et parler' : voiceOn ? (listening ? 'Couper le micro' : 'Parler') : 'Activer la voix'
              }
              onPress={listening ? () => setVoiceOn(false) : toggleVoice}
              scaleTo={0.92}
            >
              <View
                style={[
                  styles.roundButton,
                  { backgroundColor: voiceOn ? colors.text : colors.surfaceElevated },
                ]}
              >
                <AppIcon
                  family="ionicons"
                  name={voiceOn ? 'mic' : 'mic-off'}
                  size={20}
                  color={voiceOn ? colors.background : colors.text}
                />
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
  header: { paddingHorizontal: PAGE_PADDING_HORIZONTAL },
  thread: { paddingHorizontal: PAGE_PADDING_HORIZONTAL, paddingTop: spacing.md, paddingBottom: spacing.lg, gap: spacing.sm + 2 },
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
  assistantBubble: {
    maxWidth: '88%',
    borderRadius: 22,
    borderBottomLeftRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  thinkingBubble: { paddingVertical: 4, paddingHorizontal: 10 },
  liveBubble: { backgroundColor: 'transparent', borderWidth: StyleSheet.hairlineWidth },
  userText: { ...jakartaMediumText, fontSize: 15.5, lineHeight: 22 },
  userImage: { width: 180, height: 180, borderRadius: 14 },
  assistantRow: { alignItems: 'flex-start', gap: spacing.sm },
  assistantText: { ...jakartaMediumText, fontSize: 15.5, lineHeight: 22 },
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
  voiceHint: { ...jakartaMediumText, fontSize: 13.5, lineHeight: 18 },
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
