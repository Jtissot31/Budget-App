import { useMemo, type ReactNode, type RefObject } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  AddArticleSheet,
  type InlineArticleScrollTarget,
} from '@/components/AddArticleSheet';
import { AppIcon } from '@/components/icons/AppIcon';
import { jakartaBoldText, jakartaMediumText, jakartaSemiboldText, spacing } from '@/constants/theme';
import { TRANSACTION_ROW_AMOUNT_FONT } from '@/constants/interFonts';
import { formatDisplayMoneyAbsolute } from '@/lib/formatDisplayMoney';
import type { ItemizedNote } from '@/lib/itemizedNote';
import { useAppTheme } from '@/lib/themeContext';

type TextColors = {
  text: string;
  textMuted: string;
};

export type TransactionArticlesReceiptCardProps = {
  articles: ItemizedNote[];
  colors: TextColors;
  inlineArticleExpanded: boolean;
  maxArticlePrice: number | null;
  onOpenInlineArticle: () => void;
  onCloseInlineArticle: () => void;
  onAddArticle: (
    name: string,
    price: string,
    categoryId: string | null,
    categoryName: string | null,
  ) => void;
  onRemoveArticle: (index: number) => void;
  onInlineScrollTargetChange?: (target: InlineArticleScrollTarget) => void;
  scrollToOffset?: (localY: number, offset?: number) => void;
  inlineArticleFormRef?: RefObject<View | null>;
  onNameFocusChange?: (focused: boolean) => void;
  onContentLayout?: () => void;
  onInlineFormLayout?: (y: number) => void;
  onCardLayout?: (y: number) => void;
  /** Receipt attachment / scan block — rendered below Ajouter when provided */
  children?: ReactNode;
};

/**
 * ARTICLES — bento card shared by transaction detail and add-transaction.
 * One card, a tile per article (name, category, bold price, remove), the total in the header,
 * and a full-width « Ajouter un article » tile that opens the inline form in place.
 * Static Pressable styles only (Android drops function styles).
 */
export function TransactionArticlesReceiptCard({
  articles,
  colors: _textColors,
  inlineArticleExpanded,
  maxArticlePrice,
  onOpenInlineArticle,
  onCloseInlineArticle,
  onAddArticle,
  onRemoveArticle,
  onInlineScrollTargetChange,
  scrollToOffset,
  inlineArticleFormRef,
  onNameFocusChange,
  onContentLayout,
  onInlineFormLayout,
  onCardLayout,
  children,
}: TransactionArticlesReceiptCardProps) {
  const { colors } = useAppTheme();
  const total = useMemo(() => articles.reduce((sum, a) => sum + a.price, 0), [articles]);
  const tileBg = colors.surfaceElevated;

  return (
    <View
      style={[styles.card, { backgroundColor: colors.containerBackground }]}
      onLayout={(event) => onCardLayout?.(event.nativeEvent.layout.y)}
    >
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Articles</Text>
        {articles.length > 0 ? (
          <Text style={[styles.count, { color: colors.textMuted }]}>{articles.length}</Text>
        ) : null}
        <View style={styles.headerSpacer} />
        {total > 0 ? (
          <Text style={[styles.total, { color: colors.text }]}>{formatDisplayMoneyAbsolute(total)}</Text>
        ) : null}
      </View>

      {articles.map((article, index) => (
        <View key={`${article.name}-${index}`} style={[styles.tile, styles.articleTile, { backgroundColor: tileBg }]}>
          <View style={styles.articleCopy}>
            <Text style={[styles.articleName, { color: colors.text }]} numberOfLines={1}>
              {article.name}
            </Text>
            {article.categoryName ? (
              <Text style={[styles.articleCategory, { color: colors.textMuted }]} numberOfLines={1}>
                {article.categoryName}
              </Text>
            ) : null}
          </View>
          <Text style={[styles.articlePrice, { color: colors.text }]}>{formatDisplayMoneyAbsolute(article.price)}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Retirer ${article.name}`}
            hitSlop={8}
            onPress={() => onRemoveArticle(index)}
            style={[styles.removeBtn, { backgroundColor: colors.containerBackground }]}
          >
            <AppIcon family="ionicons" name="close" size={14} color={colors.textSecondary} />
          </Pressable>
        </View>
      ))}

      {inlineArticleExpanded ? (
        <View
          ref={inlineArticleFormRef}
          style={[styles.tile, styles.formTile, { backgroundColor: tileBg }]}
          onLayout={(event) => onInlineFormLayout?.(event.nativeEvent.layout.y)}
        >
          <AddArticleSheet
            variant="inline"
            visible={inlineArticleExpanded}
            maxArticlePrice={maxArticlePrice ?? undefined}
            scrollToOffset={scrollToOffset}
            onInlineScrollTargetChange={onInlineScrollTargetChange}
            onNameFocusChange={onNameFocusChange}
            onContentLayout={onContentLayout}
            onAdd={onAddArticle}
            onClose={onCloseInlineArticle}
          />
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ajouter un article"
          onPress={onOpenInlineArticle}
          style={[styles.tile, styles.addTile, { backgroundColor: tileBg }]}
        >
          <View style={[styles.addIcon, { backgroundColor: colors.text }]}>
            <AppIcon family="ionicons" name="add" size={18} color={colors.background} />
          </View>
          <View style={styles.articleCopy}>
            <Text style={[styles.articleName, { color: colors.text }]}>Ajouter un article</Text>
            {articles.length === 0 ? (
              <Text style={[styles.articleCategory, { color: colors.textMuted }]}>Pour répartir la dépense par catégorie</Text>
            ) : null}
          </View>
        </Pressable>
      )}

      {children ? <View style={[styles.tile, styles.childTile, { backgroundColor: tileBg }]}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, padding: 8, gap: 6 },
  header: { flexDirection: 'row', alignItems: 'baseline', gap: 8, paddingHorizontal: 10, paddingTop: 8, paddingBottom: 6 },
  title: { ...jakartaBoldText, fontSize: 17, letterSpacing: -0.2 },
  count: { ...jakartaSemiboldText, fontSize: 14 },
  headerSpacer: { flex: 1 },
  total: { fontFamily: TRANSACTION_ROW_AMOUNT_FONT, fontSize: 17 },
  tile: { borderRadius: 16 },
  articleTile: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingLeft: 14, paddingRight: 10, paddingVertical: 10 },
  articleCopy: { flex: 1, minWidth: 0, gap: 2 },
  articleName: { ...jakartaSemiboldText, fontSize: 15, lineHeight: 20 },
  articleCategory: { ...jakartaMediumText, fontSize: 12.5, lineHeight: 17 },
  articlePrice: { fontFamily: TRANSACTION_ROW_AMOUNT_FONT, fontSize: 15, flexShrink: 0 },
  removeBtn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  addTile: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 14, paddingVertical: 10 },
  addIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  formTile: { padding: spacing.md, overflow: 'visible', zIndex: 10 },
  childTile: { paddingHorizontal: 14, paddingVertical: 12, overflow: "hidden" },
});
