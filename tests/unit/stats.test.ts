import test from 'node:test';
import assert from 'node:assert/strict';
import { eventForContentBatch } from '../../src/core/stats';

test('eventForContentBatch clamps and limits youtube', () => {
  const event = eventForContentBatch({ ads: 5.9, youtube: 10, distractions: -1, cookies: 0 });
  assert.equal(event.ads, 5);
  assert.equal(event.youtube, 5);
  assert.equal(event.distractions, 0);
  assert.equal(event.cookies, 0);
});
