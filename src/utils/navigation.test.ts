import test from 'node:test';
import assert from 'node:assert/strict';
import { getPageTitle, normalizePathname, resolveRoute } from './navigation';

test('normalizePathname strips trailing slashes and keeps root', () => {
  assert.equal(normalizePathname('/'), '/');
  assert.equal(normalizePathname(''), '/');
  assert.equal(normalizePathname('/species/'), '/species');
  assert.equal(normalizePathname('/ai-monitoring///'), '/ai-monitoring');
});

test('resolveRoute maps valid pages, autostart query, and unknown fallbacks', () => {
  assert.equal(resolveRoute('/'), '/');
  assert.equal(resolveRoute('/ai-monitoring'), '/ai-monitoring');
  assert.equal(resolveRoute('/species/'), '/species');
  assert.equal(resolveRoute('/conservation'), '/conservation');
  assert.equal(resolveRoute('/dashboard'), '/dashboard');
  assert.equal(resolveRoute('/', '?autostart=1'), '/dashboard');
  assert.equal(resolveRoute('/unknown-page'), '/');
});

test('getPageTitle returns distinct documentary page titles', () => {
  assert.match(getPageTitle('/'), /WildGuard AI/);
  assert.match(getPageTitle('/ai-monitoring'), /AI Wildlife Intelligence/);
  assert.match(getPageTitle('/species'), /Species Field Stories/);
  assert.match(getPageTitle('/conservation'), /Conservation Mission/);
  assert.match(getPageTitle('/dashboard'), /Live Camera Observatory/);
});
