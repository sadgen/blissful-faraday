import { randomUUID } from 'node:crypto';

// Small metadata snapshots only; media and image lists are never stored here.
export class LibraryPages {
  constructor({ maxSnapshots = 16, ttl = 30 * 60 * 1000, now = Date.now } = {}) {
    this.snapshots = new Map();
    this.maxSnapshots = maxSnapshots;
    this.ttl = ttl;
    this.now = now;
  }

  page({ scope, items, cursor, sort = 'date', accounts = '', limit = 24 }) {
    const now = this.now();
    for (const [key, entry] of this.snapshots) {
      if (now - entry.touched > this.ttl) this.snapshots.delete(key);
    }
    const size = Math.min(60, Math.max(1, Number.parseInt(limit, 10) || 24));
    let id, offset = 0, entry;
    if (cursor) {
      const match = /^([\da-f-]{36}):(\d+)$/.exec(cursor);
      if (match) {
        id = match[1];
        offset = Number(match[2]);
        entry = this.snapshots.get(id);
      }
      if (!entry || entry.scope !== scope || !Number.isSafeInteger(offset) || offset > entry.items.length) {
        const error = new Error('浏览列表已过期，请更新列表后继续');
        error.status = 410;
        throw error;
      }
    } else {
      const selected = new Set(accounts.split(',').filter(Boolean));
      const unique = new Map();
      for (const item of items) {
        if (selected.size && !selected.has(item.name.split('::')[0])) continue;
        unique.set(item.name, { name: item.name, mtime: item.mtime });
      }
      const list = [...unique.values()];
      if (sort === 'random') {
        for (let i = list.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [list[i], list[j]] = [list[j], list[i]];
        }
      } else {
        list.sort((a, b) => sort === 'name'
          ? a.name.localeCompare(b.name, 'zh-CN')
          : b.mtime - a.mtime || a.name.localeCompare(b.name, 'zh-CN'));
      }
      id = randomUUID();
      entry = { scope, items: list, touched: now };
      while (this.snapshots.size >= this.maxSnapshots) {
        this.snapshots.delete(this.snapshots.keys().next().value);
      }
      this.snapshots.set(id, entry);
    }
    entry.touched = now;
    // Refresh LRU order when a reader advances.
    this.snapshots.delete(id);
    this.snapshots.set(id, entry);
    const page = entry.items.slice(offset, offset + size);
    const next = offset + page.length;
    return { items: page, total: entry.items.length, nextCursor: next < entry.items.length ? `${id}:${next}` : null };
  }
}
