import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decisionOptions } from '../src/domain/moderation.ts';

test('moderation decision controls follow case ownership and escalation', () => {
  assert.deepEqual(decisionOptions('pending', false, false), []);
  assert.deepEqual(decisionOptions('reviewing', false, true), [
    'escalated',
    'resolved',
    'rejected',
  ]);
  assert.deepEqual(decisionOptions('escalated', false, true), []);
  assert.deepEqual(decisionOptions('escalated', true, true), ['reviewing', 'resolved', 'rejected']);
  assert.deepEqual(decisionOptions('resolved', false, true), []);
  assert.deepEqual(decisionOptions('rejected', true, true), ['pending']);
});
