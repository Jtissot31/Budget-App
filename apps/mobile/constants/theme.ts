import { Platform, StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import { MONEY_AMOUNT_FONT, TRANSACTION_ROW_AMOUNT_FONT, typographyKit } from './typographyKit';
import {
  fontFamilies,
  jakartaBoldText,
  jakartaExtraBoldText,
  jakartaMediumText,
  jakartaRegularText,
  jakartaSemiboldText,
} from './plusJakartaFonts';

export {
  fontFamilies,
  jakartaBoldText,
  jakartaExtraBoldText,
  jakartaMediumText,
  jakartaRegularText,
  jakartaSemiboldText,
} from './plusJakartaFonts';

/** @deprecated Use jakarta*Text — kept for recovered screens not yet migrated */
export const interRegularText = jakartaRegularText;
export const interMediumText = jakartaMediumText;
export const interSemiboldText = jakartaSemiboldText;
export const interBoldText = jakartaBoldText;
export const interExtraBoldText = jakartaExtraBoldText;

/** Light app canvas — single smooth diagonal warm-grey gradient */
export const appBackgroundGradientLight = {
  // Soft near-white canvas (modern light apps): white cards still lift off it, without glare.
  colors: ['#F6F6F8', '#F4F4F7', '#F2F2F5', '#F0F0F3'] as const,
  locations: [0, 0.38, 0.72, 1] as const,
  start: { x: 0, y: 0 },
  end: { x: 0.28, y: 1 },
} as const;

/**
 * Budget Proto (Figma) canvas — source: Downloads/Budget Proto `App.tsx` DARK.BG
 * (+ theme.css `--background` ≈ #080808).
 */
export const DARK_CANVAS = '#070709';

/** Screen-level charcoal canvas — same as DARK_CANVAS */
export const CANVAS_CHARCOAL = DARK_CANVAS;

/**
 * Standard container fill — Figma glass card (`DARK.CARD`).
 * Line-icon wells (Accueil shortcuts / alert glyphs): use `colors.iconWell`.
 * Logo marks stay on the parent surface — do not plate them.
 */
export const CONTAINER_SURFACE = 'rgba(255, 255, 255, 0.055)';

/**
 * Standard container outline — Figma `DARK.BORDER`.
 * Use with {@link CONTAINER_SURFACE} / `containerBackground` and `borderWidth: 1`.
 */
export const CONTAINER_BORDER = 'rgba(255, 255, 255, 0.055)';

/** Light-theme container outline (Figma LIGHT.BORDER). */
export const CONTAINER_BORDER_LIGHT = 'rgba(15, 15, 30, 0.04)';

/**
 * Liquid spring presets for {@link ThemeSegmentedControl} / {@link SegmentedTabs} sliding pill.
 * Slight overshoot + stretch/squash on tab change — canonical animated segmented control motion.
 */
export const liquidSegmentedSpring = {
  damping: 19,
  stiffness: 295,
  mass: 0.6,
  overshootClamping: false,
} as const;

export const liquidSegmentedSettleSpring = {
  damping: 22,
  stiffness: 400,
  mass: 0.5,
} as const;

/**
 * **Theme kit — segmented controls**
 *
 * Use {@link ThemeSegmentedControl} (`components/ThemeSegmentedControl.tsx`) for every
 * multi-option toggle in a shared track: scope tabs, history filters, settings rows, chart periods.
 *
 * - Animation is on by default (`animated` prop); do not disable except for tests.
 * - Variants: `primary` (hero scope tabs) · `section` (in-card / settings rows) · `bare` (active pill only, no track).
 * - Sizes: `sm` · `section` · `md` (default) · `lg`.
 * - Colors: `segmentedTabBarDark` / `segmentedTabBarLight`, or `colors.segmentedTab*` / `scopeTrack`.
 *
 * Not for: boolean on/off — use {@link PremiumSwitch} (`components/PremiumSwitch.tsx`);
 * wrap chips in forms ({@link chipSelectableShellStyle}),
 * icon-card grids ({@link TransferModePicker}), or picker sheets.
 */
export const segmentedTabBarDark = {
  track: 'rgba(255, 255, 255, 0.05)',
  activePill: 'rgba(255, 255, 255, 0.1)',
  activeText: '#FFFFFF',
  inactiveText: '#6E6E80',
} as const;

/** Segmented tab bar — light theme (Budget Proto LIGHT) */
export const segmentedTabBarLight = {
  track: 'rgba(0, 0, 0, 0.06)',
  activePill: '#FFFFFF',
  activeText: '#0A0A0F',
  inactiveText: '#6B6B78',
} as const;

/** Dashboard dark palette — Budget Proto Figma (App.tsx DARK + semantics) */
export const dashboardPalette = {
  bg: DARK_CANVAS,
  card: CONTAINER_SURFACE,
  iconBox: 'rgba(255, 255, 255, 0.08)',
  /** Portfolio scope segmented control track — distinct from card surfaces */
  scopeTrack: segmentedTabBarDark.track,
  /** Active pill on scope track — slightly elevated from track */
  scopeActive: segmentedTabBarDark.activePill,
  border: CONTAINER_BORDER,
  green: '#22C55E',
  red: '#F87171',
  text: '#FFFFFF',
  subtext: '#6E6E80',
  warning: '#FBBF24',
} as const;

/** Dark theme tokens — derived from dashboard palette */
export const darkColors = {
  background: dashboardPalette.bg,
  /** Solid page canvas — matches AppBackgroundGradient dark fill */
  screenCanvas: dashboardPalette.bg,
  surface: dashboardPalette.card,
  surfaceSolid: dashboardPalette.card,
  /** Opaque dialog/modal card — confirm sheets must not use glass. */
  modalSurface: '#111111',
  /** Opaque secondary control on modalSurface (dark). */
  modalAction: '#1C1C20',
  /** Standard card/container fill — low-fund alert shell */
  containerBackground: dashboardPalette.card,
  /** Standard card/container outline — low-fund alert shell */
  containerBorder: dashboardPalette.border,
  cardBackground: dashboardPalette.card,
  glassSolid: dashboardPalette.card,
  surfaceElevated: 'rgba(255, 255, 255, 0.08)',
  /** Line-icon well — always filled; same pale glass as `surfaceElevated`. */
  iconWell: 'rgba(255, 255, 255, 0.08)',
  input: 'rgba(255, 255, 255, 0.06)',
  accentGreen: '#22C55E',
  /** Premium boolean toggle — off track */
  toggleTrackOff: 'rgba(255, 255, 255, 0.15)',
  /** Premium boolean toggle — on track (accent green at reduced opacity) */
  toggleTrackOn: '#30D158',
  /** Premium boolean toggle — thumb (light gray / white) */
  toggleThumb: '#F4F4F5',
  /** Premium boolean toggle — track hairline */
  toggleBorder: 'rgba(255, 255, 255, 0.08)',
  codeBg: '#0F0F14',
  borderSubtle: 'rgba(255, 255, 255, 0.06)',
  border: dashboardPalette.border,
  borderStrong: dashboardPalette.border,
  cardBorder: dashboardPalette.border,
  text: dashboardPalette.text,
  textSecondary: '#C8C8D8',
  textMuted: dashboardPalette.subtext,
  textDisabled: dashboardPalette.subtext,
  primary: dashboardPalette.green,
  primaryAlt: dashboardPalette.green,
  success: dashboardPalette.green,
  successMuted: 'rgba(34, 197, 94, 0.12)',
  danger: dashboardPalette.red,
  dangerMuted: 'rgba(248, 113, 113, 0.13)',
  warning: dashboardPalette.warning,
  warningMuted: 'rgba(251, 191, 36, 0.14)',
  /** Alert title stress words + matching warning glyph — truer orange than amber `warning`. */
  alertStress: '#F97316',
  purple: '#C084FC',
  purpleMuted: 'rgba(192, 132, 252, 0.13)',
  /** Neutral chip/well tint — elevated glass */
  cyanMuted: 'rgba(255, 255, 255, 0.08)',
  /** Selection tint — scopeActive family */
  blueMuted: 'rgba(96, 165, 250, 0.18)',
  /** Tab bar pill on proto canvas */
  navPill: DARK_CANVAS,
  /** Solid card fill on charcoal canvas — no white rgba tint */
  glassBackground: dashboardPalette.card,
  glassBorder: dashboardPalette.border,
  /** @deprecated Use glassBorder */
  glassBorderTop: dashboardPalette.border,
  /** @deprecated Use glassBorder */
  glassBorderBottom: dashboardPalette.border,
  glassBlurIntensity: 0,
  scopeTrack: dashboardPalette.scopeTrack,
  scopeActive: dashboardPalette.scopeActive,
  segmentedTabTrack: segmentedTabBarDark.track,
  segmentedTabActivePill: segmentedTabBarDark.activePill,
  segmentedTabActiveText: segmentedTabBarDark.activeText,
  segmentedTabInactiveText: segmentedTabBarDark.inactiveText,
} as const;

/**
 * Light theme hierarchy, soft like most modern apps: near-white page → white cards with a
 * whisper border → pale-grey chips / wells / inputs. Text is near-black, never pure black,
 * and secondary text is a calm grey, so the page reads without glare or hard contrast.
 */
export const lightColors = {
  background: '#F4F4F7',
  screenCanvas: 'transparent',
  surface: '#FFFFFF',
  surfaceSolid: '#FFFFFF',
  /** Opaque dialog/modal card — confirm sheets must not use glass. */
  modalSurface: '#FFFFFF',
  /** Opaque secondary control on {@link lightColors.modalSurface}. */
  modalAction: '#F2F2F5',
  /** Standard card/container fill — Budget Proto LIGHT.CARD */
  containerBackground: '#FFFFFF',
  /** Standard card/container outline — Budget Proto LIGHT.BORDER */
  containerBorder: CONTAINER_BORDER_LIGHT,
  cardBackground: '#FFFFFF',
  glassSolid: '#FFFFFF',
  /** Chips, pills, icon wells on white cards — must read as a distinct grey. */
  surfaceElevated: '#F2F2F5',
  /** Line-icon well — always filled; kit pale gray (`USER_PICKED_ICON_WELL_BG_LIGHT`). */
  iconWell: '#F2F2F5',
  input: '#F4F4F7',
  accentGreen: '#16A34A',
  toggleTrackOff: '#D4D4DC',
  toggleTrackOn: '#34C759',
  toggleThumb: '#FFFFFF',
  toggleBorder: 'rgba(0, 0, 0, 0.08)',
  codeBg: '#E4E4EA',
  borderSubtle: 'rgba(15, 15, 30, 0.06)',
  border: CONTAINER_BORDER_LIGHT,
  borderStrong: 'rgba(15, 15, 30, 0.14)',
  cardBorder: CONTAINER_BORDER_LIGHT,
  text: '#1C1C21',
  textSecondary: '#48484F',
  textMuted: '#8A8A93',
  textDisabled: '#B4B4BC',
  primary: '#16A34A',
  primaryAlt: '#16A34A',
  success: '#16A34A',
  successMuted: 'rgba(22, 163, 74, 0.12)',
  danger: '#DC2626',
  dangerMuted: 'rgba(220, 38, 38, 0.10)',
  warning: '#D97706',
  warningMuted: 'rgba(217, 119, 6, 0.12)',
  /** Alert title stress words + matching warning glyph — truer orange than amber `warning`. */
  alertStress: '#F97316',
  purple: '#C084FC',
  purpleMuted: 'rgba(192, 132, 252, 0.12)',
  cyanMuted: 'rgba(246, 248, 250, 1)',
  blueMuted: 'rgba(96, 165, 250, 0.14)',
  navPill: '#FFFFFF',
  /** Tinted glass fill over light gradient — no blur */
  glassBackground: '#FFFFFF',
  glassBorder: CONTAINER_BORDER_LIGHT,
  /** @deprecated Use glassBorder */
  glassBorderTop: 'rgba(255, 255, 255, 0.06)',
  /** @deprecated Use glassBorder */
  glassBorderBottom: 'rgba(255, 255, 255, 0.06)',
  glassBlurIntensity: 0,
  scopeTrack: segmentedTabBarLight.track,
  scopeActive: segmentedTabBarLight.activePill,
  segmentedTabTrack: segmentedTabBarLight.track,
  segmentedTabActivePill: segmentedTabBarLight.activePill,
  segmentedTabActiveText: segmentedTabBarLight.activeText,
  segmentedTabInactiveText: segmentedTabBarLight.inactiveText,
} as const;

export type AppColors = { [K in keyof typeof darkColors]: typeof darkColors[K] extends number ? number : string };
export type ThemePreference = 'dark' | 'light';

export const themeColors: Record<ThemePreference, AppColors> = {
  dark: darkColors,
  light: lightColors,
};

export const colors = darkColors;

/** Dashboard palette for the active theme (Comptes / alertes / styles statiques dashboard). */
export function dashboardPaletteForTheme(isLight: boolean) {
  return isLight ? lightDashboardPalette : dashboardPalette;
}

/**
 * Standard container shell colors — matches dashboard « Fonds insuffisants » alert (`aStyles.card`).
 * Prefer {@link containerSurfaceStyle} when you also need `borderWidth: 1`.
 */
export function containerSurfaceColors(isLight: boolean) {
  const palette = dashboardPaletteForTheme(isLight);
  return {
    backgroundColor: palette.card,
    borderColor: palette.border,
  } as const;
}

/**
 * Standard container View style — fill + 1px outline from the low-fund alert reference.
 * Shapes (borderRadius, padding, layout) stay with the caller.
 *
 * For patrimonio / plan finance / detail tiles (halo, hairline, 13px radius), prefer
 * **Onyx container** — {@link OnyxContainer} / {@link PlanFinanceContainer} and
 * `ONYX_CONTAINER` in `constants/planFinanceKit.ts`.
 */
export function containerSurfaceStyle(isLight: boolean): Pick<ViewStyle, 'backgroundColor' | 'borderColor' | 'borderWidth'> {
  const { backgroundColor, borderColor } = containerSurfaceColors(isLight);
  return {
    backgroundColor,
    borderColor,
    borderWidth: 1,
  };
}

/** Dashboard palette shape derived from light tokens. */
export const lightDashboardPalette = {
  bg: lightColors.background,
  card: lightColors.cardBackground,
  iconBox: lightColors.surfaceElevated,
  scopeTrack: lightColors.scopeTrack,
  scopeActive: lightColors.scopeActive,
  border: lightColors.border,
  green: lightColors.primary,
  red: lightColors.danger,
  text: lightColors.text,
  subtext: lightColors.textSecondary,
  warning: lightColors.warning,
} as const;

/** Spacing scale: 4, 8, 12, 16, 24, 32 only */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

/** Global horizontal page padding */
export const PAGE_PADDING_HORIZONTAL = spacing.lg;

/**
 * Horizontal inset for screen shells (outside ScrollView / FlatList).
 * RN Web often ignores `paddingHorizontal` on scroll `contentContainerStyle` and list headers —
 * apply this on the page wrapper instead (see `PageTransition`).
 */
export function screenHorizontalGutter(insets?: { left?: number; right?: number }): number {
  return Math.max(PAGE_PADDING_HORIZONTAL, insets?.left ?? 0, insets?.right ?? 0);
}

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  /** Standard card corner radius (dashboard) */
  card: 18,
  /** @deprecated Cards use radius.card (18px) */
  xl: 18,
  /** @deprecated Cards use radius.card (18px) */
  xxl: 18,
  pill: 999,
} as const;

/**
 * Chip / pill / tab text layout rules (app-wide):
 * - Never break a word mid-character: use `numberOfLines` + `ellipsizeMode="tail"`, or allow wrap at word boundaries.
 * - Single-line chip labels need `CHIP_PADDING_HORIZONTAL` + `minWidth` so the label fits; use `chipLabelTextProps` from `lib/textLayout`.
 * - Selected state must NOT change `borderWidth` without compensating padding — always use {@link CHIP_BORDER_WIDTH} on every chip state.
 * - Prefer changing `borderColor` / background on selection; avoid outline width jumps that shrink the inner content box.
 *
 * Helpers: {@link chipShellBorderStyle}, {@link chipMinPaddingStyle}, {@link chipSelectableShellStyle},
 * `lib/textLayout.ts` (`chipLabelTextProps`, `noMidWordClipTextProps`, `singleLineLabelStyle`).
 */
export const CHIP_BORDER_WIDTH = 1.5;

/** Minimum horizontal padding inside selectable chips (type pills, category chips, etc.). */
export const CHIP_PADDING_HORIZONTAL = spacing.md;

/** Min inner width for transaction type pills — fits « Transfert » at caption size with chip padding + border. */
export const TYPE_TRANSACTION_CHIP_MIN_WIDTH = 108;

/** Constant border width for chip shells — selected and unselected share the same inner box. */
export function chipShellBorderStyle(borderColor: string): Pick<ViewStyle, 'borderWidth' | 'borderColor'> {
  return {
    borderWidth: CHIP_BORDER_WIDTH,
    borderColor,
  };
}

/** Padding baseline for chips that must fit a single-line French label. */
export function chipMinPaddingStyle(): Pick<ViewStyle, 'paddingHorizontal'> {
  return {
    paddingHorizontal: CHIP_PADDING_HORIZONTAL,
  };
}

/** Shell style for selectable chips — constant border width in every state (selected included). */
export function chipSelectableShellStyle(borderColor: string): Pick<ViewStyle, 'borderWidth' | 'borderColor' | 'paddingHorizontal'> {
  return {
    ...chipShellBorderStyle(borderColor),
    ...chipMinPaddingStyle(),
  };
}

/**
 * Low-emphasis destructive label — use on « Supprimer » trigger affordances (not ConfirmDeleteModal).
 * Prefer with {@link subtleDeleteButtonStyle} for the pressable shell.
 */
export function destructiveTextActionStyle(isLight: boolean): TextStyle {
  const palette = dashboardPaletteForTheme(isLight);
  return {
    ...typographyKit.metaMedium,
    color: palette.red,
  };
}

/**
 * Subtle delete trigger — soft danger-tinted pill, no outline, without loud full-width red.
 * Confirmation stays in ConfirmDeleteModal.
 */
export function subtleDeleteButtonStyle(
  isLight: boolean,
  options?: { alignSelf?: ViewStyle['alignSelf'] },
): ViewStyle {
  const palette = dashboardPaletteForTheme(isLight);
  return {
    alignSelf: options?.alignSelf ?? 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    height: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: 22,
    backgroundColor: isLight ? 'rgba(207, 34, 46, 0.08)' : 'rgba(255, 85, 85, 0.12)',
  };
}

/** Danger icon tint for subtle delete triggers — matches {@link destructiveTextActionStyle}. */
export function destructiveIconColor(isLight: boolean): string {
  return dashboardPaletteForTheme(isLight).red;
}

/** Hairline border for non-chip controls (inputs, suggestion pills) — not for selectable chips. */
export const CONTROL_HAIRLINE_BORDER_WIDTH = StyleSheet.hairlineWidth;

/** Standard progress bar track height */
export const PROGRESS_BAR_TRACK_HEIGHT = 8;

/**
 * Standard icon well size (px) for cards, lists, dashboard rows, transaction avatars, etc.
 * Matches dashboard « Prochain paiement » house icon well (34×34).
 * Use with LogoIconFrame, IconFrame, userPickedIconWellStyle, UserPickedIconBadge in list/card context.
 * Do NOT use for FAB buttons (FloatingTabBar) or tiny legend/calendar markers (12–16px).
 */
export const ICON_WELL_SIZE = 34;

/**
 * Standard merchant / bank-account logo well size (px).
 * Use for MerchantLogo, merchant directory rows, recurring-payment rows,
 * account-card identity logos, and any context that shows a brand favicon /
 * institution logo inline. Historique rows use {@link ICON_WELL_SIZE} (30–34).
 */
export const MERCHANT_LOGO_SIZE = 48;

/**
 * Full-bleed custom SVG glyph inside a standard well (e.g. DashboardHouseIcon).
 * For Ionicons inside wells, use {@link userPickedIconGlyphSize}(ICON_WELL_SIZE) (~16px).
 */
export const ICON_GLYPH_SIZE = ICON_WELL_SIZE;

export const typography = {
  fontFamily: fontFamilies.regular,
  fontFamilyMedium: fontFamilies.medium,
  fontFamilySemibold: fontFamilies.semibold,
  fontFamilyBold: fontFamilies.bold,
  fontFamilyHeavy: fontFamilies.extrabold,
  screenTitle: 22,
  title: 22,
  body: 16,
  caption: 14,
  meta: 13,
  micro: 12,
  dashboardGreeting: 18,
  heroStat: 24,
  heroAmount: 24,
  displayAmount: 38,
} as const;

/**
 * DM Mono font tokens (`DMMono_400Regular`, `DMMono_500Medium`).
 *
 * **Exclusively** for the ARTICLES / receipt section
 * (`TransactionArticlesReceiptCard`, transaction detail / add-transaction itemized lines).
 *
 * Do **not** use DM Mono elsewhere. Labels → Plus Jakarta. Money amounts → {@link moneyAmountTypography}
 * ({@link MONEY_AMOUNT_FONT} / Inter 800 ExtraBold) or {@link transactionRowAmountTypography}.
 *
 * Forbidden surfaces (use {@link moneyAmountTypography} instead):
 * - Dashboard / Accueil (`app/(tabs)/index.tsx`)
 * - Portefeuille cards (`BankAccountCard`, `CashAccountCard`, `LoanCard`)
 * - Transaction list rows (`TransactionRow` — {@link transactionRowAmountTypography})
 * - Transaction detail hero (`transaction-detail` — {@link transactionDetailHeroAmountTypography})
 * - Debt, cash, portfolio, chart metrics
 *
 * Import only in transaction-detail articles components; prefer {@link articlesReceiptTypography}.
 */
export const ARTICLES_MONO_FONT = {
  regular: 'DMMono_400Regular',
  medium: 'DMMono_500Medium',
} as const;

/**
 * Receipt / articles typography — DM Mono for itemized receipt lines in transaction detail only.
 * Pair with {@link ARTICLES_MONO_FONT}; do not use on dashboard, cards, or list rows.
 */
export function articlesReceiptTypography(
  weight: keyof typeof ARTICLES_MONO_FONT = 'medium',
): Pick<TextStyle, 'fontFamily' | 'fontVariant'> {
  return {
    fontFamily: ARTICLES_MONO_FONT[weight],
    fontVariant: ['tabular-nums'],
  };
}

/** Accueil dashboard semantic colors — Budget Proto GREEN / RED. */
export const DASHBOARD_VALUE_GREEN = '#22C55E';
export const DASHBOARD_VALUE_RED = '#F87171';

/** Unified savings-goal progress bar fill — matches chart/savings accent. */
export const GOAL_PROGRESS_FILL = DASHBOARD_VALUE_GREEN;
export const GOAL_PROGRESS_TRACK_LIGHT = '#E8EDF3';
export const GOAL_PROGRESS_TRACK_DARK = 'rgba(255, 255, 255, 0.07)';

export function goalProgressTrackColor(isLight: boolean): string {
  return isLight ? GOAL_PROGRESS_TRACK_LIGHT : GOAL_PROGRESS_TRACK_DARK;
}

/**
 * **Theme kit — money amounts (canonical)**
 *
 * ALL monetary / tabular dollar amounts MUST use {@link moneyAmountTypography}
 * ({@link MONEY_AMOUNT_FONT} / Inter 800 ExtraBold) or {@link transactionRowAmountTypography}
 * ({@link TRANSACTION_ROW_AMOUNT_FONT} / Inter 600 SemiBold on history list rows).
 *
 * Tiers: `row` (14px list) · `card` (16px metrics) · `stat` (24px) · `hero` (28px)
 * · `detailHero` (36px transaction detail) · `netWorth` (42px portfolio headline).
 *
 * Do **not** use `jakartaExtraBoldText`, raw `fontWeight: '800'`, or typographyKit
 * *Amount presets directly on money — use these helpers.
 *
 * Exceptions: receipt ARTICLES ({@link articlesReceiptTypography}), dates, pure % labels.
 */
export { MONEY_AMOUNT_FONT, TRANSACTION_ROW_AMOUNT_FONT, interNumericExtraBoldText } from './interFonts';

type MoneyAmountTier = 'card' | 'hero' | 'stat' | 'row' | 'detailHero' | 'netWorth';

function moneyAmountPresetForTier(tier: MoneyAmountTier) {
  switch (tier) {
    case 'netWorth':
      return typographyKit.netWorthHero;
    case 'detailHero':
      return typographyKit.detailHero;
    case 'hero':
      return typographyKit.statHero;
    case 'stat':
      return typographyKit.heroStat;
    case 'row':
      return typographyKit.rowAmount;
    default:
      return typographyKit.cardMetric;
  }
}

/**
 * Canonical money typography — Inter 800 ExtraBold, tabular nums.
 * Use everywhere a dollar amount appears (lists, cards, charts, detail stats).
 *
 * Note: inlines font tokens (no module-level `moneyAmountFontBase`) so circular
 * imports cannot hit a TDZ when this runs during another module's init.
 */
export function moneyAmountTypography(options?: {
  /** Preset size tier; default `card` (16px). */
  tier?: MoneyAmountTier;
  fontSize?: number;
  lineHeight?: number;
  letterSpacing?: number;
  textAlign?: TextStyle['textAlign'];
}): TextStyle {
  const tier = options?.tier ?? 'card';
  const preset = moneyAmountPresetForTier(tier);
  return {
    fontFamily: MONEY_AMOUNT_FONT,
    fontWeight: 'normal' as const,
    fontVariant: preset.fontVariant,
    fontSize: options?.fontSize ?? preset.fontSize,
    lineHeight: options?.lineHeight ?? ('lineHeight' in preset ? preset.lineHeight : undefined),
    letterSpacing: options?.letterSpacing ?? preset.letterSpacing,
    ...('textAlign' in preset && preset.textAlign ? { textAlign: preset.textAlign } : null),
    ...(options?.textAlign != null ? { textAlign: options.textAlign } : null),
  };
}

/** Transaction list row amounts — Inter 600 SemiBold (lighter than ExtraBold). */
export function transactionRowAmountTypography(options?: {
  fontSize?: number;
  lineHeight?: number;
  letterSpacing?: number;
}): TextStyle {
  return {
    ...moneyAmountTypography({ tier: 'row', ...options }),
    fontFamily: TRANSACTION_ROW_AMOUNT_FONT,
  };
}

/** Transaction detail hero amount — tier `detailHero` (36px centered −105,68$). */
export function transactionDetailHeroAmountTypography(options?: {
  fontSize?: number;
  lineHeight?: number;
  letterSpacing?: number;
}): TextStyle {
  return moneyAmountTypography({ tier: 'detailHero', ...options });
}

/** Space between stacked blocks inside a Portefeuille tab section */
export const PORTFOLIO_SECTION_GAP = spacing.lg;

/** Space before the next subsection title (end of cards → next header) */
export const PORTFOLIO_SECTION_BREAK = spacing.xxl;

/** Small uppercase labels */
export const labelText = {
  ...jakartaMediumText,
  textTransform: 'uppercase' as const,
  letterSpacing: 0.6,
};

/** Compact tag label size (10px) — {@link tagTypography}, {@link uiTagTextStyle}. */
export const TAG_FONT_SIZE = typography.micro - 2;

/** Default letter-spacing for compact tags. */
export const TAG_LETTER_SPACING = 0.6;

/** Horizontal padding inside tag shells. */
export const TAG_PADDING_HORIZONTAL = spacing.sm;

/** Vertical padding inside tag shells. */
export const TAG_PADDING_VERTICAL = 3;

/** Default corner radius for tag shells (rounded rect). */
export const TAG_BORDER_RADIUS = radius.sm;

/**
 * Compact uppercase tag label typography.
 *
 * Use for: account name tags in « Mes soldes », status chips (« DEMAIN », « PAYÉ »),
 * inline metadata badges beside card titles.
 *
 * Pair with {@link tagContainerStyle} or {@link uiTagContainerStyle} for the shell.
 * For full-pill badges with hairline outline (ex. WealthAssetCard type badge), pass
 * `pill: true` and `bordered: true` on {@link tagContainerStyle}.
 *
 * Not for: section eyebrows ({@link typographyKit.eyebrow}), selectable chips
 * ({@link chipShellBorderStyle}), or large stat labels ({@link labelText}).
 */
export function tagTypography(options?: {
  color?: string;
  fontSize?: number;
  letterSpacing?: number;
}): TextStyle {
  return {
    ...jakartaMediumText,
    fontSize: options?.fontSize ?? TAG_FONT_SIZE,
    letterSpacing: options?.letterSpacing ?? TAG_LETTER_SPACING,
    textTransform: 'uppercase',
    ...(options?.color != null ? { color: options.color } : null),
  };
}

/**
 * Tag / pill container shell behind a {@link tagTypography} label.
 *
 * Use for: Mes soldes account name tags, status chips, category/type badges on cards.
 * Supply `backgroundColor` / `borderColor` from theme tokens at the call site.
 */
export function tagContainerStyle(options?: {
  backgroundColor?: string;
  borderColor?: string;
  /** Hairline outline (ex. WealthAssetCard type badge). */
  bordered?: boolean;
  /** Full pill (`radius.pill`) instead of rounded rect (`radius.sm`). */
  pill?: boolean;
  alignSelf?: ViewStyle['alignSelf'];
}): ViewStyle {
  const shell: ViewStyle = {
    alignSelf: options?.alignSelf ?? 'flex-start',
    maxWidth: '100%',
    flexShrink: 1,
    borderRadius: options?.pill ? radius.pill : TAG_BORDER_RADIUS,
    paddingHorizontal: TAG_PADDING_HORIZONTAL,
    paddingVertical: TAG_PADDING_VERTICAL,
  };
  if (options?.backgroundColor != null) {
    shell.backgroundColor = options.backgroundColor;
  }
  if (options?.bordered) {
    shell.borderWidth = StyleSheet.hairlineWidth;
    if (options.borderColor != null) {
      shell.borderColor = options.borderColor;
    }
  }
  return shell;
}

/** Static tag text baseline for `StyleSheet.create` — set `color` at use site. */
export const uiTagTextStyle: TextStyle = {
  ...jakartaMediumText,
  fontSize: TAG_FONT_SIZE,
  letterSpacing: TAG_LETTER_SPACING,
  textTransform: 'uppercase',
};

/** Static tag container baseline for `StyleSheet.create` — fill/border at use site. */
export const uiTagContainerStyle: ViewStyle = {
  alignSelf: 'flex-start',
  maxWidth: '100%',
  flexShrink: 1,
  borderRadius: TAG_BORDER_RADIUS,
  paddingHorizontal: TAG_PADDING_HORIZONTAL,
  paddingVertical: TAG_PADDING_VERTICAL,
};

/** @deprecated Use jakartaBoldText */
export const manropeBoldText = jakartaBoldText;

/** @deprecated Use jakartaExtraBoldText */
export const manropeExtraBoldText = jakartaExtraBoldText;

export const FLOATING_TABBAR_ANDROID_BOTTOM_EXTRA = spacing.sm;

/**
 * Bottom offset for the floating tab pill (and FABs keyed off it).
 * Android: `useSafeAreaInsets().bottom` (system nav / gesture bar) plus a small
 * visual gap so the glass pill sits clearly above the system bar — not flush to it.
 */
export function getFloatingTabBarBottomInset(safeBottom: number): number {
  if (Platform.OS === 'android') {
    const systemNav = safeBottom > 0 ? safeBottom : spacing.lg;
    return systemNav + FLOATING_TABBAR_ANDROID_BOTTOM_EXTRA;
  }
  return Math.max(safeBottom, spacing.sm);
}

/** Tab row height in `FloatingTabBar` — icon-only row (excludes safe-area padding on nav shell). */
export const FLOATING_TAB_BAR_PILL_HEIGHT = Platform.OS === 'android' ? 7 + 44 + 7 : 9 + 44 + 9;

/** Minimal gap between chat input and the Android system navigation bar at rest. */
export const CHAT_INPUT_ABOVE_SYSTEM_NAV_GAP = spacing.xs;

/** Bottom inset for overlays (e.g. chat input) sitting just above the tab bar. */
export function getFloatingTabBarOverlayInset(
  safeBottom: number,
  options?: { keyboardVisible?: boolean; tabBarVisible?: boolean },
): number {
  const keyboardVisible = options?.keyboardVisible ?? false;
  const tabBarVisible = options?.tabBarVisible ?? true;

  if (keyboardVisible) {
    return Platform.OS === 'android' ? spacing.sm : Math.max(safeBottom, spacing.sm);
  }

  if (Platform.OS === 'android') {
    const systemNavInset = getFloatingTabBarBottomInset(safeBottom);
    if (!tabBarVisible) {
      return systemNavInset;
    }
    return systemNavInset + CHAT_INPUT_ABOVE_SYSTEM_NAV_GAP;
  }

  if (!tabBarVisible) {
    return Math.max(safeBottom, spacing.xs);
  }

  return safeBottom + FLOATING_TAB_BAR_PILL_HEIGHT;
}

/**
 * Scroll clearance above the docked bottom nav.
 * Row chrome: paddingTop 10 + tab padding 4 + icon 21 + gap 4 + label 14,
 * plus the bar's 12px minimum bottom padding (web inset is often 0) and a 12px gap.
 * Safe-area inset is added by each screen (`insets.bottom + FLOATING_NAV_CONTENT_PADDING`).
 */
// Floating glass island: 8 + 48 tab + 8 padding, 10 above the system bar, plus 24 of air.
const FLOATING_NAV_BASE_PADDING = 8 + 48 + 8 + 10 + 24;

export const FLOATING_NAV_CONTENT_PADDING = FLOATING_NAV_BASE_PADDING;

export const PAGE_TITLE_CONTENT_GAP = spacing.xl;

/**
 * Réglages — layout tokens for section cards and rows.
 * Keep row paddings / icon wells shared so narrow & wide screens stay consistent.
 */
export const SETTINGS_LAYOUT = {
  /** Gap between section eyebrow and card */
  sectionLabelGap: spacing.sm,
  /** Horizontal padding inside a settings row */
  rowPaddingH: spacing.lg,
  /** Vertical padding inside a settings row */
  rowPaddingV: spacing.md,
  /** Gap between icon well, copy, trailing */
  rowGap: spacing.md,
  /** Gap between label block and custom control (segmented, input) */
  customControlGap: spacing.md,
  /** Circular icon well diameter */
  iconWellSize: 34,
  /** Max share of the row for trailing value + accessory */
  trailingMaxWidth: '46%' as const,
} as const;

/** Chart accent colors aligned with design system */
export const chartTokens = {
  line: '#22C55E',
  lineLight: '#00A854',
  fillTop: 'rgba(0, 230, 118, 0.4)',
  fillTopLight: 'rgba(0, 168, 84, 0.35)',
  fillBottom: 'rgba(0, 230, 118, 0)',
  negative: '#F85149',
  negativeLight: '#CF222E',
  /** Apple Stocks–style intraday line — up day (iOS system green, not fintech accent) */
  stockPositive: '#34C759',
  /** Apple Stocks–style intraday line — down day (salmon/coral) */
  stockNegative: '#E9967A',
  stockChartBg: '#000000',
  stockPeriodActiveBg: '#2C2C2E',
  stockPeriodInactive: '#8E8E93',
  periodActiveBg: 'rgba(0, 230, 118, 0.2)',
  periodActiveBgLight: 'rgba(0, 168, 84, 0.14)',
} as const;

const GOAL_VISUAL_SLOT_COUNT = 6;

/**
 * Map hash slots to non-adjacent palette indices so similar hashes still get contrasting tones.
 */
const GOAL_SLOT_PERMUTATION = [0, 4, 2, 5, 1, 3] as const;

/**
 * High-contrast solid greens for progress bars, badges, and legend dots (pale → deep).
 */
export const goalGreenPalette = {
  dark: ['#22C55E', '#3ADF8A', '#7AF5B4', '#00BA56', '#008F47', '#005C30'],
  light: ['#00A854', '#34D399', '#10B981', '#059669', '#047857', '#065F46'],
} as const;

/** Overview chart: one base green + budget-style opacity ladder per goal. */
const GOAL_CHART_OPACITY_LADDER = [1, 0.72, 0.48, 0.85, 0.58, 0.35] as const;

/** Overview chart: alternate stroke patterns when lines overlap. */
export const GOAL_CHART_DASH_PATTERNS: readonly (string | undefined)[] = [
  undefined,
  '10 6',
  '5 5',
  '12 5 3 5',
  '8 8',
  '3 5',
];

export function goalGreenPaletteIndex(goalId: string, paletteLength: number): number {
  let hash = 0;
  for (let i = 0; i < goalId.length; i++) {
    hash = (hash * 31 + goalId.charCodeAt(i)) >>> 0;
  }
  return hash % paletteLength;
}

function getGoalMappedSlot(goalId: string): number {
  const raw = goalGreenPaletteIndex(goalId, GOAL_VISUAL_SLOT_COUNT);
  return GOAL_SLOT_PERMUTATION[raw]!;
}

/** Mono green base for overview lines (same family as chartTokens / budget donut). */
export function getGoalChartBaseGreen(isLight: boolean): string {
  return isLight ? chartTokens.lineLight : chartTokens.line;
}

/** Solid shade for progress bars, icon badges, legend dots. */
export function getGoalGreenShade(goalId: string, isLight: boolean): string {
  const palette = isLight ? goalGreenPalette.light : goalGreenPalette.dark;
  return palette[getGoalMappedSlot(goalId)]!;
}

/** Per-goal stroke opacity for overview chart (budget segmentOpacity pattern, stronger spread). */
export function getGoalChartOpacity(goalId: string): number {
  return GOAL_CHART_OPACITY_LADDER[getGoalMappedSlot(goalId)]!;
}

/** Per-goal dash pattern for overview chart lines — always solid. */
export function getGoalChartDashPattern(_goalId: string): undefined {
  return undefined;
}

/** Palette index from goal id (stable across list reorder). */
export function getGoalGreenPaletteIndex(goalId: string): number {
  return getGoalMappedSlot(goalId);
}

/** Portefeuille light-theme palette */
export const portfolioLight = {
  background: '#F0F0F0',
  text: '#0D1117',
  chartFill: '#F6F8FA',
  chartCurve: chartTokens.lineLight,
  card: '#FFFFFF',
  deltaBg: 'rgba(0, 168, 84, 0.15)',
  deltaBorder: 'rgba(0, 168, 84, 0.28)',
  scopeTrack: segmentedTabBarLight.track,
  scopeActive: segmentedTabBarLight.activePill,
  iconButton: '#E8E8ED',
  border: '#C0C0C8',
} as const;

/** Portefeuille dark-theme palette */
export const portfolioDark = {
  background: dashboardPalette.bg,
  card: dashboardPalette.card,
  text: dashboardPalette.text,
  textMuted: dashboardPalette.subtext,
  textTertiary: dashboardPalette.subtext,
  chartCurve: chartTokens.line,
  chartFillTop: chartTokens.fillTop,
  chartFillBottom: chartTokens.fillBottom,
  periodActiveBg: chartTokens.periodActiveBg,
  scopeTrack: dashboardPalette.scopeTrack,
  scopeActive: dashboardPalette.scopeActive,
  iconButton: dashboardPalette.iconBox,
  border: dashboardPalette.border,
} as const;

/**
 * Page détail compte (`app/account-detail.tsx`) — ordre vertical des blocs :
 *
 * 1. **Hero actions** (haut droite) — liens texte « Modifier · Supprimer »
 *    ({@link accountDetailHeroActionsStyle}, {@link destructiveTextActionStyle} pour Supprimer)
 * 2. **BankAccountCard** — carte hero dans `ghostCardShadow` (composant séparé, ne pas dupliquer)
 * 3. **Ligne stats relevé** — 3 colonnes selon le type de compte :
 *    - Chèque : Revenus · Solde (prominent) · Dépenses ({@link ACCOUNT_DETAIL_STATEMENT_COLUMNS})
 *    - Crédit : % utilisé · Solde (prominent) · Disponible
 *    - Épargne : Épargné · Objectif · Atteint
 * 4. **DetailRows secondaires** — paires label/valeur avec hairline entre lignes (limite, échéance, objectif…)
 * 5. **Menu déroulant** paiements récurrents ({@link accountDetailRecurringTriggerStyle},
 *    {@link accountDetailRecurringPanelStyle})
 * 6. **Historique transactions** — barre recherche + filtres SegmentedTabs + groupes {@link TransactionRow}
 *
 * Règles couleur des valeurs stats :
 * - **Compte chèque** : « Solde » en `colors.text` (ou `colors.danger` si négatif) ;
 *   « Revenus » et « Dépenses » restent en `colors.text` avec préfixe +/−.
 * - **Crédit** : « Solde » centré en `colors.text` avec montant signé − ;
 *   « Disponible » à droite en `colors.text` ; « % utilisé » à gauche via {@link utilizationPercentColor}
 *   (`lib/creditLimitUtilization.ts` : &lt;50 % vert, 50–79 % orange, ≥80 % rouge).
 * - **Carte crédit (BankAccountCard)** : affiche solde dû + disponible uniquement — pas de % sur la carte.
 */
export const ACCOUNT_DETAIL_STATEMENT_COLUMNS = {
  rowGap: spacing.sm,
  rowPaddingTop: spacing.xs,
  colGap: 4,
  colFlex: 1,
  prominentColFlex: 1.15,
  statValueSize: 28,
  statValueProminentSize: 32,
  statValueLetterSpacing: -0.5,
  statValueProminentLetterSpacing: -0.6,
  statLabelSize: 9,
  statLabelLetterSpacing: 0.4,
} as const;

/** Row of top-right hero text actions (« Modifier · Supprimer »). */
export function accountDetailHeroActionsStyle(): ViewStyle {
  return {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: spacing.sm,
  };
}

/** Pressable padding for a hero text action link. */
export function accountDetailHeroActionLinkStyle(): ViewStyle {
  return {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xs,
  };
}

/** Muted label for hero actions such as « Modifier ». */
export function accountDetailHeroActionMutedTextStyle(isLight: boolean): TextStyle {
  const theme = isLight ? lightColors : darkColors;
  return {
    ...jakartaMediumText,
    fontSize: typography.meta,
    color: theme.textMuted,
  };
}

/** Separator dot between hero actions (« · »). */
export function accountDetailHeroActionSeparatorStyle(isLight: boolean): TextStyle {
  const palette = dashboardPaletteForTheme(isLight);
  return {
    ...jakartaMediumText,
    fontSize: typography.meta,
    color: palette.border,
  };
}

/** Hero block wrapping actions + BankAccountCard. */
export function accountDetailHeroBlockStyle(): ViewStyle {
  return {
    gap: spacing.sm,
  };
}

/** 3-column statement stats row (Revenus · Solde · Dépenses, etc.). */
export function accountDetailStatementStatsRowStyle(): ViewStyle {
  return {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: ACCOUNT_DETAIL_STATEMENT_COLUMNS.rowGap,
    paddingTop: ACCOUNT_DETAIL_STATEMENT_COLUMNS.rowPaddingTop,
  };
}

/** Single column in the statement stats row. */
export function accountDetailStatementStatColStyle(options?: {
  align?: 'left' | 'center' | 'right';
  prominent?: boolean;
}): ViewStyle {
  const align = options?.align ?? 'center';
  return {
    flex: options?.prominent ? ACCOUNT_DETAIL_STATEMENT_COLUMNS.prominentColFlex : ACCOUNT_DETAIL_STATEMENT_COLUMNS.colFlex,
    alignItems: align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center',
    gap: ACCOUNT_DETAIL_STATEMENT_COLUMNS.colGap,
    minWidth: 0,
  };
}

/** Tabular hero stat value — 28px default, 32px when `prominent` (ex. « Solde »). */
export function accountDetailStatementStatValueStyle(prominent?: boolean): TextStyle {
  return moneyAmountTypography({
    tier: 'stat',
    fontSize: prominent
      ? ACCOUNT_DETAIL_STATEMENT_COLUMNS.statValueProminentSize
      : ACCOUNT_DETAIL_STATEMENT_COLUMNS.statValueSize,
    letterSpacing: prominent
      ? ACCOUNT_DETAIL_STATEMENT_COLUMNS.statValueProminentLetterSpacing
      : ACCOUNT_DETAIL_STATEMENT_COLUMNS.statValueLetterSpacing,
    textAlign: 'center',
  });
}

/** Muted label under a statement stat (ex. « Revenus », « Solde »). */
export function accountDetailStatementStatLabelStyle(): TextStyle {
  return {
    ...jakartaMediumText,
    fontSize: ACCOUNT_DETAIL_STATEMENT_COLUMNS.statLabelSize,
    letterSpacing: ACCOUNT_DETAIL_STATEMENT_COLUMNS.statLabelLetterSpacing,
    textAlign: 'center',
  };
}

/** Hairline divider between account-detail blocks (stats → detail rows → recurring → history). */
export function accountDetailSectionDividerStyle(isLight: boolean): ViewStyle {
  const palette = dashboardPaletteForTheme(isLight);
  return {
    height: StyleSheet.hairlineWidth,
    backgroundColor: palette.border,
  };
}

/**
 * Page détail marchand (`app/merchant-detail.tsx`) — réutilise le kit détail compte :
 *
 * 1. **Hero actions** — lien « Modifier » ({@link accountDetailHeroActionsStyle})
 * 2. **Identité marchand** — logo 48px ({@link MERCHANT_LOGO_SIZE}) + nom + catégorie dominante
 * 3. **Ligne stats** — Total dépensé · Transactions · Panier moyen
 *    ({@link accountDetailStatementStatsRowStyle})
 * 4. **Bibliothèque de reçus** — en-tête {@link accountDetailRecurringHeaderStyle} + aperçu horizontal
 * 5. **Historique** — recherche + filtres SegmentedTabs + groupes {@link TransactionRow}
 */

/**
 * Page détail contact (`app/contact-detail.tsx`) — kit détail compte adapté aux transferts :
 *
 * 1. **Barre supérieure** — retour + nom du contact centré
 * 2. **Identité contact** — avatar 48px + nom + badge « Employeur » si applicable
 *    ({@link accountDetailHeroBlockStyle})
 * 3. **Ligne stats transfert** — Reçu (+) · Net (prominent, vert/rouge) · Envoyé (−)
 *    ({@link accountDetailStatementStatsRowStyle}) ; net = total reçu − total envoyé
 * 4. **DetailRows secondaires** — Opérations, Période (hairline entre lignes)
 * 5. **Toggle employeur** — rangée compacte type DetailRow (eyebrow « Employeur » + {@link PremiumSwitch}), sans GlassContainer
 * 6. **Historique** — recherche + filtres SegmentedTabs (Tous · Envoyés · Reçus) + groupes {@link TransactionRow}
 *
 * Règles couleur des valeurs stats :
 * - « Reçu » et « Envoyé » restent en `colors.text` avec préfixe +/− ;
 * - seul « Net » est coloré (vert si ≥ 0, rouge sinon).
 */

/** Bordered section header — merchant receipts library (non-collapsible). */
export function accountDetailRecurringHeaderStyle(isLight: boolean): ViewStyle {
  const palette = dashboardPaletteForTheme(isLight);
  return {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 48,
    borderColor: palette.border,
    backgroundColor: palette.card,
  };
}

/** Minimal expand/collapse trigger for account recurring payments dropdown. */
export function accountDetailRecurringTriggerStyle(): ViewStyle {
  return {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 44,
    paddingVertical: spacing.sm,
  };
}

/** Hairline panel wrapping expanded recurring payment rows on account detail. */
export function accountDetailRecurringPanelStyle(isLight: boolean): ViewStyle {
  const palette = dashboardPaletteForTheme(isLight);
  return {
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: palette.border,
    overflow: 'hidden',
  };
}

/**
 * Pages détail dettes (`app/loan-detail.tsx`) et patrimoine (`app/wealth-asset-detail.tsx`) —
 * cartouche SurfaceCard « DÉTAILS » avec sous-sections à lignes simples
 * (Prêt / Taux / Paiements, Patrimoine / Achat / Spécifications…), barres de progression
 * et carrousel graphiques hypothèque.
 */

/** Vertical gap between sub-sections inside the DÉTAILS card (Prêt → Taux → Paiements). */
export const detailSubSectionsGap = spacing.lg;

/** Min height for mortgage chart carousel pages ({@link MortgageDetailCharts}). */
export const detailCarouselPageMinHeight = 252;

/**
 * Major form section eyebrows (Date, Méthode, Catégorie, Articles…).
 * Bolder than nested micro-labels — pair with `colors.text`.
 */
/** Matches the app-wide `SectionLabel` eyebrow (11 px uppercase); callers tint it `textMuted`. */
export function formSectionLabelStyle(): TextStyle {
  return {
    ...typographyKit.eyebrow,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.8,
  };
}

/** Precomputed form section eyebrow — safe for StyleSheet.create. */
export const FORM_SECTION_LABEL_STYLE: TextStyle = formSectionLabelStyle();

/** Eyebrow « DÉTAILS » (or « TRANSACTIONS ») on a SurfaceCard detail block. */
export function detailSectionLabelStyle(): TextStyle {
  return {
    ...jakartaBoldText,
    fontSize: typography.micro,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  };
}

/** SurfaceCard shell wrapping the DÉTAILS eyebrow and sub-section rows. */
export function detailSectionsCardStyle(): ViewStyle {
  return {
    gap: spacing.sm,
  };
}

/**
 * Sub-section header inside DÉTAILS — 11px uppercase muted eyebrow
 * (ex. « Prêt », « Taux », « Paiements », « Patrimoine »).
 */
export function detailSubSectionHeaderStyle(): TextStyle {
  return {
    ...jakartaMediumText,
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: spacing.xs,
  };
}

/**
 * Single-line detail row — icon + label + value with 8px vertical padding.
 * Pair with hairline separators between rows inside a sub-section.
 */
export function detailSingleLineRowStyle(): ViewStyle {
  return {
    flexDirection: 'row',
    // Web wraps only when the line truly cannot fit. Native Yoga wraps a
    // basis-0 value onto the next line, so detail rows stay nowrap there.
    flexWrap: Platform.OS === 'web' ? 'wrap' : 'nowrap',
    alignItems: 'flex-start',
    alignSelf: 'stretch',
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  };
}

/** Muted centered footnote below sub-sections (ex. « Début · 12 janv. 2024 »). */
export function detailSectionFootnoteStyle(): TextStyle {
  return {
    ...typographyKit.microMedium,
    marginTop: spacing.lg,
    textAlign: 'center',
  };
}

/**
 * Track + fill styles for remboursé / utilisation / équité progress bars
 * on loan and wealth asset detail pages.
 */
export function detailProgressBarStyle(): { track: ViewStyle; fill: ViewStyle } {
  return {
    track: {
      height: 10,
      borderRadius: radius.pill,
      overflow: 'hidden',
    },
    fill: {
      height: 10,
      borderRadius: radius.pill,
    },
  };
}

export {
  typographyKit,
  PAGE_TITLE_STYLE,
  SECTION_TITLE_STYLE,
} from './typographyKit';
