/**
 * Cumulative spend chart for Analyse dépenses: the selected period as one vivid curve,
 * the prior period as a quiet dashed line behind it.
 * Scrub horizontally to read cumulative spend at a bucket (day / month).
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  LayoutChangeEvent,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { COLORS } from '@/constants/design-tokens';
import {
  moneyAmountTypography,
  spacing,
  typographyKit,
} from '@/constants/theme';
import {
  monthSpendProgressSeries,
  sharedSpendChartYMax,
  type SpendTrendGranularity,
} from '@/lib/buildMonthSpendSeries';
import { formatDisplayMoney } from '@/lib/formatDisplayMoney';
import { useAppTheme } from '@/lib/themeContext';

const CHART_H = 132;
const LINE_W = 2.5;
const PRIOR_LINE_W = 1.5;
const PAD_X = 5;
const PAD_TOP = 8;
const PAD_BOTTOM = 3;
const ENDPOINT_R = 4;
/** Under this many buckets the area would read as a stray block, so only the line shows. */
const MIN_BUCKETS_FOR_AREA = 3;

type Props = {
  /** Selected-period cumulative totals. */
  series: number[];
  /** Prior-period cumulative, aligned to `series` length. */
  comparisonSeries: number[];
  /** Period total (usually last real cumulative value). */
  periodTotal: number;
  /** Index of “today” / last active bucket — default scrub + progress endpoint. */
  activeIndex: number;
  /** Week / month / year copy for French labels. */
  granularity?: SpendTrendGranularity;
  /** Label for a series index (e.g. « Lun 12 », « 3 nov. », « Mars »). */
  getScrubLabel?: (index: number) => string;
  /** e.g. « Mois dernier » / « Semaine dernière » / « Année dernière » */
  priorPeriodPhrase?: string;
};

function formatMoneyFr(value: number): string {
  const { main, appendSeparatedDollar } = formatDisplayMoney(value);
  return appendSeparatedDollar ? `${main} $` : main;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/** Claim scrub only when the finger clearly moves sideways — vertical stays with FlatList. */
const SCRUB_ACTIVATION_DX = 8;

function isHorizontalScrubGesture(dx: number, dy: number): boolean {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  return ax >= SCRUB_ACTIVATION_DX && ax > ay;
}

/**
 * Smooth path through the buckets. Each segment's control points sit at its middle, with
 * flat tangents, so a cumulative curve never overshoots or dips.
 */
function buildSmoothPaths(
  values: number[],
  endIndex: number,
  toX: (i: number) => number,
  toY: (v: number) => number,
  bottomY: number,
): { line: string; area: string } {
  if (values.length === 0) return { line: '', area: '' };
  const end = clamp(endIndex, 0, values.length - 1);
  const parts = [`M ${toX(0).toFixed(2)} ${toY(values[0] ?? 0).toFixed(2)}`];
  for (let i = 1; i <= end; i += 1) {
    const x0 = toX(i - 1);
    const y0 = toY(values[i - 1] ?? 0);
    const x1 = toX(i);
    const y1 = toY(values[i] ?? 0);
    if (Math.abs(y1 - y0) < 0.5) {
      parts.push(`L ${x1.toFixed(2)} ${y1.toFixed(2)}`);
    } else {
      const mid = (x0 + x1) / 2;
      parts.push(
        `C ${mid.toFixed(2)} ${y0.toFixed(2)} ${mid.toFixed(2)} ${y1.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`,
      );
    }
  }
  const line = parts.join(' ');
  return {
    line,
    area: `${line} L ${toX(end).toFixed(2)} ${bottomY.toFixed(2)} L ${toX(0).toFixed(2)} ${bottomY.toFixed(2)} Z`,
  };
}

export function CumulativeSpendStepChart({
  series,
  comparisonSeries,
  periodTotal,
  activeIndex,
  granularity = 'month',
  getScrubLabel,
  priorPeriodPhrase = 'Mois dernier',
}: Props) {
  const { colors, isLight } = useAppTheme();
  const [width, setWidth] = useState(0);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);
  const widthRef = useRef(0);
  const seriesRef = useRef(series);
  const activeRef = useRef(activeIndex);
  seriesRef.current = series;
  activeRef.current = activeIndex;

  const progressEnd = clamp(activeIndex, 0, Math.max(0, series.length - 1));
  const displayIndex = scrubIndex ?? progressEnd;
  const displayValue = series[displayIndex] ?? periodTotal;
  const comparisonAtDay =
    comparisonSeries[displayIndex] ?? comparisonSeries[comparisonSeries.length - 1] ?? 0;

  const chartA11y =
    granularity === 'week'
      ? 'Graphique des dépenses cumulées versus la semaine précédente. Glisser horizontalement pour explorer.'
      : granularity === 'year'
        ? 'Graphique des dépenses cumulées versus l’année précédente. Glisser horizontalement pour explorer.'
        : 'Graphique des dépenses cumulées versus le mois précédent. Glisser horizontalement pour explorer.';

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w > 0 && w !== widthRef.current) {
      widthRef.current = w;
      setWidth(w);
    }
  }, []);

  const indexFromX = useCallback((x: number) => {
    const data = seriesRef.current;
    if (data.length < 1 || widthRef.current <= 0) return 0;
    const innerW = Math.max(1, widthRef.current - PAD_X * 2);
    const t = clamp((x - PAD_X) / innerW, 0, 1);
    const maxIdx = Math.min(activeRef.current, data.length - 1);
    return clamp(Math.round(t * (data.length - 1)), 0, maxIdx);
  }, []);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onStartShouldSetPanResponderCapture: () => false,
        onMoveShouldSetPanResponder: (_e, g) => isHorizontalScrubGesture(g.dx, g.dy),
        onMoveShouldSetPanResponderCapture: (_e, g) => isHorizontalScrubGesture(g.dx, g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e: GestureResponderEvent) => {
          setScrubIndex(indexFromX(e.nativeEvent.locationX));
        },
        onPanResponderMove: (e: GestureResponderEvent) => {
          setScrubIndex(indexFromX(e.nativeEvent.locationX));
        },
        onPanResponderRelease: () => setScrubIndex(null),
        onPanResponderTerminate: () => setScrubIndex(null),
      }),
    [indexFromX],
  );

  const webPointerProps =
    Platform.OS === 'web'
      ? {
          onMouseMove: (e: { nativeEvent: { offsetX?: number; locationX?: number } }) => {
            const x = e.nativeEvent.offsetX ?? e.nativeEvent.locationX ?? 0;
            setScrubIndex(indexFromX(x));
          },
          onMouseLeave: () => setScrubIndex(null),
        }
      : null;

  const geometry = useMemo(() => {
    if (series.length < 1 || width <= 0) return null;

    const progressSeries = monthSpendProgressSeries(series, progressEnd);
    // One shared dollar domain for BOTH lines — never normalize each series to its own 0–1.
    const yMax = sharedSpendChartYMax(
      [progressSeries, series, comparisonSeries],
      [periodTotal],
    );
    const innerW = width - PAD_X * 2;
    const innerH = CHART_H - PAD_TOP - PAD_BOTTOM;
    const bottomY = PAD_TOP + innerH;
    const xLen = Math.max(series.length, comparisonSeries.length, 1);

    const toX = (i: number) =>
      PAD_X + (xLen === 1 ? innerW / 2 : (i / (xLen - 1)) * innerW);
    const toY = (v: number) => PAD_TOP + innerH - (clamp(v, 0, yMax) / yMax) * innerH;

    const priorValues = comparisonSeries.length > 0 ? comparisonSeries : [0];
    const prior = buildSmoothPaths(priorValues, priorValues.length - 1, toX, toY, bottomY);
    const current = buildSmoothPaths(progressSeries, progressEnd, toX, toY, bottomY);

    const markerIndex = scrubIndex ?? progressEnd;
    return {
      priorLine: prior.line,
      currentLine: current.line,
      currentArea: progressEnd >= MIN_BUCKETS_FOR_AREA ? current.area : '',
      bottomY,
      marker: { x: toX(markerIndex), y: toY(series[markerIndex] ?? 0) },
    };
  }, [comparisonSeries, periodTotal, progressEnd, scrubIndex, series, width]);

  const currentLineColor = COLORS.chart.blue;
  const priorLineColor = isLight ? 'rgba(30,30,36,0.32)' : 'rgba(255,255,255,0.3)';
  const fillTop = isLight ? 'rgba(74,158,255,0.2)' : 'rgba(74,158,255,0.24)';
  const activeScrubLabel = scrubIndex != null ? getScrubLabel?.(scrubIndex) ?? null : null;
  const lastIndex = Math.max(0, series.length - 1);

  return (
    <View style={styles.root} onLayout={onLayout}>
      <View style={styles.header} accessibilityRole="summary">
        <View style={styles.amountRow}>
          <Text
            style={[moneyAmountTypography({ tier: 'detailHero' }), styles.primaryAmount, { color: colors.text }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.65}
          >
            {formatMoneyFr(displayValue)}
          </Text>
          {activeScrubLabel ? (
            <Text style={[styles.hint, styles.noShrink, { color: colors.textMuted }]}>{activeScrubLabel}</Text>
          ) : null}
        </View>
        <View style={styles.compareRow}>
          <View style={styles.dash}>
            {[0, 1, 2].map((key) => (
              <View key={key} style={[styles.dashPiece, { backgroundColor: priorLineColor }]} />
            ))}
          </View>
          <Text style={[styles.hint, styles.compareText, { color: colors.textMuted }]} numberOfLines={1}>
            {`${priorPeriodPhrase} · ${formatMoneyFr(comparisonAtDay)}`}
          </Text>
        </View>
      </View>

      <View
        style={styles.chartHit}
        {...panResponder.panHandlers}
        {...webPointerProps}
        accessibilityLabel={chartA11y}
      >
        {geometry && width > 0 ? (
          <Svg width={width} height={CHART_H}>
            <Defs>
              <LinearGradient id="cumSpendFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={fillTop} stopOpacity={1} />
                <Stop offset="1" stopColor={fillTop} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Path
              d={`M ${PAD_X} ${geometry.bottomY} L ${width - PAD_X} ${geometry.bottomY}`}
              stroke={colors.borderSubtle}
              strokeWidth={1}
            />
            {geometry.priorLine ? (
              <Path
                d={geometry.priorLine}
                stroke={priorLineColor}
                strokeWidth={PRIOR_LINE_W}
                fill="none"
                strokeLinecap="round"
                strokeDasharray="3 5"
              />
            ) : null}
            {geometry.currentArea ? <Path d={geometry.currentArea} fill="url(#cumSpendFill)" /> : null}
            {geometry.currentLine ? (
              <Path
                d={geometry.currentLine}
                stroke={currentLineColor}
                strokeWidth={LINE_W}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
            <Circle cx={geometry.marker.x} cy={geometry.marker.y} r={ENDPOINT_R} fill={currentLineColor} />
          </Svg>
        ) : (
          <View style={{ height: CHART_H }} />
        )}
      </View>

      {getScrubLabel && lastIndex > 0 ? (
        <View style={styles.axis}>
          <Text style={[styles.axisLabel, { color: colors.textMuted }]}>{getScrubLabel(0)}</Text>
          <Text style={[styles.axisLabel, { color: colors.textMuted }]}>{getScrubLabel(lastIndex)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    gap: spacing.md,
  },
  header: {
    gap: 4,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  primaryAmount: {
    flexShrink: 1,
  },
  hint: {
    ...typographyKit.caption,
    lineHeight: 17,
  },
  noShrink: {
    flexShrink: 0,
  },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  compareText: {
    flexShrink: 1,
  },
  dash: {
    flexDirection: 'row',
    gap: 3,
  },
  dashPiece: {
    width: 4,
    height: 2,
    borderRadius: 1,
  },
  chartHit: {
    width: '100%',
    height: CHART_H,
  },
  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -spacing.xs,
  },
  axisLabel: {
    ...typographyKit.caption,
    fontSize: 12,
    lineHeight: 16,
  },
});
