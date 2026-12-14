import assert from 'node:assert/strict';
import { categoryVividColor } from './categoryVividColor';

assert.equal(categoryVividColor('Transport / essence'), '#0A84FF');
assert.equal(categoryVividColor('Épicerie'), '#30D158');
assert.equal(categoryVividColor('Restaurants / cafés'), '#34C7A0');
assert.equal(categoryVividColor('Santé'), '#7D7AFF');
// Stable for unknown names, never red.
assert.equal(categoryVividColor('Animaux', 'x1'), categoryVividColor('Animaux', 'x1'));
assert.notEqual(categoryVividColor('Animaux', 'x1').toUpperCase(), '#FF453A');
console.log('categoryVividColor: ok');
