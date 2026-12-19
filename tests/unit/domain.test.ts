import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDomain, domainMatches } from '../../src/core/domain';

test('normalizeDomain strips scheme and www', () => {
  assert.equal(normalizeDomain('https://www.Example.com/path'), 'example.com');
});

test('domainMatches handles subdomains', () => {
  assert.equal(domainMatches('ads.example.com', 'example.com'), true);
  assert.equal(domainMatches('example.com', 'example.com'), true);
  assert.equal(domainMatches('other.com', 'example.com'), false);
});
