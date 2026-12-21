/**
 * Messages screen: filter chips and severity grouping (pure logic).
 * Urgent first, then à surveiller, then the rest; unread before read, newest first.
 */
import type { AlertCenterItem, AlertCenterSeverity } from '@/lib/alerts';

export type AlertCenterFilter = 'all' | 'urgent' | 'watch' | 'unread' | 'tips';

export type AlertSeverityGroup = 'urgent' | 'watch' | 'other';

export const ALERT_SEVERITY_GROUP_ORDER: AlertSeverityGroup[] = ['urgent', 'watch', 'other'];

export const ALERT_SEVERITY_GROUP_LABELS: Record<AlertSeverityGroup, string> = {
  urgent: 'Urgent',
  watch: 'À surveiller',
  other: 'Infos et opportunités',
};

export function severityGroupOf(severity: AlertCenterSeverity): AlertSeverityGroup {
  if (severity === 'danger') return 'urgent';
  if (severity === 'warning') return 'watch';
  return 'other';
}

function timeOf(item: AlertCenterItem): number {
  const t = Date.parse(item.timestamp);
  return Number.isFinite(t) ? t : 0;
}

/** Unread first, then newest first. */
export function sortAlertsForReading(items: AlertCenterItem[]): AlertCenterItem[] {
  return [...items].sort((a, b) => {
    if (a.read !== b.read) return a.read ? 1 : -1;
    return timeOf(b) - timeOf(a);
  });
}

export function filterAlertItems(items: AlertCenterItem[], filter: AlertCenterFilter): AlertCenterItem[] {
  switch (filter) {
    case 'urgent':
      return items.filter((item) => severityGroupOf(item.severity) === 'urgent');
    case 'watch':
      return items.filter((item) => severityGroupOf(item.severity) === 'watch');
    case 'unread':
      return items.filter((item) => !item.read);
    case 'tips':
      return [];
    default:
      return items;
  }
}

export function groupAlertsBySeverity(
  items: AlertCenterItem[],
): { group: AlertSeverityGroup; items: AlertCenterItem[] }[] {
  return ALERT_SEVERITY_GROUP_ORDER.map((group) => ({
    group,
    items: sortAlertsForReading(items.filter((item) => severityGroupOf(item.severity) === group)),
  })).filter((entry) => entry.items.length > 0);
}

export type AlertFilterCounts = Record<Exclude<AlertCenterFilter, 'tips'>, number>;

export function alertFilterCounts(items: AlertCenterItem[]): AlertFilterCounts {
  return {
    all: items.length,
    urgent: filterAlertItems(items, 'urgent').length,
    watch: filterAlertItems(items, 'watch').length,
    unread: filterAlertItems(items, 'unread').length,
  };
}
