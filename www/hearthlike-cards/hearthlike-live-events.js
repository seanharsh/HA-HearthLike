// hearthlike-live-events.js
//
// Shared by the day, week and month cards: change notices from Home Assistant, so events don't have to be asked
// for every 30 s, and the optional saved copy of the last loaded events ("cache_events").
//
// The cards still load events over the REST API. A calendar subscription is only used to say "this changed".

// Integrations whose events only change when Home Assistant itself writes them or syncs them, so a notice is sent
// for every change. Others (CalDAV, for one) ask their server on each request and send no notice when something
// changes there, so they are still asked every 30 s.
const HEARTHLIKE_NOTIFYING = ['local_calendar', 'google', 'remote_calendar'];
// How often a calendar that sends notices is asked anyway, in case one was missed.
const HEARTHLIKE_RECHECK_MS = 5 * 60 * 1000;

const HEARTHLIKE_CACHE = 'hearthlike-events:';
const HEARTHLIKE_CACHE_DAYS = 7;
const HEARTHLIKE_DAY_MS = 24 * 60 * 60 * 1000;

class HearthlikeLiveEvents {
  // onChange is called when a calendar being watched should be loaded again.
  constructor(onChange) {
    this._onChange = onChange;
    this._subs = new Map();
  }

  // Keeps one subscription per calendar for the range on screen.
  watch(hass, entities, start, end) {
    const conn = hass && hass.connection;
    if (!conn || !conn.subscribeMessage) return;
    const range = start.toISOString() + '/' + end.toISOString();
    if (range !== this._range || conn !== this._conn) {
      this.stop();
      this._range = range;
      this._conn = conn;
      // After a reconnect, subscribe again and reload.
      this._onReady = () => {
        this.stop();
        this._onChange();
      };
      if (conn.addEventListener) conn.addEventListener('ready', this._onReady);
    }
    for (const entity of this._subs.keys()) if (!entities.includes(entity)) this._drop(entity);
    for (const entity of entities) {
      const old = this._subs.get(entity);
      if (old && !(old.failedAt && Date.now() - old.failedAt > HEARTHLIKE_RECHECK_MS)) continue;
      const sub = { changes: 0, loaded: -1, loadedAt: 0, last: null };
      this._subs.set(entity, sub);
      conn
        .subscribeMessage(
          (msg) => this._notice(entity, sub, msg),
          { type: 'calendar/event/subscribe', entity_id: entity, start: start.toISOString(), end: end.toISOString() },
          { resubscribe: false },
        )
        .then(
          (unsubscribe) => {
            if (this._subs.get(entity) === sub) sub.unsubscribe = unsubscribe;
            else this._call(unsubscribe);
          },
          // Not supported, or not ready yet: the calendar stays on the 30 s check.
          () => (sub.failedAt = Date.now()),
        );
    }
  }

  _notice(entity, sub, msg) {
    if (this._subs.get(entity) !== sub || !msg || !msg.events) return;
    const events = JSON.stringify(msg.events);
    const first = sub.last === null;
    if (events === sub.last) return;
    sub.last = events;
    // The first message is the current list, which the card is loading anyway.
    if (first) return;
    sub.changes += 1;
    this._onChange();
  }

  // On the 30 s tick: does this calendar need to be asked again?
  due(hass, entity) {
    const sub = this._subs.get(entity);
    const entry = hass.entities && hass.entities[entity];
    if (!sub || sub.last === null || !entry || !HEARTHLIKE_NOTIFYING.includes(entry.platform)) return true;
    return sub.loaded !== sub.changes || Date.now() - sub.loadedAt >= HEARTHLIKE_RECHECK_MS;
  }

  // Call before loading a calendar; call the result when it ends. It answers true if the calendar changed meanwhile.
  loading(entity) {
    const sub = this._subs.get(entity);
    const changes = sub && sub.changes;
    return (ok) => {
      if (!sub) return false;
      sub.loadedAt = ok ? Date.now() : 0;
      if (ok) sub.loaded = changes;
      return this._subs.get(entity) === sub && sub.changes !== changes;
    };
  }

  stop() {
    for (const entity of this._subs.keys()) this._drop(entity);
    if (this._conn && this._conn.removeEventListener) this._conn.removeEventListener('ready', this._onReady);
    this._range = this._conn = null;
  }

  _drop(entity) {
    const sub = this._subs.get(entity);
    this._subs.delete(entity);
    if (sub && sub.unsubscribe) this._call(sub.unsubscribe);
  }

  // Ending a subscription fails harmlessly if the connection is already gone.
  _call(unsubscribe) {
    Promise.resolve()
      .then(unsubscribe)
      .catch(() => {});
  }

  // ---- saved copy of events, kept in this browser per Home Assistant user ----

  static _key(hass, entity, start, end) {
    return HEARTHLIKE_CACHE + [(hass.user && hass.user.id) || '', entity, start.toISOString(), end.toISOString()].join('|');
  }

  static _read(key) {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      return saved && Date.now() - saved.at < HEARTHLIKE_CACHE_DAYS * HEARTHLIKE_DAY_MS ? saved : null;
    } catch (e) {
      return null;
    }
  }

  static saved(hass, entity, start, end) {
    this._prune();
    // Only for calendars this user still has.
    if (!hass.states || !hass.states[entity]) return null;
    const saved = this._read(this._key(hass, entity, start, end));
    return saved && saved.events;
  }

  static save(hass, entity, start, end, events) {
    this._prune();
    const key = this._key(hass, entity, start, end);
    const old = this._read(key);
    if (old && Date.now() - old.at < HEARTHLIKE_DAY_MS && JSON.stringify(old.events) === JSON.stringify(events)) return;
    try {
      localStorage.setItem(key, JSON.stringify({ at: Date.now(), events }));
    } catch (e) {
      // Storage is full: give up the saved events rather than crowd out Home Assistant.
      this.clear();
    }
  }

  static forget(hass, entity, start, end) {
    try {
      localStorage.removeItem(this._key(hass, entity, start, end));
    } catch (e) {
      // No storage, nothing saved.
    }
  }

  static clear(keep) {
    try {
      Object.keys(localStorage)
        .filter((key) => key.startsWith(HEARTHLIKE_CACHE) && !(keep && keep(key)))
        .forEach((key) => localStorage.removeItem(key));
    } catch (e) {
      // No storage, nothing saved.
    }
  }

  // Once per page load, drop copies that are too old to show.
  static _prune() {
    if (this._pruned) return;
    this._pruned = true;
    this.clear((key) => this._read(key));
  }
}

if (!window.HearthlikeLiveEvents) window.HearthlikeLiveEvents = HearthlikeLiveEvents;
