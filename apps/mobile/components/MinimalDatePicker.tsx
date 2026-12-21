import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppIcon } from '@/components/icons/AppIcon';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { GhostTokens } from '@/constants/ghostUi';
import {
  interNumericExtraBoldText,
  jakartaSemiboldText,
  radius,
  spacing,
  typography,
  typographyKit,
  type AppColors,
  jakartaMediumText,
} from '@/constants/theme';
import { formatFriendlyDateLabel } from '@/lib/formatFriendlyDateLabel';
import { tapHaptic } from '@/lib/haptics';
import { useAppTheme } from '@/lib/themeContext';

type DatePickerFieldProps = {
  label: string;
  value: string;
  placeholder: string;
  onChangeDate: (value: string) => void;
  allowClear?: boolean;
  variant?: 'compact' | 'sheet';
  labelStyle?: import('react-native').StyleProp<import('react-native').TextStyle>;
  /** Optional input shell override (e.g. form controlStrong). */
  surfaceStyle?: import('react-native').StyleProp<import('react-native').ViewStyle>;
};

const DAY_LABELS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const CALENDAR_WEEKS = 6;
const CALENDAR_CELLS = CALENDAR_WEEKS * 7;
const GRID_GAP = 4;
const MAX_ROW_HEIGHT = 44;
const YEAR_COLUMNS = 4;
const NAV_BACKDROP_GUARD_MS = 350;
const YEAR_RANGE_OFFSET = 50;

type PickerViewMode = 'month' | 'year';

export function DatePickerField({
  label,
  value,
  placeholder,
  onChangeDate,
  allowClear = false,
  variant = 'compact',
  labelStyle,
  surfaceStyle,
}: DatePickerFieldProps) {
  const { colors, ghost, isLight } = useAppTheme();
  const styles = useMemo(() => createStyles(colors, ghost, isLight), [colors, ghost, isLight]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const displayValue = value ? formatFriendlyDateLabel(value) : '';
  /** Inline shell — avoid `containerSurfaceStyle` import (Hermes style-key / HMR footgun on wallet). */
  const sheetSurface =
    surfaceStyle == null && variant === 'sheet'
      ? {
          backgroundColor: colors.containerBackground,
          borderColor: colors.containerBorder,
          borderWidth: 1 as const,
        }
      : null;
  const inputSurface = surfaceStyle ?? sheetSurface;

  return (
    <View style={styles.field}>
      <Text style={[styles.label, variant === 'sheet' && styles.sheetLabel, labelStyle]}>{label}</Text>
      <Pressable
        onPress={() => {
          tapHaptic();
          setPickerOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Choisir ${label.toLowerCase()}`}
        style={({ pressed }) => pressed && styles.pressed}
      >
        {/* Row and fill on a plain View: Android drops them from a Pressable style function. */}
        <View style={[styles.inputButton, variant === 'sheet' && styles.sheetInputButton, inputSurface]}>
          <Text
            style={[
              styles.inputText,
              variant === 'sheet' && styles.sheetInputText,
              !value && styles.placeholder,
            ]}
            numberOfLines={1}
          >
            {displayValue || placeholder}
          </Text>
          <AppIcon family="ionicons" name="calendar-clear-outline" size={18} color={ghost.mutedSoft} />
        </View>
      </Pressable>

      <MinimalDatePicker
        visible={pickerOpen}
        value={value}
        allowClear={allowClear}
        onCancel={() => setPickerOpen(false)}
        onConfirm={(nextValue) => {
          onChangeDate(nextValue);
          setPickerOpen(false);
        }}
      />
    </View>
  );
}

type MinimalDatePickerProps = {
  visible: boolean;
  value: string;
  allowClear: boolean;
  onCancel: () => void;
  onConfirm: (value: string) => void;
};

export function MinimalDatePicker({ visible, value, allowClear, onCancel, onConfirm }: MinimalDatePickerProps) {
  const { colors, ghost, isLight } = useAppTheme();
  const styles = useMemo(() => createStyles(colors, ghost, isLight), [colors, ghost, isLight]);
  const initialDate = useMemo(() => parseIsoDate(value) ?? startOfToday(), [value]);
  const [visibleMonth, setVisibleMonth] = useState(() => monthStart(initialDate));
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [viewMode, setViewMode] = useState<PickerViewMode>('month');
  const navGuardUntilRef = useRef(0);
  const yearScrollRef = useRef<ScrollView>(null);

  const yearOptions = useMemo(() => getYearOptions(), []);
  const [bodyWidth, setBodyWidth] = useState(0);
  const dayCellWidth = Math.max(0, Math.floor((bodyWidth - 6 * GRID_GAP) / 7));
  const rowHeight = Math.min(dayCellWidth, MAX_ROW_HEIGHT) || MAX_ROW_HEIGHT;
  const yearCellWidth = Math.max(0, Math.floor((bodyWidth - (YEAR_COLUMNS - 1) * GRID_GAP) / YEAR_COLUMNS));
  const calendarBodyHeight = CALENDAR_WEEKS * rowHeight + (CALENDAR_WEEKS - 1) * GRID_GAP;

  useEffect(() => {
    if (!visible) return;
    const nextDate = parseIsoDate(value) ?? startOfToday();
    setSelectedDate(nextDate);
    setVisibleMonth(monthStart(nextDate));
    setViewMode('month');
  }, [value, visible]);

  useEffect(() => {
    if (!visible || viewMode !== 'year') return;

    const selectedYear = visibleMonth.getFullYear();
    const selectedIndex = yearOptions.indexOf(selectedYear);
    if (selectedIndex < 0) return;

    const row = Math.floor(selectedIndex / YEAR_COLUMNS);
    const yearRowHeight = MAX_ROW_HEIGHT + GRID_GAP;
    const offset = Math.max(0, row * yearRowHeight - calendarBodyHeight / 2 + yearRowHeight / 2);

    const frame = requestAnimationFrame(() => {
      yearScrollRef.current?.scrollTo({ y: offset, animated: false });
    });

    return () => cancelAnimationFrame(frame);
  }, [calendarBodyHeight, viewMode, visible, visibleMonth, yearOptions]);

  const guardNavigation = useCallback(() => {
    navGuardUntilRef.current = Date.now() + NAV_BACKDROP_GUARD_MS;
  }, []);

  const handleBackdropPress = useCallback(() => {
    if (Date.now() < navGuardUntilRef.current) return;
    onCancel();
  }, [onCancel]);

  const goToPreviousMonth = useCallback(() => {
    tapHaptic();
    guardNavigation();
    setVisibleMonth((current) => addMonths(current, -1));
  }, [guardNavigation]);

  const goToNextMonth = useCallback(() => {
    tapHaptic();
    guardNavigation();
    setVisibleMonth((current) => addMonths(current, 1));
  }, [guardNavigation]);

  const openYearPicker = useCallback(() => {
    tapHaptic();
    guardNavigation();
    setViewMode('year');
  }, [guardNavigation]);

  const closeYearPicker = useCallback(() => {
    tapHaptic();
    guardNavigation();
    setViewMode('month');
  }, [guardNavigation]);

  const selectYear = useCallback(
    (year: number) => {
      tapHaptic();
      guardNavigation();
      setVisibleMonth((current) => new Date(year, current.getMonth(), 1));
      setViewMode('month');
    },
    [guardNavigation],
  );

  const days = useMemo(() => getMonthCells(visibleMonth), [visibleMonth]);
  const selectedIso = formatIsoDate(selectedDate);
  const visibleYear = visibleMonth.getFullYear();

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={handleBackdropPress}>
      <View style={styles.modalBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleBackdropPress} accessibilityLabel="Fermer" />
        <View style={styles.pickerCard} onStartShouldSetResponder={() => true}>
          <View style={styles.pickerHeader}>
            {viewMode === 'month' ? (
              <Pressable
                onPress={goToPreviousMonth}
                hitSlop={{ top: 14, bottom: 14, right: 12, left: 0 }}
                style={({ pressed }) => pressed && styles.pressed}
                accessibilityRole="button"
                accessibilityLabel="Mois précédent"
              >
                <View style={styles.monthButton}>
                  <AppIcon family="ionicons" name="chevron-back" size={20} color={ghost.mutedSoft} />
                </View>
              </Pressable>
            ) : (
              <Pressable
                onPress={closeYearPicker}
                hitSlop={{ top: 14, bottom: 14, right: 12, left: 0 }}
                style={({ pressed }) => pressed && styles.pressed}
                accessibilityRole="button"
                accessibilityLabel="Retour au calendrier"
              >
                <View style={styles.monthButton}>
                  <AppIcon family="ionicons" name="chevron-back" size={20} color={ghost.mutedSoft} />
                </View>
              </Pressable>
            )}
            {viewMode === 'month' ? (
              <Pressable
                onPress={openYearPicker}
                hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                style={styles.monthTitleButton}
                accessibilityRole="button"
                accessibilityLabel={`Choisir l'année, ${visibleYear}`}
              >
                <Text style={styles.monthTitle}>{formatMonthLabel(visibleMonth)}</Text>
              </Pressable>
            ) : (
              <View style={styles.monthTitleButton}>
                <Text style={styles.monthTitle}>Choisir l'année</Text>
              </View>
            )}
            {viewMode === 'month' ? (
              <Pressable
                onPress={goToNextMonth}
                hitSlop={{ top: 14, bottom: 14, left: 12, right: 0 }}
                style={({ pressed }) => pressed && styles.pressed}
                accessibilityRole="button"
                accessibilityLabel="Mois suivant"
              >
                <View style={styles.monthButton}>
                  <AppIcon family="ionicons" name="chevron-forward" size={20} color={ghost.mutedSoft} />
                </View>
              </Pressable>
            ) : (
              <View style={styles.monthButtonSpacer} />
            )}
          </View>

          <View onLayout={(event) => setBodyWidth(Math.floor(event.nativeEvent.layout.width))}>
            {viewMode === 'month' ? (
              <>
                <View style={styles.weekRow}>
                  {DAY_LABELS.map((day, index) => (
                    <Text key={`${day}-${index}`} style={[styles.weekLabel, { width: dayCellWidth }]}>
                      {day}
                    </Text>
                  ))}
                </View>

                <View style={[styles.dayGrid, { height: calendarBodyHeight }]}>
                  {Array.from({ length: CALENDAR_WEEKS }, (_, week) => (
                    <View key={week} style={styles.dayRow}>
                      {days.slice(week * 7, week * 7 + 7).map((day, index) => {
                        if (!day) {
                          return <View key={`empty-${index}`} style={{ width: dayCellWidth, height: rowHeight }} />;
                        }

                        const iso = formatIsoDate(day);
                        const selected = iso === selectedIso;
                        const today = iso === formatIsoDate(startOfToday());

                        return (
                          <Pressable
                            key={iso}
                            accessibilityRole="button"
                            accessibilityLabel={day.toLocaleDateString('fr-CA', { day: 'numeric', month: 'long' })}
                            accessibilityState={{ selected }}
                            onPress={() => {
                              tapHaptic();
                              setSelectedDate(day);
                            }}
                            style={({ pressed }) => pressed && styles.pressed}
                          >
                            <View
                              style={[
                                styles.dayCell,
                                { width: dayCellWidth, height: rowHeight },
                                today && styles.todayCell,
                                selected && styles.selectedDayCell,
                              ]}
                            >
                              <Text style={[styles.dayText, selected && styles.selectedDayText]}>{day.getDate()}</Text>
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </View>
              </>
            ) : (
              <ScrollView
                ref={yearScrollRef}
                style={[styles.yearScroll, { height: calendarBodyHeight }]}
                contentContainerStyle={styles.yearGrid}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {yearOptions.map((year) => {
                  const selected = year === visibleYear;
                  const current = year === startOfToday().getFullYear();

                  return (
                    <Pressable
                      key={year}
                      onPress={() => selectYear(year)}
                      style={({ pressed }) => pressed && styles.pressed}
                      accessibilityRole="button"
                      accessibilityLabel={`Année ${year}`}
                      accessibilityState={{ selected }}
                    >
                      <View
                        style={[
                          styles.yearCell,
                          { width: yearCellWidth },
                          current && styles.todayCell,
                          selected && styles.selectedDayCell,
                        ]}
                      >
                        <Text style={[styles.yearText, selected && styles.selectedDayText]}>{year}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>

          <View style={styles.actions}>
            {allowClear ? (
              <Pressable
                onPress={() => {
                  tapHaptic();
                  onConfirm('');
                }}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <View style={styles.ghostAction}>
                  <Text style={styles.ghostActionText} numberOfLines={1}>Effacer</Text>
                </View>
              </Pressable>
            ) : (
              <View style={styles.actionSpacer} />
            )}
            <View style={styles.rightActions}>
              <Pressable onPress={onCancel} style={({ pressed }) => pressed && styles.pressed}>
                <View style={styles.ghostAction}>
                  <Text style={styles.ghostActionText} numberOfLines={1}>Annuler</Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => {
                  tapHaptic();
                  onConfirm(formatIsoDate(selectedDate));
                }}
                style={({ pressed }) => pressed && styles.pressed}
              >
                <View style={styles.doneAction}>
                  <Text style={styles.doneActionText} numberOfLines={1}>Terminer</Text>
                </View>
              </Pressable>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function startOfToday() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

function monthStart(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

function parseIsoDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);

  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }

  return date;
}

function formatIsoDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getMonthCells(month: Date) {
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const leadingEmptyCells = (firstDay.getDay() + 6) % 7;
  const cells: Array<Date | null> = Array.from({ length: leadingEmptyCells }, () => null);

  for (let day = 1; day <= daysInMonth; day += 1) {
    cells.push(new Date(month.getFullYear(), month.getMonth(), day));
  }

  while (cells.length < CALENDAR_CELLS) {
    cells.push(null);
  }

  return cells.slice(0, CALENDAR_CELLS);
}

function formatMonthLabel(date: Date) {
  const label = date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function getYearOptions() {
  const currentYear = startOfToday().getFullYear();
  const startYear = currentYear - YEAR_RANGE_OFFSET;
  const endYear = currentYear + YEAR_RANGE_OFFSET;
  const years: number[] = [];

  for (let year = startYear; year <= endYear; year += 1) {
    years.push(year);
  }

  return years;
}

function createStyles(colors: AppColors, ghost: GhostTokens, isLight: boolean) {
  const controlFill = isLight ? colors.modalAction : 'rgba(255,255,255,0.06)';
  return StyleSheet.create({
    field: { flex: 1, gap: spacing.sm },
    label: {
      color: colors.textMuted,
      fontSize: typography.micro,
      fontWeight: '800',
      letterSpacing: 1.4,
      textTransform: 'uppercase',
    },
    sheetLabel: {
      ...typographyKit.eyebrow,
      color: colors.textMuted,
    },
    inputButton: {
      minHeight: 50,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: ghost.obsidianSoft,
      paddingHorizontal: spacing.md,
      paddingVertical: 14,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    sheetInputButton: {
      borderRadius: radius.md,
      paddingVertical: spacing.sm + 2,
    },
    inputText: {
      flexGrow: 1,
      flexShrink: 1,
      color: colors.text,
      ...interNumericExtraBoldText,
      fontSize: typography.body,
      fontVariant: ['tabular-nums'],
    },
    sheetInputText: {
      ...typographyKit.bodyMedium,
      ...interNumericExtraBoldText,
      fontVariant: ['tabular-nums'],
    },
    placeholder: { ...jakartaMediumText, color: colors.textMuted },
    pressed: { opacity: 0.72 },
    modalBackdrop: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isLight ? 'rgba(25, 22, 18, 0.30)' : 'rgba(0,0,0,0.72)',
      padding: spacing.lg,
    },
    pickerCard: {
      width: '100%',
      maxWidth: 380,
      borderRadius: radius.xxl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.containerBorder,
      backgroundColor: colors.modalSurface,
      padding: spacing.md,
      gap: spacing.md,
    },
    pickerHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    monthButton: {
      width: 44,
      height: 44,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: controlFill,
    },
    monthButtonSpacer: {
      width: 44,
      height: 44,
    },
    monthTitleButton: {
      flex: 1,
      minHeight: 44,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
    },
    monthTitle: {
      ...jakartaSemiboldText,
      color: ghost.text,
      fontSize: 16,
      lineHeight: 22,
      textAlign: 'center',
    },
    weekRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: GRID_GAP,
    },
    weekLabel: {
      ...jakartaMediumText,
      color: ghost.muted,
      fontSize: 12,
      lineHeight: 18,
      textAlign: 'center',
    },
    dayGrid: {
      gap: GRID_GAP,
    },
    dayRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    yearScroll: {
      borderRadius: radius.md,
    },
    yearGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: GRID_GAP,
      paddingBottom: GRID_GAP,
    },
    yearCell: {
      height: MAX_ROW_HEIGHT,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'transparent',
    },
    yearText: {
      ...jakartaSemiboldText,
      color: ghost.text,
      fontSize: 14,
      lineHeight: 20,
      fontVariant: ['tabular-nums'],
    },
    dayCell: {
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'transparent',
    },
    todayCell: {
      borderColor: ghost.mutedSoft,
      borderWidth: 1,
    },
    selectedDayCell: {
      borderColor: ghost.text,
      backgroundColor: ghost.text,
    },
    dayText: {
      ...jakartaSemiboldText,
      color: ghost.text,
      fontSize: 14,
      lineHeight: 20,
      fontVariant: ['tabular-nums'],
    },
    selectedDayText: { color: ghost.void },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    actionSpacer: { flex: 1 },
    rightActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    ghostAction: {
      minHeight: 42,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      backgroundColor: controlFill,
    },
    ghostActionText: {
      ...jakartaSemiboldText,
      color: ghost.mutedSoft,
      fontSize: 14,
      lineHeight: 20,
    },
    doneAction: {
      minHeight: 42,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      backgroundColor: ghost.text,
    },
    doneActionText: {
      ...jakartaSemiboldText,
      color: ghost.void,
      fontSize: 14,
      lineHeight: 20,
    },
  });
}
