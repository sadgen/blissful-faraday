// Page-lifetime only: intentionally never persisted to browser storage.
export class PlaybackSession {
  constructor() { this.directories = new Map(); }

  seen(directory) {
    if (!this.directories.has(directory)) this.directories.set(directory, new Set());
    return this.directories.get(directory);
  }

  mark(directory, names) {
    const seen = this.seen(directory);
    for (const name of names) if (name) seen.add(name);
  }

  take(directory, ordered, displayed = [], options = {}) {
    this.mark(directory, displayed);
    const seen = this.seen(directory);
    const pool = options?.random ? ordered.filter(name => !seen.has(name)) : null;
    const next = pool ? pool[Math.floor(Math.random() * pool.length)] : ordered.find(name => !seen.has(name));
    // Reserve synchronously, before React commits either window's next collection.
    if (next) seen.add(next);
    return next || null;
  }

  restart(directory, displayed = []) {
    this.directories.set(directory, new Set(displayed.filter(Boolean)));
  }
}
