import assert from 'node:assert/strict';
import type { AlertCenterItem } from './alerts';
import {
  alertFilterCounts,
  filterAlertItems,
  groupAlertsBySeverity,
  sortAlertsForReading,
} from './alertCenterFilters';

function item(id: string, severity: AlertCenterItem['severity'], read: boolean, timestamp: string): AlertCenterItem {
  return {
    id,
    kind: 'fyn',
    section: 'urgent',
    severity,
    title: id,
    message: '',
    timestamp,
    read,
  };
}

const items = [
  item('info-old', 'info', false, '2026-12-01T10:00:00Z'),
  item('danger-read', 'danger', true, '2026-12-12T10:00:00Z'),
  item('warn', 'warning', false, '2026-12-10T10:00:00Z'),
  item('danger-new', 'danger', false, '2026-12-11T10:00:00Z'),
  item('danger-older', 'danger', false, '2026-12-05T10:00:00Z'),
  item('success', 'success', true, '2026-12-13T10:00:00Z'),
];

// Groups come in order urgent, watch, other; urgent is unread first then newest.
const groups = groupAlertsBySeverity(items);
assert.deepEqual(
  groups.map((g) => g.group),
  ['urgent', 'watch', 'other'],
);
assert.deepEqual(
  groups[0].items.map((i) => i.id),
  ['danger-new', 'danger-older', 'danger-read'],
);
assert.deepEqual(
  groups[2].items.map((i) => i.id),
  ['info-old', 'success'],
);

// Empty groups are dropped.
assert.deepEqual(
  groupAlertsBySeverity([items[2]]).map((g) => g.group),
  ['watch'],
);

// Filters.
assert.deepEqual(
  filterAlertItems(items, 'urgent').map((i) => i.id).sort(),
  ['danger-new', 'danger-older', 'danger-read'],
);
assert.deepEqual(filterAlertItems(items, 'watch').map((i) => i.id), ['warn']);
assert.equal(filterAlertItems(items, 'unread').length, 4);
assert.equal(filterAlertItems(items, 'tips').length, 0);
assert.equal(filterAlertItems(items, 'all').length, items.length);

// Counts.
assert.deepEqual(alertFilterCounts(items), { all: 6, urgent: 3, watch: 1, unread: 4 });

// Bad timestamps sort last among their read state and do not throw.
const sorted = sortAlertsForReading([item('bad', 'info', false, 'nope'), item('ok', 'info', false, '2026-01-01T00:00:00Z')]);
assert.deepEqual(sorted.map((i) => i.id), ['ok', 'bad']);

console.log('alertCenterFilters ok');
