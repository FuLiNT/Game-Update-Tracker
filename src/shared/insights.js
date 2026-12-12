'use strict';

// Small calculations the window needs, kept apart so they can be tested.
(() => {
  const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
  // A hotfix, or the third part of a version number (1.8.14). A date such as 26.11.2026 is not one.
  const MINOR_TITLE = /hot-?fix|\bminor\b|\bsmall (patch|update)|bug ?fix|maintenance|micro-?patch|\b\d{1,3}\.\d{1,3}\.[1-9]\d{0,2}\b/i;
  const isMinor = (title) => MINOR_TITLE.test(title);

  /**
   * How well `query` matches `text`: higher is better, null when its letters are not all
   * there in order. Letters that sit together or start a word count for more.
   */
  function fuzzy(query, text) {
    const q = query.toLocaleLowerCase().replace(/\s+/g, '');
    const t = text.toLocaleLowerCase();
    if (!q) return 0;
    if (t.includes(query.toLocaleLowerCase())) return 1000 - t.indexOf(query.toLocaleLowerCase()) - t.length / 100;
    let score = 0;
    let from = 0;
    let last = -2;
    for (const letter of q) {
      const at = t.indexOf(letter, from);
      if (at < 0) return null;
      score += 1 + (at === last + 1 ? 3 : 0) + (at === 0 || t[at - 1] === ' ' ? 2 : 0);
      last = at;
      from = at + 1;
    }
    return score - t.length / 100;
  }

  /** Counts of dates in the last `weeks` seven-day spans, oldest first. */
  function weekCounts(dates, now, weeks = 12) {
    const counts = new Array(weeks).fill(0);
    for (const date of dates) {
      const age = Math.floor((now - Date.parse(date)) / WEEK_MS);
      if (age >= 0 && age < weeks) counts[weeks - 1 - age] += 1;
    }
    return counts;
  }

  /** Stored notes that mention `query`, newest first, with the words around the match. */
  function searchNotes(games, query, limit = 50) {
    const needle = query.trim().toLocaleLowerCase();
    if (needle.length < 2) return [];
    const found = [];
    for (const game of games) {
      for (const item of [...game.patches, ...game.news]) {
        const at = item.text.toLocaleLowerCase().indexOf(needle);
        if (at < 0 && !item.title.toLocaleLowerCase().includes(needle)) continue;
        const snippet = at < 0 ? '' : item.text.slice(Math.max(0, at - 60), at + needle.length + 60).replace(/\s+/g, ' ').trim();
        found.push({ game, item, snippet });
      }
    }
    return found.sort((a, b) => b.item.date.localeCompare(a.item.date)).slice(0, limit);
  }

  const shared = { fuzzy, weekCounts, searchNotes, isMinor };
  if (typeof module !== 'undefined' && module.exports) module.exports = shared;
  else globalThis.GameTrackerInsights = shared;
})();
