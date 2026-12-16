/**
 * Inter presets for numeric / money typography only.
 * UI labels and body copy stay Plus Jakarta Sans — see `plusJakartaFonts.ts`.
 */
export const MONEY_AMOUNT_FONT = 'Inter_800ExtraBold';

/** Inter 700 Bold — list amounts: a step above the 600 names and other figures, below the 800 heroes. */
export const TRANSACTION_ROW_AMOUNT_FONT = 'Inter_700Bold';

/** Inter 800 ExtraBold — use for tabular nums, numpad keys, date numerals, and money overrides. */
export const interNumericExtraBoldText = {
  fontFamily: MONEY_AMOUNT_FONT,
  fontWeight: 'normal' as const,
};

/** List-row amount face (Inter 700): lighter than the ExtraBold heroes. */
export const interNumericSemiboldText = {
  fontFamily: TRANSACTION_ROW_AMOUNT_FONT,
  fontWeight: 'normal' as const,
};
