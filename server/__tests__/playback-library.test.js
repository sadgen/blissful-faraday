import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlaybackSession } from '../../src/utils/playbackSession.js';
import { LibraryPages } from '../library-pages.js';

test('out-of-order window completions reserve the next unseen album atomically', () => {
  const session = new PlaybackSession();
  const ordered = ['A', 'B', 'C', 'D', 'E', 'F'];
  const initial = ['A', 'B', 'C'];
  // Both events see the same React state before it commits.
  assert.equal(session.take('/photos', ordered, initial), 'D');
  assert.equal(session.take('/photos', ordered, initial), 'E');
  assert.equal(session.take('/photos', ordered, ['A', 'D', 'E']), 'F');
  assert.equal(session.take('/photos', ordered, ['F', 'D', 'E']), null);
});

test('sorting and account scopes retain history; refresh and explicit rounds reset it', () => {
  const session = new PlaybackSession();
  session.mark('/photos', ['alice::1']);
  assert.equal(session.take('/photos', ['alice::1', 'alice::2']), 'alice::2');
  assert.equal(session.take('/photos', ['bob::1', 'alice::2', 'alice::1']), 'bob::1');
  assert.equal(session.take('/photos', ['alice::2', 'alice::1']), null);
  // Same album names in a different scan directory are independent.
  assert.equal(session.take('/other', ['alice::1']), 'alice::1');
  // Reloading the page constructs a fresh session.
  assert.equal(new PlaybackSession().take('/photos', ['alice::1']), 'alice::1');
  session.restart('/photos', ['alice::2']);
  assert.equal(session.take('/photos', ['alice::1', 'alice::2']), 'alice::1');
});

test('manual random switching still excludes seen and reserved albums', () => {
  const session = new PlaybackSession();
  session.mark('/photos', ['A', 'B']);
  assert.equal(session.take('/photos', ['A', 'B', 'C'], [], { random: true }), 'C');
  assert.equal(session.take('/photos', ['A', 'B', 'C'], [], { random: true }), null);
});

test('all pages retain a snapshot despite new albums, removals, and reordering', () => {
  const pages = new LibraryPages();
  const items = Array.from({ length: 65 }, (_, i) => ({ name: `album-${String(i).padStart(3, '0')}`, mtime: i }));
  let page = pages.page({ scope: 'photos-name', items, sort: 'name', limit: 24 });
  const names = page.items.map(item => item.name);
  items.reverse();
  items.splice(5, 8);
  items.unshift({ name: 'new', mtime: 1000 });
  while (page.nextCursor) {
    page = pages.page({ scope: 'photos-name', cursor: page.nextCursor, limit: 24 });
    names.push(...page.items.map(item => item.name));
  }
  assert.equal(names.length, 65);
  assert.equal(new Set(names).size, 65);
  assert.deepEqual(names, [...names].sort());
  assert.equal(names.includes('new'), false);
});

test('random pages cover each album exactly once and respect account filters', () => {
  const pages = new LibraryPages();
  const items = Array.from({ length: 80 }, (_, i) => ({ name: `${i % 2 ? 'alice' : 'bob'}::${i}`, mtime: i }));
  let page = pages.page({ scope: 'alice-random', items, accounts: 'alice', sort: 'random', limit: 7 });
  const names = [];
  do {
    names.push(...page.items.map(item => item.name));
    if (!page.nextCursor) break;
    page = pages.page({ scope: 'alice-random', cursor: page.nextCursor, limit: 7 });
  } while (true);
  assert.equal(names.length, 40);
  assert.equal(new Set(names).size, 40);
  assert.ok(names.every(name => name.startsWith('alice::')));
});

test('cursors cannot cross directories/filters and expired readers get a recoverable error', () => {
  let now = 1000;
  const pages = new LibraryPages({ maxSnapshots: 2, ttl: 100, now: () => now });
  const items = [{ name: 'A', mtime: 0 }, { name: 'B', mtime: 0 }];
  const first = pages.page({ scope: '/photos:all', items, limit: 1 });
  assert.throws(() => pages.page({ scope: '/private:all', cursor: first.nextCursor }), { status: 410 });
  now += 101;
  assert.throws(() => pages.page({ scope: '/photos:all', cursor: first.nextCursor }), { status: 410 });
  assert.equal(pages.page({ scope: '/photos:all', items }).items.length, 2);
});
