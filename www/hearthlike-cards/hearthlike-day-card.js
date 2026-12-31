// hearthlike-day-card.js
//
// One day as an hourly grid with a column per person (or group, or single calendar), an all-day row above it and a
// now-line. Used on its own, or as the Day tab of hearthlike-calendar-card, which passes it the shared calendar list.
//
// Config: calendars, people (the order of the columns), hour_start, hour_end, px_per_hour, visible_hours,
// cache_events. See the calendar card's header comment for the calendar options.

class HearthlikeDayCard extends HTMLElement {
  _DEFAULT_PALETTE = ['#378ADD', '#E67E22', '#8E44AD', '#27AE60', '#E74C3C', '#16A085', '#F39C12', '#2980B9'];

  static getStubConfig() {
    return {};
  }

  static getConfigElement() {
    return document.createElement('hearthlike-day-card-editor');
  }

  setConfig(config) {
    config = config || {};
    this._config = {
      hour_start: config.hour_start ?? 0,
      hour_end: config.hour_end ?? 24,
      px_per_hour: config.px_per_hour ?? 80,
      // Hours of the day that fit on screen at once; unset picks one from the card's height.
      visible_hours: Number(config.visible_hours) > 0 ? Number(config.visible_hours) : null,
      title: config.title,
      calendars: this._withColors(Array.isArray(config.calendars) ? config.calendars.filter((c) => c && c.entity) : []),
      people: Array.isArray(config.people) ? config.people : [],
      // false: no name and photo over a person's column (the dashboard's people badges are the headers).
      person_headers: config.person_headers !== false,
      // true: a person hidden by the filter keeps an empty column, so the columns stay under the badges.
      keep_hidden_people: config.keep_hidden_people === true,
      // Keep a copy of the last loaded events in this browser, to show right after a reload.
      cache_events: config.cache_events === true,
    };
    this._pinnedToday = true;
    this._selectedDate = this._startOfDay(new Date());
    this._events = null;
    this._fetchedKey = null;
    // The last "hearthlike-calendar-updated" signal this card has acted on (see _maybeFetch). It is a persistent
    // marker on window rather than a one-shot event, so it still works for a card that wasn't mounted (on another
    // tab) when an event was added.
    this._lastCalendarUpdateSeen = window.__hearthlikeCalendarUpdatedAt || 0;
    // Until the viewer scrolls, every render re-centers the grid on the current time.
    this._userScrolled = false;
    this._lastScrollTop = null;
    this._pxPerHour = null;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this._watchIconErrors();
    }
    this._render();
  }

  // Pixels per hour so that the hours wanted on screen fill the grid's height.
  _computeDynamicPxPerHour(availableHeight) {
    const hours = this._config.visible_hours;
    if (hours) return Math.max(16, availableHeight / Math.min(hours, this._config.hour_end - this._config.hour_start));
    // Otherwise 3 hours fit on a short card, up to 9 on a tall one.
    return availableHeight / (3 + 6 * Math.max(0, Math.min(1, (availableHeight - 300) / 700)));
  }

  set hass(hass) {
    // Lets the stylesheet soften the past-event dimming on light themes.
    this.toggleAttribute('light', !!(hass && hass.themes && hass.themes.darkMode === false));
    this._hass = hass;
    this._startTicking();
    this._maybeFetch();
  }

  connectedCallback() {
    this._startTicking();
    // Reattaching resets a scrollable element to the top, so coming back means starting from the current time again.
    this._userScrolled = false;
    this._lastScrollTop = null;
    this._render();
    if (!this._onCalendarUpdated) {
      this._onCalendarUpdated = () => this._forceRefresh();
      window.addEventListener('hearthlike-calendar-updated', this._onCalendarUpdated);
    }
  }

  disconnectedCallback() {
    if (this._interval) clearInterval(this._interval);
    this._tickStarted = false;
    if (this._live) this._live.stop();
    if (this._resizeObserver) this._resizeObserver.disconnect();
    if (this._onCalendarUpdated) {
      window.removeEventListener('hearthlike-calendar-updated', this._onCalendarUpdated);
      this._onCalendarUpdated = null;
    }
  }

  // Called after an event is added, edited or deleted, so the change shows without waiting for the next check.
  _forceRefresh() {
    this._load = null;
    this._maybeFetch(true);
  }

  // The calendar card turns this off for the views that aren't showing: they neither load nor redraw.
  set active(on) {
    if (!on) {
      this._inactive = true;
      if (this._live) this._live.stop();
    } else if (this._inactive) {
      this._inactive = false;
      if (this._stale) this._render();
      this._maybeFetch(true);
    }
  }

  // Back on the dashboard after being away: start on today again, or refresh if already there.
  resume() {
    if (this._dateKey(this._selectedDate) !== this._dateKey(new Date())) this._goToday();
    else this._maybeFetch(true);
  }

  getCardSize() {
    return 10;
  }

  // The calendars to show: the configured list, or every calendar in Home Assistant.
  _getCalendars() {
    if (this._config.calendars && this._config.calendars.length) return this._config.calendars;
    if (!this._hass || !this._hass.states) return [];
    return Object.keys(this._hass.states)
      .filter((id) => id.startsWith('calendar.'))
      .sort()
      .map((entity, i) => ({
        entity,
        color: this._DEFAULT_PALETTE[i % this._DEFAULT_PALETTE.length],
      }));
  }

  // A calendar listed without a color gets one from the palette, by its place in the list.
  _withColors(calendars) {
    return calendars.map((c, i) => (c.color ? c : { ...c, color: this._DEFAULT_PALETTE[i % this._DEFAULT_PALETTE.length] }));
  }

  _calendarFor(entityId) {
    return this._getCalendars().find((c) => c.entity === entityId);
  }

  // Hidden by the calendar card's filter: whole calendars, and whole columns (a person or group).
  // They stay loaded, so showing them again needs no request.
  setHidden(calendars, columns) {
    this._hidden = new Set(calendars || []);
    this._hiddenColumns = new Set(columns || []);
    this._render();
  }

  _personName(person) {
    const listed = (this._config.people || []).find((p) => p && p.entity === person);
    if (listed && listed.name) return listed.name;
    const st = this._hass && this._hass.states && this._hass.states[person];
    return (st && st.attributes && st.attributes.friendly_name) || person;
  }

  _personPhoto(person) {
    const st = this._hass && this._hass.states && this._hass.states[person];
    return (st && st.attributes && st.attributes.entity_picture) || '';
  }

  // One column per person (all their calendars together), one per group name, and one per calendar that has
  // neither. A calendar can list several people (it then appears in each of their columns). Shared calendars
  // have no column of their own: they appear in every column (or, with no other columns at all, each gets its own).
  // Order: people listed in "people", other people, then groups and single calendars.
  // all: include hidden columns and calendars too (what has to be loaded).
  _getColumns(all) {
    const calendars = this._getCalendars();
    const columns = [];
    const byKey = new Map();
    const add = (key, init, entity) => {
      let col = byKey.get(key);
      if (!col) {
        col = { key, entities: [], ...init };
        byKey.set(key, col);
        columns.push(col);
      }
      col.entities.push(entity);
    };
    const listedPeople = this._config.people || [];
    for (const cal of calendars) {
      if (cal.shared) continue;
      const people = [].concat(cal.person || []).filter(Boolean);
      people.forEach((person) => {
        // The header dot uses the person's own color from "people", else their first calendar's.
        const listed = listedPeople.find((p) => p && p.entity === person) || {};
        add(
          person,
          { person, name: this._personName(person), photo: this._personPhoto(person), color: listed.color || cal.color },
          cal.entity,
        );
      });
      if (cal.group) add('group:' + cal.group, { name: cal.group, color: cal.color }, cal.entity);
      if (!people.length && !cal.group) {
        add(cal.entity, { name: cal.name || this._calendarName(cal.entity), color: cal.color }, cal.entity);
      }
    }
    // Every person listed in "people" gets a column, even with no calendar of their own, so the columns
    // always match the people shown elsewhere (the dashboard's badges).
    listedPeople.forEach((p) => {
      if (!p || !p.entity || byKey.has(p.entity)) return;
      const col = { key: p.entity, person: p.entity, name: this._personName(p.entity), photo: this._personPhoto(p.entity), color: p.color, entities: [], noCalendars: true };
      byKey.set(p.entity, col);
      columns.push(col);
    });
    const rank = (col) => {
      if (!col.person) return 1e6;
      const i = listedPeople.findIndex((p) => p && p.entity === col.person);
      return i < 0 ? 1e3 : i;
    };
    columns.sort((a, b) => rank(a) - rank(b));
    const shared = calendars.filter((c) => c.shared);
    if (!columns.length) {
      shared.forEach((c) => {
        columns.push({ key: c.entity, name: c.name || this._calendarName(c.entity), color: c.color, entities: [c.entity] });
      });
    } else {
      columns.forEach((col) => col.entities.push(...shared.map((c) => c.entity)));
    }
    if (all || !this._hidden) return columns;
    const isHidden = (col) => this._hiddenColumns.has(col.key);
    return columns
      .map((col) => ({ ...col, entities: isHidden(col) ? [] : col.entities.filter((entity) => !this._hidden.has(entity)) }))
      .filter((col) => (col.person && this._config.keep_hidden_people) || (!isHidden(col) && (col.entities.length || col.noCalendars)));
  }

  _startOfDay(d) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  }

  _dateKey(d) {
    return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
  }

  _localYMD(d) {
    return d.getFullYear() + '-' + this._pad(d.getMonth() + 1) + '-' + this._pad(d.getDate());
  }

  _startTicking() {
    if (this._tickStarted) return;
    this._tickStarted = true;
    this._interval = setInterval(() => {
      // Pinned to today: roll over at midnight.
      if (this._pinnedToday) {
        const today = this._startOfDay(new Date());
        if (today.getTime() !== this._selectedDate.getTime()) {
          this._selectedDate = today;
          this._events = null;
        }
      }
      this._maybeFetch('tick');
      this._render();
    }, 30000);
  }

  // Change notices for the range on screen (see hearthlike-live-events.js). Without that file, only polling.
  _watch(start, end) {
    const Live = window.HearthlikeLiveEvents;
    if (!Live) return null;
    if (!this._live) this._live = new Live(() => this._maybeFetch('tick'));
    if (this.isConnected) this._live.watch(this._hass, this._getCalendars().map((c) => c.entity), start, end);
    return this._live;
  }

  // A new range starts from the saved copy when "cache_events" is on; turning it off removes the copy.
  _savedEvents(entities, start, end) {
    const events = {};
    const Live = window.HearthlikeLiveEvents;
    if (!Live) return events;
    for (const entity of entities) {
      if (!this._config.cache_events) {
        Live.forget(this._hass, entity, start, end);
      } else {
        const saved = Live.saved(this._hass, entity, start, end);
        if (saved) events[entity] = saved;
      }
    }
    if (Object.keys(events).length) this._renderSoon();
    return events;
  }

  // force: re-query even when this day is already loaded. "tick" (the 30 s timer and change notices) only
  // re-queries the calendars that may have changed.
  async _maybeFetch(force) {
    if (this._inactive) return;
    if (
      window.__hearthlikeCalendarUpdatedAt &&
      window.__hearthlikeCalendarUpdatedAt !== this._lastCalendarUpdateSeen
    ) {
      this._lastCalendarUpdateSeen = window.__hearthlikeCalendarUpdatedAt;
      this._load = null;
      force = true;
    }
    if (!this._hass || !this._config) return;
    const key = this._dateKey(this._selectedDate);
    const start = new Date(this._selectedDate);
    const end = new Date(this._selectedDate);
    end.setDate(end.getDate() + 1);
    const live = this._watch(start, end);
    if (!force && this._fetchedKey === key && this._events) return;
    this._fetchedKey = key;
    // One request per calendar at a time. A new day (_events cleared) or a forced refresh (_load cleared)
    // starts over, and answers to older requests are ignored.
    if (!this._load || this._load.events !== this._events) {
      if (!this._events) this._events = this._savedEvents(this._getCalendars().map((c) => c.entity), start, end);
      this._load = { events: this._events, busy: new Set() };
    }
    const load = this._load;
    const current = () => this._load === load && this._events === load.events;
    const entities = new Set(this._getColumns(true).flatMap((col) => col.entities));
    await Promise.all(
      Array.from(entities).map(async (entity) => {
        if (load.busy.has(entity)) return;
        if (force === 'tick' && live && load.events[entity] && !live.due(this._hass, entity)) return;
        load.busy.add(entity);
        const loaded = live && live.loading(entity);
        let ok = false;
        try {
          const path =
            'calendars/' +
            entity +
            '?start=' +
            encodeURIComponent(start.toISOString()) +
            '&end=' +
            encodeURIComponent(end.toISOString());
          const events = (await this._hass.callApi('GET', path)) || [];
          ok = true;
          if (this._config.cache_events && live) window.HearthlikeLiveEvents.save(this._hass, entity, start, end, events);
          // Draw each calendar as soon as it arrives.
          if (current() && JSON.stringify(load.events[entity]) !== JSON.stringify(events)) {
            load.events[entity] = events;
            this._renderSoon();
          }
        } catch (e) {
          // Keep what we already had for this calendar; the next tick asks again.
        } finally {
          load.busy.delete(entity);
          // It changed while being loaded: load it again.
          if (loaded && loaded(ok) && current()) this._maybeFetch('tick');
        }
      })
    );
  }

  // Calendars that answer close together share one redraw.
  _renderSoon() {
    if (this._renderTimer) return;
    this._renderTimer = setTimeout(() => {
      this._renderTimer = null;
      this._render();
    }, 50);
  }

  _shiftDay(delta) {
    const d = new Date(this._selectedDate);
    d.setDate(d.getDate() + delta);
    this._selectedDate = this._startOfDay(d);
    this._pinnedToday = this._dateKey(this._selectedDate) === this._dateKey(this._startOfDay(new Date()));
    this._events = null;
    this._render();
    this._maybeFetch();
  }

  _goToday() {
    this._selectedDate = this._startOfDay(new Date());
    this._pinnedToday = true;
    this._events = null;
    this._userScrolled = false;
    this._render();
    this._maybeFetch();
  }

  _iconFor(entityId) {
    const cal = this._calendarFor(entityId);
    return cal && cal.icon;
  }

  _colorFor(entityId, fallback) {
    const cal = this._calendarFor(entityId);
    return (cal && cal.color) || fallback;
  }

  // An icon image that fails to load (a wrong link, or a web page instead of the file) shows a placeholder.
  // Error events don't bubble, so this listens in the capture phase.
  _watchIconErrors() {
    this.shadowRoot.addEventListener('error', (ev) => {
      const img = ev.target;
      if (!img.matches || !img.matches('img.evicon')) return;
      const placeholder = document.createElement('ha-icon');
      placeholder.className = 'evicon evbroken';
      placeholder.setAttribute('icon', 'mdi:image-broken-variant');
      placeholder.title = 'Icon could not be loaded';
      img.replaceWith(placeholder);
    }, true);
  }

  // Small icon shown before an event title. `icon` is an MDI name (mdi:soccer), an image URL or /local path,
  // an entity id (its picture, else its icon), or any other text, which is shown as is (an emoji).
  _iconHtml(icon) {
    const v = icon == null ? '' : String(icon).trim();
    if (!v) return '';
    if (/^[a-z0-9_-]+:[a-z0-9_-]+$/i.test(v)) return `<ha-icon class="evicon" icon="${this._esc(v)}"></ha-icon>`;
    if (/^(\/|https?:|data:image\/)/i.test(v)) return `<img class="evicon" src="${this._esc(v)}" alt="">`;
    const st = /^[a-z_]+\.[a-z0-9_]+$/.test(v) && this._hass && this._hass.states && this._hass.states[v];
    if (st) {
      const a = st.attributes || {};
      if (a.entity_picture) return `<img class="evicon evpic" src="${this._esc(a.entity_picture)}" alt="">`;
      if (a.icon) return `<ha-icon class="evicon" icon="${this._esc(a.icon)}"></ha-icon>`;
      return `<span class="evicon">${this._esc(String(a.friendly_name || v).slice(0, 1).toUpperCase())}</span>`;
    }
    return `<span class="evicon">${this._esc(v)}</span>`;
  }

  _esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  _formatHour(h) {
    const hh = ((h % 24) + 24) % 24;
    const period = hh < 12 ? 'AM' : 'PM';
    let h12 = hh % 12;
    if (h12 === 0) h12 = 12;
    return h12 + ' ' + period;
  }

  _formatTime(min) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    const period = h < 12 ? 'AM' : 'PM';
    let h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return h12 + (m ? ':' + String(m).padStart(2, '0') : '') + ' ' + period;
  }

  // The events of one column's calendars, in the shape the dialogs use.
  _collectRawEvents(column) {
    const out = [];
    for (const entityId of column.entities) {
      const events = (this._events && this._events[entityId]) || [];
      for (const e of events) {
        const isAllDay = !!(e.start && e.start.date && !e.start.dateTime);
        out.push({
          title: e.summary || '(untitled)',
          isAllDay,
          startRaw: isAllDay ? e.start.date : e.start.dateTime,
          endRaw: isAllDay ? e.end.date : e.end.dateTime,
          entityId,
          description: e.description || '',
          location: e.location || '',
          uid: e.uid || null,
          recurrenceId: e.recurrence_id || null,
          rrule: e.rrule || null,
        });
      }
    }
    return out;
  }

  _calendarName(entityId) {
    const st = this._hass && this._hass.states && this._hass.states[entityId];
    return (st && st.attributes && st.attributes.friendly_name) || entityId;
  }

  // Fixed weekday/month names rather than toLocaleDateString, so the event dialog reads the same in every browser
  // locale ("Monday 20 July 2026" for an all-day event, "Thursday 23 July 2026 8:00 AM - 8:30 AM" for a timed one).
  _WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  _MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  _formatLongDate(d) {
    return `${this._WEEKDAY_NAMES[d.getDay()]} ${d.getDate()} ${this._MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
  }

  _formatClockTime(d) {
    let h = d.getHours();
    const period = h < 12 ? 'AM' : 'PM';
    h = h % 12;
    if (h === 0) h = 12;
    return h + ':' + String(d.getMinutes()).padStart(2, '0') + ' ' + period;
  }

  _formatEventDateTime(record) {
    if (record.isAllDay) {
      const s = new Date(record.startRaw + 'T00:00:00');
      const endExclusive = new Date(record.endRaw + 'T00:00:00');
      const lastDay = new Date(endExclusive);
      lastDay.setDate(lastDay.getDate() - 1);
      if (this._dateKey(s) === this._dateKey(lastDay)) return this._formatLongDate(s);
      return this._formatLongDate(s) + ' - ' + this._formatLongDate(lastDay);
    }
    const s = new Date(record.startRaw);
    const e = new Date(record.endRaw);
    if (this._dateKey(s) === this._dateKey(e)) {
      return this._formatLongDate(s) + ' ' + this._formatClockTime(s) + ' - ' + this._formatClockTime(e);
    }
    return (
      this._formatLongDate(s) + ' ' + this._formatClockTime(s) +
      ' - ' +
      this._formatLongDate(e) + ' ' + this._formatClockTime(e)
    );
  }

  _closeEventDialog() {
    const existing = this.shadowRoot.querySelector('ha-dialog.hearthlike-event-dialog');
    if (existing) existing.remove();
    this._dialogOpen = false;
  }

  // Bit flags from HA's CalendarEntityFeature enum. A calendar entity only supports edit/delete if it advertises the
  // matching bit in its own `supported_features` attribute - e.g. the built-in Google Calendar integration sets
  // CREATE_EVENT|DELETE_EVENT (3) but never UPDATE_EVENT, so "Edit" never appears for those calendars, while "Delete" does.
  _CAL_FEATURE_DELETE = 2;
  _CAL_FEATURE_UPDATE = 4;

  _calendarFeatures(entityId) {
    const st = this._hass && this._hass.states && this._hass.states[entityId];
    return (st && st.attributes && st.attributes.supported_features) || 0;
  }

  _pad(n) {
    return String(n).padStart(2, '0');
  }

  _toDateInputValue(d) {
    return d.getFullYear() + '-' + this._pad(d.getMonth() + 1) + '-' + this._pad(d.getDate());
  }

  _toTimeInputValue(d) {
    return this._pad(d.getHours()) + ':' + this._pad(d.getMinutes());
  }

  _addOneDay(ymd) {
    const d = new Date(ymd + 'T00:00:00');
    d.setDate(d.getDate() + 1);
    return d.getFullYear() + '-' + this._pad(d.getMonth() + 1) + '-' + this._pad(d.getDate());
  }

  // Builds a "YYYY-MM-DDTHH:mm:ss±HH:MM" string in the browser's local timezone - the same shape HA's REST calendar API
  // returns for timed events (the "dateTime" field), which is what the `calendar/event/update` websocket command's
  // dtstart/dtend fields expect.
  _toISOWithOffset(d) {
    const offMin = -d.getTimezoneOffset();
    const sign = offMin >= 0 ? '+' : '-';
    const abs = Math.abs(offMin);
    const offH = this._pad(Math.floor(abs / 60));
    const offM = this._pad(abs % 60);
    return (
      d.getFullYear() + '-' + this._pad(d.getMonth() + 1) + '-' + this._pad(d.getDate()) +
      'T' + this._pad(d.getHours()) + ':' + this._pad(d.getMinutes()) + ':' + this._pad(d.getSeconds()) +
      sign + offH + ':' + offM
    );
  }

  _openEventDialog(record) {
    if (!record) return;
    this._closeEventDialog();
    const dlg = document.createElement('ha-dialog');
    dlg.className = 'hearthlike-event-dialog';
    // Newer ha-dialog takes headerTitle; older releases use heading.
    dlg.headerTitle = record.title;
    dlg.heading = record.title;
    dlg.addEventListener('closed', () => {
      dlg.remove();
      this._dialogOpen = false;
    });
    this.shadowRoot.appendChild(dlg);
    this._renderEventDialogView(dlg, record);
    dlg.open = true;
    this._dialogOpen = true;
  }

  _renderEventDialogView(dlg, record) {
    const calName = this._calendarName(record.entityId);
    const dtLabel = this._formatEventDateTime(record);
    const mapsUrl = record.location
      ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(record.location)
      : '';
    const features = this._calendarFeatures(record.entityId);
    const canDelete = !!(record.uid && (features & this._CAL_FEATURE_DELETE));
    const canUpdate = !!(record.uid && (features & this._CAL_FEATURE_UPDATE));
    dlg.innerHTML = `
      <div class="hd-content">
        <div class="hd-row"><ha-icon icon="mdi:calendar-account"></ha-icon><div class="hd-info">${this._esc(calName)}</div></div>
        <div class="hd-row"><ha-icon icon="mdi:calendar-clock"></ha-icon><div class="hd-info">${this._esc(dtLabel)}</div></div>
        ${record.location ? `<div class="hd-row"><ha-icon icon="mdi:map-marker"></ha-icon><div class="hd-info"><a href="${this._esc(mapsUrl)}" target="_blank" rel="noopener">${this._esc(record.location)}</a></div></div>` : ''}
        ${record.description ? `<div class="hd-desc">${this._esc(record.description)}</div>` : ''}
        ${(canUpdate || canDelete) ? `
        <div class="hd-actions">
          ${canUpdate ? '<button class="hd-btn" id="hd-edit"><ha-icon icon="mdi:pencil"></ha-icon>Edit</button>' : ''}
          ${canDelete ? '<button class="hd-btn hd-btn-danger" id="hd-delete"><ha-icon icon="mdi:trash-can-outline"></ha-icon>Delete</button>' : ''}
        </div>` : ''}
      </div>
    `;
    const editBtn = dlg.querySelector('#hd-edit');
    if (editBtn) editBtn.addEventListener('click', () => this._renderEventEditView(dlg, record));
    const deleteBtn = dlg.querySelector('#hd-delete');
    if (deleteBtn) deleteBtn.addEventListener('click', () => this._renderDeleteConfirmView(dlg, record));
  }

  _renderDeleteConfirmView(dlg, record) {
    const isRecurring = !!record.recurrenceId;
    dlg.innerHTML = `
      <div class="hd-content">
        <div class="hd-confirm-label">${isRecurring ? 'This is a recurring event. What would you like to delete?' : 'Delete this event?'}</div>
        <div class="hd-error" id="hd-error"></div>
        <div class="af-actions">
          <button class="af-btn af-btn-text" id="hd-cancel">Cancel</button>
          ${isRecurring ? `
          <button class="af-btn af-btn-danger" id="hd-del-this">This event</button>
          <button class="af-btn af-btn-danger" id="hd-del-future">This &amp; following</button>
          <button class="af-btn af-btn-danger" id="hd-del-all">All events</button>` : `
          <button class="af-btn af-btn-danger" id="hd-del-this">Delete</button>`}
        </div>
      </div>
    `;
    dlg.querySelector('#hd-cancel').addEventListener('click', () => this._renderEventDialogView(dlg, record));
    dlg.querySelector('#hd-del-this').addEventListener('click', () => this._submitDelete(dlg, record, 'THIS'));
    const futureBtn = dlg.querySelector('#hd-del-future');
    if (futureBtn) futureBtn.addEventListener('click', () => this._submitDelete(dlg, record, 'THISANDFUTURE'));
    const allBtn = dlg.querySelector('#hd-del-all');
    if (allBtn) allBtn.addEventListener('click', () => this._submitDelete(dlg, record, 'ALL'));
  }

  async _submitDelete(dlg, record, scope) {
    const errorEl = dlg.querySelector('#hd-error');
    if (errorEl) errorEl.textContent = '';
    const params = { type: 'calendar/event/delete', entity_id: record.entityId, uid: record.uid };
    if (scope === 'THIS') {
      if (record.recurrenceId) params.recurrence_id = record.recurrenceId;
    } else if (scope === 'THISANDFUTURE') {
      if (record.recurrenceId) params.recurrence_id = record.recurrenceId;
      params.recurrence_range = 'THISANDFUTURE';
    }
    // scope === 'ALL' deletes the whole series by uid alone (no recurrence_id).
    try {
      await this._hass.callWS(params);
      this._closeEventDialog();
      // The same persistent-marker signal the add-event button uses: every day, week and month card (including ones
      // on a tab that isn't showing) drops what it has and loads again.
      window.__hearthlikeCalendarUpdatedAt = Date.now();
      window.dispatchEvent(new CustomEvent('hearthlike-calendar-updated'));
      this._forceRefresh();
    } catch (e) {
      if (errorEl) errorEl.textContent = 'Failed to delete: ' + (e && e.message ? e.message : 'unknown error');
    }
  }

  _renderEventEditView(dlg, record) {
    const s = record.isAllDay ? new Date(record.startRaw + 'T00:00:00') : new Date(record.startRaw);
    // An all-day event ends the day before its (exclusive) end date.
    let endForInput;
    if (record.isAllDay) {
      endForInput = new Date(record.endRaw + 'T00:00:00');
      endForInput.setDate(endForInput.getDate() - 1);
    } else {
      endForInput = new Date(record.endRaw);
    }
    dlg.innerHTML = `
      <div class="af-content">
        <label class="af-field">
          <span class="af-label">Title</span>
          <input class="af-input" id="ef-title" type="text" value="${this._esc(record.title)}" />
        </label>
        <label class="af-checkrow">
          <input type="checkbox" id="ef-allday" ${record.isAllDay ? 'checked' : ''} />
          <span>All day</span>
        </label>
        <div class="af-row">
          <label class="af-field">
            <span class="af-label">Start date</span>
            <input class="af-input" id="ef-start-date" type="date" value="${this._toDateInputValue(s)}" />
          </label>
          <label class="af-field" id="ef-start-time-wrap">
            <span class="af-label">Start time</span>
            <input class="af-input" id="ef-start-time" type="time" value="${this._toTimeInputValue(s)}" />
          </label>
        </div>
        <div class="af-row">
          <label class="af-field">
            <span class="af-label">End date</span>
            <input class="af-input" id="ef-end-date" type="date" value="${this._toDateInputValue(endForInput)}" />
          </label>
          <label class="af-field" id="ef-end-time-wrap">
            <span class="af-label">End time</span>
            <input class="af-input" id="ef-end-time" type="time" value="${this._toTimeInputValue(endForInput)}" />
          </label>
        </div>
        <label class="af-field">
          <span class="af-label">Location</span>
          <input class="af-input" id="ef-location" type="text" value="${this._esc(record.location || '')}" />
        </label>
        <label class="af-field">
          <span class="af-label">Description</span>
          <textarea class="af-input" id="ef-desc" rows="2">${this._esc(record.description || '')}</textarea>
        </label>
        <div class="af-error" id="hd-error"></div>
        <div class="af-actions">
          <button class="af-btn af-btn-text" id="ef-cancel">Cancel</button>
          <button class="af-btn af-btn-filled" id="ef-save">Save</button>
        </div>
      </div>
    `;
    const alldayEl = dlg.querySelector('#ef-allday');
    const startTimeWrap = dlg.querySelector('#ef-start-time-wrap');
    const endTimeWrap = dlg.querySelector('#ef-end-time-wrap');
    const syncAllDay = () => {
      const isAllDay = alldayEl.checked;
      startTimeWrap.style.display = isAllDay ? 'none' : '';
      endTimeWrap.style.display = isAllDay ? 'none' : '';
    };
    alldayEl.addEventListener('change', syncAllDay);
    syncAllDay();
    dlg.querySelector('#ef-cancel').addEventListener('click', () => this._renderEventDialogView(dlg, record));
    dlg.querySelector('#ef-save').addEventListener('click', () => this._submitEditDialog(dlg, record));
  }

  async _submitEditDialog(dlg, record) {
    const errorEl = dlg.querySelector('#hd-error');
    errorEl.textContent = '';
    const title = dlg.querySelector('#ef-title').value.trim();
    const isAllDay = dlg.querySelector('#ef-allday').checked;
    const startDate = dlg.querySelector('#ef-start-date').value;
    const endDate = dlg.querySelector('#ef-end-date').value;
    const startTime = dlg.querySelector('#ef-start-time').value;
    const endTime = dlg.querySelector('#ef-end-time').value;
    const location = dlg.querySelector('#ef-location').value;
    const description = dlg.querySelector('#ef-desc').value;

    if (!title) {
      errorEl.textContent = 'Title is required.';
      return;
    }

    const eventPayload = { summary: title };
    if (description) eventPayload.description = description;
    if (location) eventPayload.location = location;

    if (isAllDay) {
      if (!startDate) {
        errorEl.textContent = 'Start date is required.';
        return;
      }
      const effectiveEnd = endDate && endDate > startDate ? this._addOneDay(endDate) : this._addOneDay(startDate);
      eventPayload.dtstart = startDate;
      eventPayload.dtend = effectiveEnd;
    } else {
      if (!startDate || !startTime || !endDate || !endTime) {
        errorEl.textContent = 'Start and end date/time are required.';
        return;
      }
      const startDt = new Date(startDate + 'T' + startTime + ':00');
      const endDt = new Date(endDate + 'T' + endTime + ':00');
      if (endDt <= startDt) {
        errorEl.textContent = 'End must be after start.';
        return;
      }
      eventPayload.dtstart = this._toISOWithOffset(startDt);
      eventPayload.dtend = this._toISOWithOffset(endDt);
    }

    const params = {
      type: 'calendar/event/update',
      entity_id: record.entityId,
      uid: record.uid,
      event: eventPayload,
    };
    if (record.recurrenceId) params.recurrence_id = record.recurrenceId;

    try {
      await this._hass.callWS(params);
      this._closeEventDialog();
      window.__hearthlikeCalendarUpdatedAt = Date.now();
      window.dispatchEvent(new CustomEvent('hearthlike-calendar-updated'));
      this._forceRefresh();
    } catch (e) {
      errorEl.textContent = 'Failed to save: ' + (e && e.message ? e.message : 'unknown error');
    }
  }

  // Places one column's timed events on the grid: overlapping events share the width side by side.
  _layoutEvents(column, hourStart, hourEnd, pxPerHour) {
    const gridStartMin = hourStart * 60;
    const gridEndMin = hourEnd * 60;
    const dayStart = this._selectedDate;
    const raw = this._collectRawEvents(column).filter((e) => !e.isAllDay);
    const items = [];
    for (const e of raw) {
      const s = new Date(e.startRaw);
      const en = new Date(e.endRaw);
      let startMin = Math.round((s - dayStart) / 60000);
      let endMin = Math.round((en - dayStart) / 60000);
      if (endMin <= gridStartMin || startMin >= gridEndMin) continue;
      const trueStartMin = startMin;
      const trueEndMin = endMin;
      // Clipped to the hours shown; a zero-length event gets 15 minutes.
      startMin = Math.max(startMin, gridStartMin);
      endMin = Math.min(endMin, gridEndMin);
      if (endMin <= startMin) endMin = startMin + 15;
      items.push({ ...e, startMin, endMin, trueStartMin, trueEndMin });
    }
    items.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

    // Clusters of events that overlap each other, each laid out in as few sub-columns as it needs.
    const clusters = [];
    let cluster = [];
    let clusterEnd = -Infinity;
    for (const item of items) {
      if (cluster.length && item.startMin >= clusterEnd) {
        clusters.push(cluster);
        cluster = [];
        clusterEnd = -Infinity;
      }
      cluster.push(item);
      clusterEnd = Math.max(clusterEnd, item.endMin);
    }
    if (cluster.length) clusters.push(cluster);

    const laidOut = [];
    for (const group of clusters) {
      const colEnds = [];
      for (const item of group) {
        let placed = false;
        for (let i = 0; i < colEnds.length; i++) {
          if (colEnds[i] <= item.startMin) {
            item._col = i;
            colEnds[i] = item.endMin;
            placed = true;
            break;
          }
        }
        if (!placed) {
          item._col = colEnds.length;
          colEnds.push(item.endMin);
        }
      }
      const colCount = colEnds.length;
      for (const item of group) {
        laidOut.push({
          title: item.title,
          startMin: item.trueStartMin,
          endMin: item.trueEndMin,
          top: ((item.startMin - gridStartMin) / 60) * pxPerHour,
          // Short events get a readable minimum, which shrinks with the hours on a compact grid.
          height: Math.max(((item.endMin - item.startMin) / 60) * pxPerHour, pxPerHour >= 72 ? 72 : Math.max(pxPerHour / 2, 16)),
          leftPct: (item._col / colCount) * 100,
          widthPct: (1 / colCount) * 100,
          color: this._colorFor(item.entityId, column.color),
          entityId: item.entityId,
          description: item.description,
          location: item.location,
          startRaw: item.startRaw,
          endRaw: item.endRaw,
          uid: item.uid,
          recurrenceId: item.recurrenceId,
          rrule: item.rrule,
        });
      }
    }
    return laidOut;
  }

  // Left and width (CSS calc strings) of a box spanning `span` of `count` columns that are `gap` px apart.
  _colSpanBox(count, gap, index, span) {
    const colWidth = `(100% - ${(count - 1) * gap}px) / ${count}`;
    return {
      left: `calc(${index} * (${colWidth}) + ${index * gap}px)`,
      width: `calc((${colWidth}) * ${span} + ${(span - 1) * gap}px)`,
    };
  }

  // The all-day events on the selected day, each once however many columns share its calendar, with the columns it
  // spans and a lane (row) in the all-day area.
  _mergedAllDayEvents() {
    const columns = this._getColumns();
    const ymd = this._localYMD(this._selectedDate);
    const merged = new Map();
    columns.forEach((col, colIdx) => {
      for (const entityId of col.entities) {
        const events = (this._events && this._events[entityId]) || [];
        for (const e of events) {
          const isAllDay = !!(e.start && e.start.date && !e.start.dateTime);
          if (!isAllDay) continue;
          const startYMD = e.start.date;
          const endYMD = e.end.date;
          if (!(startYMD <= ymd && ymd < endYMD)) continue;
          const title = e.summary || '(untitled)';
          const key = entityId + '|' + title + '|' + startYMD;
          if (merged.has(key)) {
            const item = merged.get(key);
            item.minIdx = Math.min(item.minIdx, colIdx);
            item.maxIdx = Math.max(item.maxIdx, colIdx);
          } else {
            merged.set(key, {
              title,
              color: this._colorFor(entityId, col.color),
              minIdx: colIdx,
              maxIdx: colIdx,
              entityId,
              description: e.description || '',
              location: e.location || '',
              startRaw: startYMD,
              endRaw: endYMD,
              uid: e.uid || null,
              recurrenceId: e.recurrence_id || null,
              rrule: e.rrule || null,
            });
          }
        }
      }
    });
    const items = Array.from(merged.values());
    items.sort((a, b) => a.minIdx - b.minIdx || a.maxIdx - b.maxIdx);
    const laneEnds = [];
    for (const item of items) {
      let placed = false;
      for (let i = 0; i < laneEnds.length; i++) {
        if (laneEnds[i] < item.minIdx) {
          item.lane = i;
          laneEnds[i] = item.maxIdx;
          placed = true;
          break;
        }
      }
      if (!placed) {
        item.lane = laneEnds.length;
        laneEnds.push(item.maxIdx);
      }
    }
    return { items, laneCount: laneEnds.length };
  }

  // What the event dialog needs to know about an event on screen.
  _dialogRecord(item, isAllDay) {
    return {
      title: item.title,
      isAllDay,
      entityId: item.entityId,
      description: item.description,
      location: item.location,
      startRaw: item.startRaw,
      endRaw: item.endRaw,
      uid: item.uid,
      recurrenceId: item.recurrenceId,
      rrule: item.rrule,
    };
  }

  _render() {
    if (!this._config || !this.shadowRoot) return;
    this._stale = !!this._inactive;
    if (this._stale) return;
    if (this._dialogOpen) return;
    const cfg = this._config;
    const columns = this._getColumns();
    const hourStart = cfg.hour_start;
    const hourEnd = cfg.hour_end;
    const pxPerHour = this._pxPerHour || cfg.px_per_hour || 64;
    const gridHeight = (hourEnd - hourStart) * pxPerHour;
    const dateLabel = this._selectedDate.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    const isPastDay = this._selectedDate.getTime() < this._startOfDay(new Date()).getTime();
    const now = new Date();
    const nowMin = 60 * now.getHours() + now.getMinutes();
    const hours = [];
    for (let h = hourStart; h <= hourEnd; h++) hours.push(h);

    // A person's header can be left out (the dashboard's badges are the headers); the other columns keep theirs.
    const showHeader = (col) => !(col.person && cfg.person_headers === false);
    const anyHeader = columns.some(showHeader);
    const headers = columns
      .map((col) => !showHeader(col) ? '<div class="col-header"></div>' : `
      <div class="col-header">${col.photo ? `<img class="col-avatar" src="${this._esc(col.photo)}" alt="">` : `<span class="dot" style="background:${this._esc(col.color)}"></span>`}<span class="col-name">${this._esc(col.name)}</span></div>`)
      .join('');

    // Everything that opens the event dialog gets an index into this list.
    this._dialogRecords = [];
    const allDay = this._mergedAllDayEvents();
    const allDayHeight = allDay.laneCount ? 57 * allDay.laneCount + 5 * (allDay.laneCount - 1) : 0;
    const allDayBoxes = allDay.items
      .map((item) => {
        const { left, width } = this._colSpanBox(columns.length, 15, item.minIdx, item.maxIdx - item.minIdx + 1);
        const idx = this._dialogRecords.length;
        this._dialogRecords.push(this._dialogRecord(item, true));
        return `
      <div class="allday-box" data-idx="${idx}" style="top:${62 * item.lane}px;left:${left};width:${width};height:57px;background:${this._esc(item.color)}">
        ${this._iconHtml(this._iconFor(item.entityId))}${this._esc(item.title)}
      </div>`;
      })
      .join('');
    const allDayRow = allDay.items.length
      ? `<div class="allday-row">
          <div class="spacer allday-label">All-Day</div>
          <div class="allday-flex" style="height:${allDayHeight}px">${allDayBoxes}</div>
        </div>`
      : '';

    const hourLabels = hours
      // A grid sized to fit leaves no room under the last line, so it gets no label.
      .filter((h) => !cfg.visible_hours || h < hourEnd)
      .map((h) => `<div class="hour-label" style="top:${(h - hourStart) * pxPerHour}px">${this._formatHour(h)}</div>`)
      .join('');
    const hourLines = hours.map((h) => `<div class="hline" style="top:${(h - hourStart) * pxPerHour}px"></div>`).join('');

    const columnBodies = columns
      .map((col) => {
        const events = this._layoutEvents(col, hourStart, hourEnd, pxPerHour)
          .map((e) => {
            // Events that already ended today are dimmed.
            const isPast = this._pinnedToday && e.endMin <= nowMin;
            const gap = e.widthPct < 100 ? 1 : 0;
            const idx = this._dialogRecords.length;
            this._dialogRecords.push(this._dialogRecord(e, false));
            return `
          <div class="event${isPast ? ' past' : ''}${e.height < 44 ? ' small' : ''}" data-idx="${idx}" style="top:${e.top}px;height:${e.height}px;left:calc(${e.leftPct}% + ${gap}px);width:calc(${e.widthPct}% - ${2 * gap}px);background:${this._esc(e.color)}">
            <div class="event-title">${this._iconHtml(this._iconFor(e.entityId))}${this._esc(e.title)}</div>
            <div class="event-time">${this._formatTime(e.startMin)} – ${this._formatTime(e.endMin)}</div>
          </div>`;
          })
          .join('');
        return `<div class="col-body">${events}</div>`;
      })
      .join('');

    let nowLine = '';
    if (this._pinnedToday && nowMin >= 60 * hourStart && nowMin <= 60 * hourEnd) {
      nowLine = `<div class="now-line" style="top:${((nowMin - 60 * hourStart) / 60) * pxPerHour}px"><span class="now-dot"></span></div>`;
    }

    this.shadowRoot.innerHTML = `
      <style>
        :host { display:block; height:100%; }
        ha-card { height:100%; min-height:var(--hearthlike-view-min-height, 400px); box-sizing:border-box; padding:12px 16px 12px; overflow:hidden; display:flex; flex-direction:column; background:transparent; box-shadow:none; }
        .topbar { flex:none; display:flex; align-items:center; justify-content:center; gap:14px; margin-bottom:6px; }
        .nav { background:none; border:none; color:var(--secondary-text-color); font-size:clamp(16px, 1.8vmin, 26px); line-height:1; cursor:pointer; padding:4px 8px; }
        .nav:hover { color:var(--primary-text-color); }
        .date-block { display:flex; align-items:center; gap:10px; }
        .date-label { font-size:clamp(16px, 1.8vmin, 26px); font-weight:500; color:var(--primary-text-color); }
        .today-btn { font-size:clamp(9px, 1vmin, 13px); padding:2px 10px; border-radius:12px; border:1px solid var(--divider-color); background:none; color:var(--primary-color, #378ADD); cursor:pointer; }
        .headers-row { flex:none; display:flex; margin-bottom:4px; align-items:center; }
        .headers-row .spacer { width:52px; flex:none; }
        .headers-flex { flex:1; display:flex; gap:15px; }
        .col-header { flex:1; min-width:0; display:flex; align-items:center; justify-content:center; gap:6px; padding:2px 8px; }
        .allday-row { flex:none; display:flex; margin-bottom:6px; }
        .allday-row .spacer { width:52px; flex:none; }
        .allday-label { display:flex; align-items:center; justify-content:center; text-align:center; line-height:1.1; font-size:clamp(11px, 1.3vmin, 16px); font-weight:800; color:var(--secondary-text-color); }
        .allday-flex { flex:1; position:relative; }
        .allday-box { position:absolute; border-radius:3px; box-sizing:border-box; font-size:var(--hearthlike-event-title-size, 14px); font-weight:800; line-height:1.25; padding:10px 10px 10px 15px; white-space:normal; overflow:hidden; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; text-overflow:ellipsis; color:#fff; }
        .dot { width:8px; height:8px; border-radius:50%; flex:none; }
        .col-avatar { width:clamp(22px, 3.2vmin, 38px); height:clamp(22px, 3.2vmin, 38px); border-radius:50%; object-fit:cover; flex:none; }
        .col-name { font-size:clamp(11px, 1.3vmin, 16px); font-weight:500; color:var(--primary-text-color); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .grid-scroll { flex:1 1 0; min-height:0; overflow-y:auto; overflow-x:hidden; -webkit-overflow-scrolling:touch; scrollbar-width:thin; }
        .grid-wrap { display:flex; position:relative; }
        .hour-col { position:relative; width:52px; flex:none; }
        .hour-label { position:absolute; right:8px; white-space:nowrap; transform:translateY(4px); font-size:clamp(11px, 1.3vmin, 16px); font-weight:800; color:var(--secondary-text-color); }
        .cols-wrap { position:relative; flex:1; display:flex; gap:15px; border-top:1px solid var(--divider-color, rgba(127,127,127,0.3)); }
        .hour-lines { position:absolute; left:0; right:0; top:0; bottom:0; pointer-events:none; z-index:0; }
        .hline { position:absolute; left:0; right:0; border-top:1px solid var(--divider-color, rgba(127,127,127,0.3)); }
        .col-body { position:relative; flex:1; min-width:0; z-index:1; }
        .event { position:absolute; border-radius:3px; padding:5px 8px 5px 10px; box-sizing:border-box; overflow:hidden; }
        .evicon { display:inline-block; width:1.15em; height:1.15em; margin-right:0.35em; vertical-align:-0.2em; --mdc-icon-size:1.15em; object-fit:contain; } span.evicon { width:auto; height:auto; line-height:1; vertical-align:baseline; } ha-icon.evicon { display:inline-flex; align-items:center; justify-content:center; line-height:0; } .evpic { border-radius:50%; object-fit:cover; } .event-title { font-size:var(--hearthlike-event-title-size, 14px); font-weight:800; line-height:1.25; color:#fff; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; white-space:normal; overflow:hidden; text-overflow:ellipsis; }
        .event-time { font-size:var(--hearthlike-event-time-size, 11.9px); font-weight:500; color:rgba(255,255,255,0.85); margin-bottom:2px; }
        .now-line { position:absolute; left:0; right:0; height:0; border-top:2px solid #e24b4a; z-index:5; }
        .now-dot { position:absolute; left:-4px; top:-4px; width:8px; height:8px; border-radius:50%; background:#e24b4a; }
        .day-content { flex:1 1 auto; min-height:0; display:flex; flex-direction:column; }
        .day-content.past-day { opacity:0.3; }
        .event.small { padding-top:1px; padding-bottom:1px; }
        .event.small .event-title { -webkit-line-clamp:1; font-size:min(12px, var(--hearthlike-event-title-size, 14px)); }
        .event.small .event-time { display:none; }
        .event.past { filter:brightness(0.5); }
        :host([light]) .event.past { filter:saturate(0.45); opacity:0.7; }
        :host([light]) .day-content.past-day { filter:saturate(0.45); opacity:0.65; }
        .event, .allday-box { cursor:pointer; }
        .hd-content { padding:20px 24px 24px; color:var(--primary-text-color); font-size:14px; }
        .hd-row { display:flex; align-items:center; gap:8px; margin:0 0 8px; }
        .hd-row ha-icon { color:var(--primary-text-color); flex:none; width:20px; height:22px; --mdc-icon-size:20px; display:flex; align-items:center; justify-content:center; }
        .hd-info { font-size:14px; }
        .hd-info a { color:var(--primary-text-color); text-decoration:none; }
        .hd-desc { font-size:14px; color:var(--primary-text-color); white-space:normal; border-top:1px solid var(--divider-color); padding-top:16px; margin-top:16px; }
        .hd-actions { display:flex; gap:8px; margin-top:16px; padding-top:16px; border-top:1px solid var(--divider-color); }
        .hd-btn { display:flex; align-items:center; gap:6px; font:inherit; font-size:14px; font-weight:600; padding:8px 14px; border-radius:6px; border:1px solid var(--divider-color); background:none; color:var(--primary-color, #378ADD); cursor:pointer; }
        .hd-btn ha-icon { width:18px; height:18px; --mdc-icon-size:18px; display:flex; align-items:center; justify-content:center; }
        .hd-btn-danger { color:#e24b4a; border-color:#e24b4a; }
        .hd-error { color:#e24b4a; font-size:13px; min-height:16px; margin-top:8px; }
        .hd-confirm-label { font-size:15px; color:var(--primary-text-color); margin-bottom:4px; }
        .af-content { display:flex; flex-direction:column; gap:14px; padding:20px 24px 4px; min-width:280px; color:var(--primary-text-color); }
        .af-row { display:flex; gap:12px; }
        .af-row .af-field { flex:1; }
        .af-field { display:flex; flex-direction:column; gap:4px; font-size:13px; }
        .af-label { color:var(--secondary-text-color); }
        .af-input { font:inherit; font-size:15px; padding:6px 8px; border-radius:6px; border:1px solid var(--divider-color); background:var(--card-background-color, #1c1c1c); color:var(--primary-text-color); }
        .af-checkrow { display:flex; align-items:center; gap:8px; font-size:14px; }
        .af-error { color:#e24b4a; font-size:13px; min-height:16px; }
        .af-actions { display:flex; justify-content:flex-end; gap:8px; padding:8px 0 4px; flex-wrap:wrap; }
        .af-btn { font:inherit; font-size:14px; font-weight:600; padding:8px 16px; border-radius:6px; border:none; cursor:pointer; }
        .af-btn-text { background:none; color:var(--primary-color, #378ADD); }
        .af-btn-filled { background:var(--primary-color, #378ADD); color:#fff; }
        .af-btn-danger { background:#e24b4a; color:#fff; }
      </style>
      <ha-card>
        <div class="topbar">
          <button class="nav" id="prev">&#8249;</button>
          <div class="date-block">
            <div class="date-label">${dateLabel}</div>
            ${this._pinnedToday ? '' : '<button class="today-btn" id="today">Today</button>'}
          </div>
          <button class="nav" id="next">&#8250;</button>
        </div>
        <div class="day-content${isPastDay ? ' past-day' : ''}">
          ${anyHeader ? `<div class="headers-row">
            <div class="spacer"></div>
            <div class="headers-flex">${headers}</div>
          </div>` : ''}
          ${allDayRow}
          <div class="grid-scroll">
            <div class="grid-wrap">
              <div class="hour-col" style="height:${gridHeight}px">${hourLabels}</div>
              <div class="cols-wrap" style="height:${gridHeight}px">
                <div class="hour-lines">${hourLines}</div>
                ${columnBodies}
                ${nowLine}
              </div>
            </div>
          </div>
        </div>
      </ha-card>
    `;
    this.shadowRoot.getElementById('prev').addEventListener('click', () => this._shiftDay(-1));
    this.shadowRoot.getElementById('next').addEventListener('click', () => this._shiftDay(1));
    const todayBtn = this.shadowRoot.getElementById('today');
    if (todayBtn) todayBtn.addEventListener('click', () => this._goToday());
    this.shadowRoot.querySelectorAll('.event[data-idx], .allday-box[data-idx]').forEach((el) => {
      el.addEventListener('click', () => {
        this._openEventDialog(this._dialogRecords[parseInt(el.getAttribute('data-idx'), 10)]);
      });
    });

    const scroller = this.shadowRoot.querySelector('.grid-scroll');
    if (scroller) {
      // Sizes the hours to the card, then scrolls: to the current time until the viewer scrolls, after that
      // to where they left it.
      const fit = () => {
        // Capped at the viewport: in a container without a fixed height the grid's own height would
        // otherwise feed back into px-per-hour and grow without bound.
        const height = Math.min(scroller.clientHeight, window.innerHeight);
        if (height <= 0) return;
        const wanted = this._computeDynamicPxPerHour(height);
        if (Math.abs(wanted - pxPerHour) > (this._config.visible_hours ? 0.25 : 1)) {
          this._pxPerHour = wanted;
          this._render();
          return;
        }
        const followNow = !this._userScrolled || this._lastScrollTop == null;
        const nowY = ((nowMin - 60 * hourStart) / 60) * pxPerHour;
        const maxScroll = Math.max(0, gridHeight - height);
        // The current time in the middle, rounded to a whole hour so the lines stay put.
        const centered = Math.max(0, Math.min(Math.round(Math.max(0, Math.min(nowY - height / 2, maxScroll)) / pxPerHour) * pxPerHour, maxScroll));
        const top = followNow ? centered : Math.max(0, Math.min(this._lastScrollTop, maxScroll));
        scroller.scrollTop = top;
        this._lastScrollTop = top;
      };
      requestAnimationFrame(fit);
      if (this._resizeObserver) this._resizeObserver.disconnect();
      this._resizeObserver = new ResizeObserver(() => fit());
      this._resizeObserver.observe(scroller);
      // Recorded as it happens: a view that was just hidden can't be asked where it was.
      scroller.addEventListener('scroll', () => {
        if (scroller.clientHeight > 0) this._lastScrollTop = scroller.scrollTop;
      }, { passive: true });
      ['wheel', 'touchstart', 'pointerdown'].forEach((type) => {
        scroller.addEventListener(type, () => {
          this._userScrolled = true;
        }, { passive: true });
      });
    }
  }
}
if (!customElements.get('hearthlike-day-card')) customElements.define('hearthlike-day-card', HearthlikeDayCard);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'hearthlike-day-card'))
  window.customCards.push({
    type: 'hearthlike-day-card',
    name: 'HearthLike Day Card',
    description: 'Per-person hourly day view inspired by Hearth Display',
  });

class HearthlikeDayCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = config || {};
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._calendars) this._calendars.hass = hass;
  }

  // Set by the calendar card editor, which keeps the calendars and the week start in its own tabs.
  set embedded(on) {
    this._embedded = !!on;
    if (this._calendars) this._applyEmbedded();
  }

  _applyEmbedded() {
    this.shadowRoot.querySelectorAll('.hde-cals').forEach((el) => {
      el.hidden = !!this._embedded;
    });
  }

  _emitChange() {
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: this._config },
      bubbles: true,
      composed: true,
    }));
  }

  // Set a top-level option, or drop it when empty so the default applies.
  _setOption(key, value) {
    const config = { ...this._config };
    if (value === '' || value === undefined) delete config[key];
    else config[key] = value;
    this._config = config;
    this._emitChange();
    this._render();
  }

  _render() {
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    if (!this._calendars) this._build();
    const hours = this.shadowRoot.getElementById('hde-hours');
    const wanted = Number(this._config.visible_hours) > 0 ? String(Number(this._config.visible_hours)) : '';
    // A number set in YAML that isn't in the list still shows as itself.
    if (wanted && ![...hours.options].some((o) => o.value === wanted)) hours.add(new Option(wanted + ' hours', wanted));
    hours.value = wanted;
    this._calendars.value = this._config.calendars || [];
  }

  _build() {
    this.shadowRoot.innerHTML = `
      <style>
        .hde-wrap { display:flex; flex-direction:column; gap:10px; padding:8px 0; }
        .hde-field { display:flex; flex-direction:column; gap:4px; font-size:14px; color:var(--primary-text-color); }
        .hde-field select, .hde-field input { font:inherit; padding:8px; border-radius:6px; border:1px solid var(--divider-color); background:var(--card-background-color); color:var(--primary-text-color); }
        .hde-field[hidden], .hde-cals[hidden] { display:none; }
      </style>
      <div class="hde-wrap">
        <label class="hde-field">Hours on screen at once
          <select id="hde-hours">
            <option value="">Automatic, by screen height (default)</option>
            <option value="8">8 hours</option>
            <option value="12">12 hours</option>
            <option value="16">16 hours</option>
            <option value="24">The whole day, without scrolling</option>
          </select>
        </label>
        <div class="hde-cals"><hearthlike-calendars-editor></hearthlike-calendars-editor></div>
      </div>
    `;
    this._calendars = this.shadowRoot.querySelector('hearthlike-calendars-editor');
    if (this._hass) this._calendars.hass = this._hass;
    this._calendars.addEventListener('calendars-changed', (ev) => {
      ev.stopPropagation();
      const config = { ...this._config };
      if (ev.detail.value.length) config.calendars = ev.detail.value;
      else delete config.calendars;
      this._config = config;
      this._emitChange();
    });
    this.shadowRoot.getElementById('hde-hours').addEventListener('change', (ev) => this._setOption('visible_hours', Number(ev.target.value) || ''));
    this._applyEmbedded();
  }
}
if (!customElements.get('hearthlike-day-card-editor')) customElements.define('hearthlike-day-card-editor', HearthlikeDayCardEditor);

// Version banner. dist/build.sh fills in the version from CHANGELOG.md; unbundled or unreleased shows "dev".
console.info(
  '%c HEARTHLIKE-DAY-CARD %c ' + ('__HEARTHLIKE_VERSION__'.startsWith('__') ? 'dev' : 'v__HEARTHLIKE_VERSION__') + ' ',
  'color:#fff;background:#03a9f4;font-weight:700;',
  'color:#03a9f4;background:#fff;font-weight:700;'
);
