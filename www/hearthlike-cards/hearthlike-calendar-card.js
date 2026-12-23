// hearthlike-calendar-card.js
//
// Combines hearthlike-day-card, hearthlike-week-card, hearthlike-month-card, and the
// floating "+" add-event button into a single custom card with its own
// internal Day/Weekly/Monthly tab bar, replacing both the third-party
// `custom:tabbed-card` wrapper AND the separate `hearthlike-fab-card`.
//
// Why this exists: hearthlike-day-card, hearthlike-week-card, and hearthlike-month-card
// each already ship a fully working getConfigElement()-based visual editor
// (HearthlikeDayCardEditor / HearthlikeWeekCardEditor / HearthlikeMonthCardEditor), but
// those editors were unreachable through Home Assistant's dashboard GUI
// because the cards were nested inside tabs[N].card of a third-party
// tabbed-card. tabbed-card's own "Edit" dialog only offers a blank Config
// tab plus a raw YAML code editor for the *entire* tabs array - it does not
// delegate to each nested card's own editor. Consolidating all three views
// into one first-party card removes that wrapper entirely, so this card's
// own getConfigElement() is what HA's "Edit" action actually reaches.
//
// The "+" FAB used to be a wholly separate card (hearthlike-fab-card) sharing
// the same view_layout grid-area as this card, purely so it could float on
// top of whichever tab was showing. That worked visually, but in Home
// Assistant's dashboard edit mode both cards' invisible "Edit" overlays
// occupy the exact same screen region, so clicking "Edit" was ambiguous -
// whichever card happened to be later in the view's card list intercepted
// the click, sometimes opening the wrong card's editor entirely. Folding
// the FAB directly into this card removes the overlap (and the second
// card) altogether: there is now only one card, one "Edit" affordance, and
// one place to configure everything.
//
// Internally the Day/Weekly/Monthly panes still don't reimplement any
// rendering logic - they simply instantiate the existing <hearthlike-day-card>,
// <hearthlike-week-card>, and <hearthlike-month-card> elements (already registered
// as custom elements by their own scripts, which must also be loaded as
// Lovelace resources) as children, forward hass/config to each, and
// show/hide them based on which tab is active. The add-event dialog logic
// below is a direct copy of hearthlike-fab-card's implementation, just wired up
// to this card's own config/hass instead of a standalone element.
//
// Config shape. Calendars are listed once, for every view:
//
// type: custom:hearthlike-calendar-card
// calendars:                      # omit to show every calendar known to Home Assistant
//   - entity: calendar.family
//     name: Family                # optional, defaults to the calendar's own name
//     color: '#378ADD'            # optional, otherwise one is picked for you
//     icon: mdi:home              # optional, shown before event titles
//     person: person.sam          # optional: in Sam's Day column and filter group; a list puts it in each person's
//                                 # (person: [person.sam, person.alex])
//     group: Kids                 # optional: a Day column and filter group that is not a person
//     shared: true                # optional: shown in every Day column
// people:                         # optional: order (and name) of the Day columns
//   - entity: person.sam
// week_start: sunday              # sunday (default) | monday | saturday
// person_headers: true            # false: no name and photo over each person's Day column (the dashboard's badges do it)
// keep_hidden_people: false       # true: a person hidden with the filter keeps an empty Day column
// cache_events: false             # true: keep the last loaded events in this browser and show them right after a
//                                 # reload (stores event details on every device that opens the dashboard)
// day:                            # options for one view only
//   hour_start: 0
//   hour_end: 24
//   px_per_hour: 64
//   visible_hours: 24            # hours that fit on screen at once (24 = whole day); omit to size by screen height
// week:
//   layout: grid                  # grid (default) | list
// month:
//   layout: events                # events (default) | dots
//   weeks: 13
// default_view: day               # which tab shows first: day | week | month (default day)
// idle_timeout: 120               # seconds without touching the card before it returns to
//                                 # default_view and today's date; omit or 0 to never reset
//
// The filter button at the right of the tab bar hides and shows calendars (and whole people) on
// every view; the choice is kept in this browser.

class HearthlikeCalendarCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement('hearthlike-calendar-card-editor');
  }

  static getStubConfig() {
    return {};
  }

  _DEFAULT_PALETTE = ['#378ADD', '#E67E22', '#8E44AD', '#27AE60', '#E74C3C', '#16A085', '#F39C12', '#2980B9'];

  setConfig(config) {
    if (!config) throw new Error('Invalid configuration');
    this._config = config;
    this._activeTab = this._activeTab || this._defaultView();
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this._render();
    this._armIdle();
  }

  _defaultView() {
    const v = this._config && this._config.default_view;
    return v === 'week' || v === 'month' ? v : 'day';
  }

  // ---- idle reset: after `idle_timeout` seconds with no interaction, go back to default_view and today ----

  _noteActivity() {
    this._dirty = true;
    this._armIdle();
  }

  _armIdle() {
    clearTimeout(this._idleTimer);
    this._idleTimer = null;
    const secs = Number(this._config && this._config.idle_timeout);
    if (!(secs > 0) || !this._dirty) return;
    this._idleTimer = setTimeout(() => this._onIdle(), secs * 1000);
  }

  _onIdle() {
    this._idleTimer = null;
    if (this._dialogOpen) { this._armIdle(); return; }
    this._dirty = false;
    // Reset while every view is asleep, so only the one then shown loads, once.
    [this._dayCard, this._weekCard, this._monthCard].forEach((card) => card && (card.active = false));
    if (this._dayCard && this._dayCard._goToday) this._dayCard._goToday();
    if (this._weekCard && this._weekCard._goThisWeek) this._weekCard._goThisWeek();
    if (this._monthCard && this._monthCard._goThisMonth) this._monthCard._goThisMonth();
    this._setActiveTab(this._defaultView());
  }

  disconnectedCallback() {
    clearTimeout(this._idleTimer);
    this._idleTimer = null;
    this._wasRemoved = true;
  }

  set hass(hass) {
    this._hass = hass;
    if (this._dayCard) this._dayCard.hass = hass;
    if (this._weekCard) this._weekCard.hass = hass;
    if (this._monthCard) this._monthCard.hass = hass;
  }

  get hass() {
    return this._hass;
  }

  getCardSize() {
    return 8;
  }

  connectedCallback() {
    if (this._config) this._render();
    if (this._wasRemoved) {
      this._wasRemoved = false;
      [this._dayCard, this._weekCard, this._monthCard].forEach((card) => card && card.resume && card.resume());
    }
    this._armIdle();
  }

  // ---- Add Event FAB + dialog (ported from hearthlike-fab-card.js) ----

  _esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  _pad(n) {
    return String(n).padStart(2, '0');
  }

  _todayStr() {
    const d = new Date();
    return d.getFullYear() + '-' + this._pad(d.getMonth() + 1) + '-' + this._pad(d.getDate());
  }

  _nowTimeStr() {
    const d = new Date();
    let mins = d.getMinutes() < 30 ? 30 : 0;
    let hour = d.getHours() + (d.getMinutes() < 30 ? 0 : 1);
    if (hour > 23) hour = 23;
    return this._pad(hour) + ':' + this._pad(mins);
  }

  _addOneDay(ymd) {
    const d = new Date(ymd + 'T00:00:00');
    d.setDate(d.getDate() + 1);
    return d.getFullYear() + '-' + this._pad(d.getMonth() + 1) + '-' + this._pad(d.getDate());
  }

  // The configured calendars, or one entry per calendar known to Home Assistant, in the same order and
  // colors the views use.
  _calendars() {
    const configured = Array.isArray(this._config.calendars) ? this._config.calendars.filter((c) => c && c.entity) : [];
    // Without a color of its own, a calendar gets one from the palette by its place in the list, as in the views.
    if (configured.length) return configured.map((c, i) => (c.color ? c : { ...c, color: this._DEFAULT_PALETTE[i % this._DEFAULT_PALETTE.length] }));
    if (!this._hass) return [];
    return Object.keys(this._hass.states)
      .filter((id) => id.startsWith('calendar.'))
      .sort()
      .map((entity, i) => ({ entity, color: this._DEFAULT_PALETTE[i % this._DEFAULT_PALETTE.length] }));
  }

  _friendlyName(id) {
    const st = this._hass && this._hass.states[id];
    return (st && st.attributes && st.attributes.friendly_name) || id;
  }

  // The Add Event list: the calendars the views show that can take new events (the calendar's own
  // supported_features says so), except those set to `add: false`.
  _calendarEntities() {
    if (!this._hass) return [];
    const CREATE_EVENT = 1;
    return this._calendars()
      .filter((c) => c.add !== false && this._hass.states[c.entity])
      .filter((c) => (this._hass.states[c.entity].attributes.supported_features || 0) & CREATE_EVENT)
      .map((c) => ({ id: c.entity, name: c.name || this._friendlyName(c.entity) }));
  }

  // ---- filter: hide calendars, or whole people and groups (Day columns), on every view ----

  _loadHidden() {
    this._hidden = [];
    this._hiddenColumns = [];
    try {
      const saved = JSON.parse(localStorage.getItem('hearthlike-hidden-calendars') || 'null');
      if (saved && Array.isArray(saved.calendars)) this._hidden = saved.calendars;
      if (saved && Array.isArray(saved.columns)) this._hiddenColumns = saved.columns;
    } catch (e) {
      // Nothing usable saved: show everything.
    }
  }

  _setHidden(calendars, columns) {
    this._hidden = calendars;
    this._hiddenColumns = columns;
    try {
      if (calendars.length || columns.length) localStorage.setItem('hearthlike-hidden-calendars', JSON.stringify({ calendars, columns }));
      else localStorage.removeItem('hearthlike-hidden-calendars');
    } catch (e) {
      // Private browsing: the filter just isn't remembered.
    }
    this._applyHidden();
    this._renderFilter();
    window.dispatchEvent(new CustomEvent('hearthlike-filter-changed'));
  }

  // The Day columns a calendar belongs to: each of its people, and its group.
  _columnKeys(cal) {
    if (cal.shared) return [];
    const keys = [].concat(cal.person || []).filter(Boolean);
    if (cal.group) keys.push('group:' + cal.group);
    return keys;
  }

  _applyHidden() {
    // Week and month have no columns: a calendar is hidden when it is, or when every column it is in is.
    const hidden = this._calendars()
      .filter((cal) => {
        const keys = this._columnKeys(cal);
        return this._hidden.includes(cal.entity) || (keys.length > 0 && keys.every((k) => this._hiddenColumns.includes(k)));
      })
      .map((cal) => cal.entity);
    if (this._dayCard) this._dayCard.setHidden(this._hidden, this._hiddenColumns);
    if (this._weekCard) this._weekCard.hiddenCalendars = hidden;
    if (this._monthCard) this._monthCard.hiddenCalendars = hidden;
    const btn = this.shadowRoot && this.shadowRoot.getElementById('filter-btn');
    if (btn) btn.classList.toggle('on', this._hidden.length > 0 || this._hiddenColumns.length > 0);
  }

  // The filter's groups: people in the "people" order, other people, then named groups. Each lists its calendars
  // (a calendar with several people is under each). Calendars with no person or group, and shared ones, are "loose".
  _filterGroups() {
    const people = Array.isArray(this._config.people) ? this._config.people : [];
    const loose = [];
    const byKey = new Map();
    // Listed people always have a Day column, so they are in the filter too (even with no calendars).
    people.forEach((p) => { if (p && p.entity) byKey.set(p.entity, []); });
    this._calendars().forEach((cal) => {
      const keys = this._columnKeys(cal);
      if (!keys.length) loose.push(cal);
      keys.forEach((key) => {
        if (!byKey.has(key)) byKey.set(key, []);
        byKey.get(key).push(cal);
      });
    });
    const rank = (key) => {
      if (key.startsWith('group:')) return 1e6;
      const i = people.findIndex((p) => p && p.entity === key);
      return i < 0 ? 1e3 : i;
    };
    const groups = [...byKey.keys()].sort((a, b) => rank(a) - rank(b)).map((key) => {
      if (key.startsWith('group:')) return { key, name: key.slice(6), photo: '', calendars: byKey.get(key) };
      const p = people.find((x) => x && x.entity === key);
      const st = this._hass && this._hass.states[key];
      return {
        key,
        name: (p && p.name) || this._friendlyName(key),
        photo: (st && st.attributes && st.attributes.entity_picture) || '',
        calendars: byKey.get(key),
      };
    });
    return { loose, groups };
  }

  // Hides or shows a person's column and events (used by the dashboard's people badges).
  togglePerson(person) {
    if (!this._filterGroups().groups.some((g) => g.key === person)) return;
    this._setHidden(this._hidden, this._hiddenColumns.includes(person) ? this._hiddenColumns.filter((k) => k !== person) : [...this._hiddenColumns, person]);
  }

  isPersonHidden(person) {
    return (this._hiddenColumns || []).includes(person);
  }

  _renderFilter() {
    const panel = this.shadowRoot && this.shadowRoot.getElementById('filter-panel');
    if (!panel || panel.hidden) return;
    const { loose, groups } = this._filterGroups();
    const row = (cal, column) => `
      <label class="fp-row${column ? ' fp-indent' : ''}${column && this._hiddenColumns.includes(column) ? ' fp-dim' : ''}"><input type="checkbox" data-entity="${this._esc(cal.entity)}" ${this._hidden.includes(cal.entity) ? '' : 'checked'} ${column && this._hiddenColumns.includes(column) ? 'disabled' : ''}>
        <span class="fp-swatch" style="background:${this._esc(cal.color || '#378ADD')}"></span>
        <span class="fp-name">${this._esc(cal.name || this._friendlyName(cal.entity))}</span></label>`;
    const any = this._hidden.length > 0 || this._hiddenColumns.length > 0;
    panel.innerHTML = `
      <div class="fp-head"><span>Calendars</span><button class="fp-reset" id="fp-reset" ${any ? '' : 'disabled'}>Reset</button></div>
      ${loose.map((c) => row(c)).join('')}
      ${groups.map((g) => `
        <label class="fp-row fp-person"><input type="checkbox" data-column="${this._esc(g.key)}" ${this._hiddenColumns.includes(g.key) ? '' : 'checked'}>
          ${g.photo ? `<img class="fp-photo" src="${this._esc(g.photo)}" alt="">` : ''}<span class="fp-name">${this._esc(g.name)}</span></label>
        ${g.calendars.map((c) => row(c, g.key)).join('')}`).join('')}
      ${loose.length || groups.length ? '' : '<div class="fp-empty">No calendars</div>'}`;
    panel.querySelectorAll('input[data-column]').forEach((box) => {
      box.addEventListener('change', () => {
        const key = box.dataset.column;
        this._setHidden(this._hidden, box.checked ? this._hiddenColumns.filter((k) => k !== key) : [...this._hiddenColumns, key]);
      });
    });
    panel.querySelectorAll('input[data-entity]').forEach((box) => {
      box.addEventListener('change', () => {
        const entity = box.dataset.entity;
        this._setHidden(box.checked ? this._hidden.filter((e) => e !== entity) : [...this._hidden, entity], this._hiddenColumns);
      });
    });
    panel.querySelector('#fp-reset').addEventListener('click', () => this._setHidden([], []));
  }

  _toggleFilter(open) {
    const panel = this.shadowRoot.getElementById('filter-panel');
    panel.hidden = open === undefined ? !panel.hidden : !open;
    this._renderFilter();
  }

  _closeAddDialog() {
    const existing = this.shadowRoot.querySelector('ha-dialog.hearthlike-add-dialog');
    if (existing) existing.remove();
    this._dialogOpen = false;
  }

  _openAddDialog() {
    if (this._dialogOpen) return;
    this._closeAddDialog();
    const cals = this._calendarEntities();
    const today = this._todayStr();
    const defaultStart = this._nowTimeStr();
    const [sh, sm] = defaultStart.split(':').map(Number);
    let eh = sh + 1;
    if (eh > 23) eh = 23;
    const defaultEnd = this._pad(eh) + ':' + this._pad(sm);

    const dlg = document.createElement('ha-dialog');
    dlg.className = 'hearthlike-add-dialog';
    // Newer ha-dialog takes headerTitle; older releases use the slotted header below.
    dlg.headerTitle = 'Add Event';
    dlg.innerHTML = `
      <ha-dialog-header slot="heading">
        <span slot="title">Add Event</span>
      </ha-dialog-header>
      <div class="af-content">
        <label class="af-field">
          <span class="af-label">Calendar</span>
          <select class="af-input" id="af-cal">
            ${cals.length ? cals.map((c) => `<option value="${this._esc(c.id)}">${this._esc(c.name)}</option>`).join('') : '<option value="">No calendar can add events</option>'}
          </select>
        </label>
        <label class="af-field">
          <span class="af-label">Title</span>
          <input class="af-input" id="af-title" type="text" placeholder="Event title" />
        </label>
        <label class="af-checkrow">
          <input type="checkbox" id="af-allday" />
          <span>All day</span>
        </label>
        <div class="af-row">
          <label class="af-field">
            <span class="af-label">Start date</span>
            <input class="af-input" id="af-start-date" type="date" value="${today}" />
          </label>
          <label class="af-field" id="af-start-time-wrap">
            <span class="af-label">Start time</span>
            <input class="af-input" id="af-start-time" type="time" value="${defaultStart}" />
          </label>
        </div>
        <div class="af-row">
          <label class="af-field">
            <span class="af-label">End date</span>
            <input class="af-input" id="af-end-date" type="date" value="${today}" />
          </label>
          <label class="af-field" id="af-end-time-wrap">
            <span class="af-label">End time</span>
            <input class="af-input" id="af-end-time" type="time" value="${defaultEnd}" />
          </label>
        </div>
        <label class="af-field">
          <span class="af-label">Description</span>
          <textarea class="af-input" id="af-desc" rows="2"></textarea>
        </label>
        <div class="af-error" id="af-error"></div>
        <div class="af-actions">
          <button class="af-btn af-btn-text" id="af-cancel">Cancel</button>
          <button class="af-btn af-btn-filled" id="af-save">Add</button>
        </div>
      </div>
    `;
    this.shadowRoot.appendChild(dlg);
    dlg.open = true;
    this._dialogOpen = true;

    dlg.addEventListener('closed', () => {
      dlg.remove();
      this._dialogOpen = false;
    });

    const alldayEl = dlg.querySelector('#af-allday');
    const startTimeWrap = dlg.querySelector('#af-start-time-wrap');
    const endTimeWrap = dlg.querySelector('#af-end-time-wrap');
    const syncAllDay = () => {
      const isAllDay = alldayEl.checked;
      startTimeWrap.style.display = isAllDay ? 'none' : '';
      endTimeWrap.style.display = isAllDay ? 'none' : '';
    };
    alldayEl.addEventListener('change', syncAllDay);
    syncAllDay();

    dlg.querySelector('#af-cancel').addEventListener('click', () => this._closeAddDialog());
    dlg.querySelector('#af-save').addEventListener('click', () => this._submitAddDialog(dlg));
  }

  async _submitAddDialog(dlg) {
    const errorEl = dlg.querySelector('#af-error');
    errorEl.textContent = '';
    const entityId = dlg.querySelector('#af-cal').value;
    if (!entityId) {
      errorEl.textContent = 'No calendar can add events.';
      return;
    }
    const title = dlg.querySelector('#af-title').value.trim();
    const isAllDay = dlg.querySelector('#af-allday').checked;
    const startDate = dlg.querySelector('#af-start-date').value;
    const endDate = dlg.querySelector('#af-end-date').value;
    const startTime = dlg.querySelector('#af-start-time').value;
    const endTime = dlg.querySelector('#af-end-time').value;
    const description = dlg.querySelector('#af-desc').value;

    if (!entityId) {
      errorEl.textContent = 'No calendar available.';
      return;
    }
    if (!title) {
      errorEl.textContent = 'Title is required.';
      return;
    }

    const serviceData = { entity_id: entityId, summary: title };
    if (description) serviceData.description = description;

    if (isAllDay) {
      if (!startDate) {
        errorEl.textContent = 'Start date is required.';
        return;
      }
      const effectiveEnd = endDate && endDate > startDate ? this._addOneDay(endDate) : this._addOneDay(startDate);
      serviceData.start_date = startDate;
      serviceData.end_date = effectiveEnd;
    } else {
      if (!startDate || !startTime || !endDate || !endTime) {
        errorEl.textContent = 'Start and end date/time are required.';
        return;
      }
      const startDT = startDate + 'T' + startTime + ':00';
      let endDT = endDate + 'T' + endTime + ':00';
      if (endDT <= startDT) {
        errorEl.textContent = 'End must be after start.';
        return;
      }
      serviceData.start_date_time = startDT;
      serviceData.end_date_time = endDT;
    }

    try {
      await this._hass.callService('calendar', 'create_event', serviceData);
      this._closeAddDialog();
      window.__hearthlikeCalendarUpdatedAt = Date.now();
      window.dispatchEvent(new CustomEvent('hearthlike-calendar-updated'));
    } catch (e) {
      errorEl.textContent = 'Failed to create event: ' + (e && e.message ? e.message : 'unknown error');
    }
  }

  // ---- Tab bar + panes ----

  _ensureBuilt() {
    if (this._built) return;
    this._built = true;
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; height: 100%; }
        ha-card {
          position: relative;
          height: 100%;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          background: transparent;
          box-shadow: none;
          border: none;
        }
        .tab-bar {
          display: flex;
          flex: 0 0 auto;
          border-bottom: 1px solid var(--divider-color, rgba(255, 255, 255, 0.12));
        }
        .tab {
          flex: 1;
          height: clamp(34px, 5.5vmin, 48px);
          box-sizing: border-box;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: var(--hearthlike-tab-font-size, 14px);
          font-weight: 500;
          letter-spacing: 0.0893em;
          text-transform: uppercase;
          color: var(--secondary-text-color, rgba(255, 255, 255, 0.55));
          cursor: pointer;
          border-bottom: 2px solid transparent;
          user-select: none;
        }
        .tab.active {
          color: var(--primary-text-color, #fff);
          border-bottom-color: var(--primary-color, #03a9f4);
        }
        .filter-btn {
          flex: 0 0 auto;
          width: clamp(34px, 5.5vmin, 48px);
          display: flex;
          align-items: center;
          justify-content: center;
          background: none;
          border: none;
          color: var(--secondary-text-color, rgba(255, 255, 255, 0.55));
          cursor: pointer;
          position: relative;
        }
        .filter-btn.on { color: var(--primary-color, #03a9f4); }
        .filter-btn.on::after { content: ''; position: absolute; top: 25%; right: 22%; width: 7px; height: 7px; border-radius: 50%; background: var(--primary-color, #03a9f4); }
        .filter-panel {
          position: absolute;
          top: clamp(34px, 5.5vmin, 48px);
          right: 8px;
          z-index: 20;
          min-width: 220px;
          max-width: calc(100% - 16px);
          max-height: 70%;
          overflow-y: auto;
          box-sizing: border-box;
          padding: 8px 12px 10px;
          border-radius: 8px;
          background: var(--card-background-color, #1c1c1c);
          color: var(--primary-text-color);
          border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3));
          box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
        }
        .filter-panel[hidden] { display: none; }
        .fp-head { display: flex; justify-content: space-between; align-items: center; font-weight: 600; padding: 2px 0 6px; }
        .fp-reset { background: none; border: none; font: inherit; font-size: 13px; color: var(--primary-color, #03a9f4); cursor: pointer; padding: 2px 4px; }
        .fp-reset:disabled { opacity: 0.4; cursor: default; }
        .fp-row { display: flex; align-items: center; gap: 8px; padding: 6px 0; font-size: 14px; cursor: pointer; }
        .fp-indent { padding-left: 22px; }
        .fp-person { font-weight: 600; border-top: 1px solid var(--divider-color, rgba(127, 127, 127, 0.3)); margin-top: 4px; padding-top: 10px; }
        .fp-dim { opacity: 0.45; }
        .fp-swatch { width: 12px; height: 12px; border-radius: 3px; flex: none; }
        .fp-photo { width: 22px; height: 22px; border-radius: 50%; object-fit: cover; flex: none; }
        .fp-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .fp-empty { font-size: 13px; color: var(--secondary-text-color); padding: 6px 0; }
        .panes {
          position: relative;
          flex: 1 1 auto;
          min-height: 0;
        }
        .pane {
          position: absolute;
          inset: 0;
          display: none;
          overflow: hidden;
        }
        .pane.active { display: block; }
        .pane > * { height: 100%; }
        /* Keep the end of each view clear of the add-event button. */
        .pane > * { --hearthlike-view-min-height: 200px; --hearthlike-week-bottom-space: 90px; --hearthlike-month-list-inset: 90px; }
        .fab {
          position: absolute;
          right: 20px;
          bottom: 20px;
          width: 60px;
          height: 60px;
          border-radius: 50%;
          border: none;
          background: var(--hearthlike-fab-color, var(--primary-color, #14b8a6));
          color: var(--hearthlike-fab-icon-color, var(--text-primary-color, #fff));
          font-size: 30px;
          line-height: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          box-shadow: 0 4px 12px rgba(0,0,0,0.35);
          z-index: 10;
        }
        .fab:active { transform: scale(0.95); }
        ha-dialog { pointer-events: auto; }
        .af-content { display:flex; flex-direction:column; gap:14px; padding:8px 24px 4px; min-width:280px; color:var(--primary-text-color); }
        .af-row { display:flex; gap:12px; }
        .af-row .af-field { flex:1; }
        .af-field { display:flex; flex-direction:column; gap:4px; font-size:13px; }
        .af-label { color:var(--secondary-text-color); }
        .af-input { font:inherit; font-size:15px; padding:6px 8px; border-radius:6px; border:1px solid var(--divider-color); background:var(--card-background-color, #1c1c1c); color:var(--primary-text-color); }
        .af-checkrow { display:flex; align-items:center; gap:8px; font-size:14px; }
        .af-error { color:#e24b4a; font-size:13px; min-height:16px; }
        .af-actions { display:flex; justify-content:flex-end; gap:8px; padding:8px 0 4px; }
        .af-btn { font:inherit; font-size:14px; font-weight:600; padding:8px 16px; border-radius:6px; border:none; cursor:pointer; }
        .af-btn-text { background:none; color:var(--primary-color, #14b8a6); }
        .af-btn-filled { background:var(--hearthlike-fab-color, var(--primary-color, #14b8a6)); color:var(--hearthlike-fab-icon-color, var(--text-primary-color, #fff)); }
      </style>
      <ha-card>
        <div class="tab-bar">
          <div class="tab" data-tab="day">Day</div>
          <div class="tab" data-tab="week">Weekly</div>
          <div class="tab" data-tab="month">Monthly</div>
          <button class="filter-btn" id="filter-btn" aria-label="Filter calendars" title="Filter calendars"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M6 13h12v-2H6M3 6v2h18V6M10 18h4v-2h-4z"/></svg></button>
        </div>
        <div class="filter-panel" id="filter-panel" hidden></div>
        <div class="panes">
          <div class="pane" data-pane="day"></div>
          <div class="pane" data-pane="week"></div>
          <div class="pane" data-pane="month"></div>
        </div>
        <button class="fab" id="fab-btn" aria-label="Add event"><svg viewBox="0 0 24 24" width="32" height="32" aria-hidden="true"><path fill="currentColor" d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg></button>
      </ha-card>
    `;
    this._dayCard = document.createElement('hearthlike-day-card');
    this._weekCard = document.createElement('hearthlike-week-card');
    this._monthCard = document.createElement('hearthlike-month-card');
    this.shadowRoot.querySelector('[data-pane="day"]').appendChild(this._dayCard);
    this.shadowRoot.querySelector('[data-pane="week"]').appendChild(this._weekCard);
    this.shadowRoot.querySelector('[data-pane="month"]').appendChild(this._monthCard);
    // _setActiveTab wakes the view that is showing.
    [this._dayCard, this._weekCard, this._monthCard].forEach((card) => { card.active = false; });
    this.shadowRoot.querySelectorAll('.tab').forEach((el) => {
      el.addEventListener('click', () => this._setActiveTab(el.dataset.tab));
    });
    this.shadowRoot.getElementById('fab-btn').addEventListener('click', () => this._openAddDialog());
    this.shadowRoot.getElementById('filter-btn').addEventListener('click', (ev) => {
      ev.stopPropagation();
      this._toggleFilter();
    });
    // Touching anywhere else closes the filter.
    this.shadowRoot.addEventListener('pointerdown', (ev) => {
      const path = ev.composedPath();
      const panel = this.shadowRoot.getElementById('filter-panel');
      if (!panel.hidden && !path.includes(panel) && !path.includes(this.shadowRoot.getElementById('filter-btn'))) panel.hidden = true;
    });
    this._loadHidden();
    this._applyHidden();
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((type) => {
      this.shadowRoot.addEventListener(type, () => this._noteActivity(), { capture: true, passive: true });
    });
  }

  _render() {
    // The pane cards come from their own scripts and may not be registered yet
    // (resources load independently), so wait for all three before building.
    const paneTags = ['hearthlike-day-card', 'hearthlike-week-card', 'hearthlike-month-card'];
    if (!paneTags.every((tag) => customElements.get(tag))) {
      Promise.all(paneTags.map((tag) => customElements.whenDefined(tag))).then(() => this._render());
      return;
    }
    this._ensureBuilt();
    // Only a new config resets the views; coming back on screen keeps what they have loaded.
    if (this._appliedConfig !== this._config) {
      this._appliedConfig = this._config;
      const day = this._config.day || {};
      const week = this._config.week || {};
      const month = this._config.month || {};
      // Every view gets the one list of calendars (and the week start) from here.
      const shared = { calendars: this._config.calendars, cache_events: this._config.cache_events };
      const weekStart = { week_start: this._config.week_start };
      const columns = { person_headers: this._config.person_headers, keep_hidden_people: this._config.keep_hidden_people };
      this._dayCard.setConfig({ type: 'custom:hearthlike-day-card', ...day, ...shared, ...columns, people: this._config.people });
      this._weekCard.setConfig({ type: 'custom:hearthlike-week-card', ...week, ...shared, ...weekStart });
      this._monthCard.setConfig({ type: 'custom:hearthlike-month-card', ...month, ...shared, ...weekStart });
    }
    this._setActiveTab(this._activeTab);
    if (this._hass) {
      this._dayCard.hass = this._hass;
      this._weekCard.hass = this._hass;
      this._monthCard.hass = this._hass;
    }
  }

  _setActiveTab(tab) {
    this._activeTab = tab;
    this.shadowRoot.querySelectorAll('.tab').forEach((el) => {
      el.classList.toggle('active', el.dataset.tab === tab);
    });
    this.shadowRoot.querySelectorAll('.pane').forEach((el) => {
      el.classList.toggle('active', el.dataset.pane === tab);
    });
    // Only the view on screen loads and redraws.
    this._dayCard.active = tab === 'day';
    this._weekCard.active = tab === 'week';
    this._monthCard.active = tab === 'month';
  }
}
if (!customElements.get('hearthlike-calendar-card')) customElements.define('hearthlike-calendar-card', HearthlikeCalendarCard);

// Visual editor for hearthlike-calendar-card: People | Calendars | Views tabs. The dashboard card's editor shows
// the Calendars and Views parts in its own tabs by setting `section` ('calendars' or 'views'): then there are no tabs here.
class HearthlikeCalendarCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = config || {};
    this._activeTab = this._activeTab || 'calendars';
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._calendarsEditor) this._calendarsEditor.hass = hass;
    if (this._dayEditor) this._dayEditor.hass = hass;
    if (this._weekEditor) this._weekEditor.hass = hass;
    if (this._monthEditor) this._monthEditor.hass = hass;
    if (this._built) this._renderPeople();
  }

  set section(section) {
    this._section = section || '';
    if (this._built) this._setActiveTab(this._activeTab);
  }

  connectedCallback() {
    if (this._config) this._render();
  }

  _emitChange() {
    this.dispatchEvent(
      new CustomEvent('config-changed', {
        detail: { config: this._config },
        bubbles: true,
        composed: true,
      })
    );
  }

  _ensureBuilt() {
    if (this._built) return;
    this._built = true;
    this.shadowRoot.innerHTML = `
      <style>
        .tab-bar {
          display: flex;
          margin-bottom: 12px;
          border-bottom: 1px solid var(--divider-color, rgba(0, 0, 0, 0.12));
        }
        .tab-bar[hidden] { display: none; }
        .tab {
          flex: 1;
          text-align: center;
          padding: 8px 0;
          cursor: pointer;
          font-weight: 500;
          color: var(--secondary-text-color);
          border-bottom: 2px solid transparent;
          user-select: none;
        }
        .tab.active {
          color: var(--primary-color);
          border-bottom-color: var(--primary-color);
        }
        .pane { display: none; }
        .pane.active { display: block; }
        .fde-wrap { display:flex; flex-direction:column; gap:10px; padding:8px 0; }
        .vw-field { display:flex; flex-direction:column; gap:6px; font-size:14px; color:var(--primary-text-color); }
        .vw-field select, .vw-field input { font:inherit; padding:8px; border-radius:6px; border:1px solid var(--divider-color); background:var(--card-background-color); color:var(--primary-text-color); box-sizing:border-box; width:100%; }
        .vw-check { display:flex; align-items:center; gap:8px; font-size:14px; color:var(--primary-text-color); }
        .fde-hint { font-size:12px; color:var(--secondary-text-color); }
        .fde-head { font-size:13px; font-weight:600; color:var(--primary-text-color); padding-top:10px; border-top:1px solid var(--divider-color); }
      </style>
      <div class="tab-bar">
        <div class="tab" data-tab="people">People</div>
        <div class="tab" data-tab="calendars">Calendars</div>
        <div class="tab" data-tab="views">Views</div>
      </div>
      <div class="pane" data-pane="people">
        <div class="fde-wrap">
          <div class="fde-hint">The people whose Day columns come first, in this order. Calendars are linked to people in the Calendars tab. Leave empty to order the columns as the calendars appear.</div>
          <span class="people-slot"></span>
        </div>
      </div>
      <div class="pane" data-pane="calendars"><hearthlike-calendars-editor></hearthlike-calendars-editor></div>
      <div class="pane" data-pane="views">
        <div class="fde-wrap">
          <label class="vw-field">Show this view first
            <select id="vw-default">
              <option value="day">Day</option>
              <option value="week">Weekly</option>
              <option value="month">Monthly</option>
            </select>
          </label>
          <label class="vw-field">Return to that view (and today) after this many idle seconds
            <input type="number" id="vw-idle" min="0" step="1" placeholder="0 = never">
          </label>
          <div class="fde-hint">The first view is used on page load. With an idle time set, the card goes back to it, and to today's date, once nobody has touched it for that long.</div>
          <label class="vw-field">Week starts on
            <select id="vw-weekstart">
              <option value="">Sunday (default)</option>
              <option value="monday">Monday</option>
              <option value="saturday">Saturday</option>
            </select>
          </label>
          <label class="vw-check"><input type="checkbox" id="vw-cache"> Show saved events right away after a reload</label>
          <div class="fde-hint">Keeps a copy of event details in the browser of every device that opens this dashboard, for up to 7 days. Leave off for shared or public devices.</div>
          <div class="fde-head">Day view</div>
          <div id="vw-day"></div>
          <div class="fde-head">Weekly view</div>
          <div id="vw-week"></div>
          <div class="fde-head">Monthly view</div>
          <div id="vw-month"></div>
        </div>
      </div>
    `;
    this._calendarsEditor = this.shadowRoot.querySelector('hearthlike-calendars-editor');
    this._dayEditor = document.createElement('hearthlike-day-card-editor');
    this._weekEditor = document.createElement('hearthlike-week-card-editor');
    this._monthEditor = document.createElement('hearthlike-month-card-editor');
    // Their calendars and week start are edited once, in the Calendars tab and above.
    this._dayEditor.embedded = true;
    this._weekEditor.embedded = true;
    this._monthEditor.embedded = true;
    this.shadowRoot.getElementById('vw-day').appendChild(this._dayEditor);
    this.shadowRoot.getElementById('vw-week').appendChild(this._weekEditor);
    this.shadowRoot.getElementById('vw-month').appendChild(this._monthEditor);
    this.shadowRoot.querySelectorAll('.tab').forEach((el) => {
      el.addEventListener('click', () => this._setActiveTab(el.dataset.tab));
    });
    const setOption = (key, value) => {
      const cfg = { ...this._config };
      if (value) cfg[key] = value; else delete cfg[key];
      this._config = cfg;
      this._emitChange();
    };
    const setView = () => {
      const def = this.shadowRoot.getElementById('vw-default').value;
      setOption('default_view', def === 'day' ? '' : def);
      setOption('idle_timeout', Number(this.shadowRoot.getElementById('vw-idle').value) || '');
    };
    this.shadowRoot.getElementById('vw-default').addEventListener('change', setView);
    this.shadowRoot.getElementById('vw-idle').addEventListener('input', setView);
    this.shadowRoot.getElementById('vw-weekstart').addEventListener('change', (ev) => setOption('week_start', ev.target.value));
    this.shadowRoot.getElementById('vw-cache').addEventListener('change', (ev) => setOption('cache_events', ev.target.checked));
    this._calendarsEditor.addEventListener('calendars-changed', (ev) => {
      ev.stopPropagation();
      setOption('calendars', ev.detail.value.length ? ev.detail.value : '');
    });
    this._dayEditor.addEventListener('config-changed', (ev) => {
      ev.stopPropagation();
      this._updateSection('day', ev.detail.config);
    });
    this._weekEditor.addEventListener('config-changed', (ev) => {
      ev.stopPropagation();
      this._updateSection('week', ev.detail.config);
    });
    this._monthEditor.addEventListener('config-changed', (ev) => {
      ev.stopPropagation();
      this._updateSection('month', ev.detail.config);
    });
    this._setOption = setOption;
  }

  // People are picked as a list; each keeps any other settings it already has (such as a name).
  _renderPeople() {
    if (!this._hass) return;
    const people = (this._config.people || []).filter((p) => p && p.entity);
    let picker = this._peoplePicker;
    if (!picker) {
      picker = document.createElement('ha-selector');
      picker.hass = this._hass;
      // ha-entity-picker has no multi-select; ha-selector renders HA's multi-entity picker.
      picker.selector = { entity: { multiple: true, domain: 'person' } };
      picker.label = 'People';
      picker.addEventListener('value-changed', (ev) => {
        const entities = ev.detail.value || [];
        const existing = this._config.people || [];
        picker.value = entities;
        this._setOption('people', entities.length ? entities.map((e) => existing.find((p) => p && p.entity === e) || { entity: e }) : '');
      });
      this.shadowRoot.querySelector('.people-slot').replaceWith(picker);
      this._peoplePicker = picker;
    }
    const entities = people.map((p) => p.entity);
    if (JSON.stringify(picker.value || []) !== JSON.stringify(entities)) picker.value = entities;
  }

  _updateSection(section, subConfig) {
    const clean = { ...subConfig };
    delete clean.type;
    this._config = { ...this._config, [section]: clean };
    this._emitChange();
  }

  _render() {
    this._ensureBuilt();
    this._calendarsEditor.value = this._config.calendars || [];
    if (this._hass) this.hass = this._hass;
    this._dayEditor.setConfig({ type: 'custom:hearthlike-day-card', ...(this._config.day || {}) });
    this._weekEditor.setConfig({ type: 'custom:hearthlike-week-card', ...(this._config.week || {}) });
    this._monthEditor.setConfig({ type: 'custom:hearthlike-month-card', ...(this._config.month || {}) });
    // Only touch the view fields when they differ, so typing in them keeps focus.
    const def = this.shadowRoot.getElementById('vw-default');
    const wantDef = this._config.default_view || 'day';
    if (def.value !== wantDef) def.value = wantDef;
    const idle = this.shadowRoot.getElementById('vw-idle');
    const wantIdle = this._config.idle_timeout ? String(this._config.idle_timeout) : '';
    if (idle.value !== wantIdle && this.shadowRoot.activeElement !== idle) idle.value = wantIdle;
    this.shadowRoot.getElementById('vw-weekstart').value = this._config.week_start || '';
    this.shadowRoot.getElementById('vw-cache').checked = this._config.cache_events === true;
    this._renderPeople();
    this._setActiveTab(this._activeTab);
  }

  _setActiveTab(tab) {
    this._activeTab = tab;
    // As a section of the dashboard editor there is just the one pane, and no tab bar.
    const shown = this._section || tab;
    this.shadowRoot.querySelector('.tab-bar').hidden = !!this._section;
    this.shadowRoot.querySelectorAll('.tab').forEach((el) => {
      el.classList.toggle('active', el.dataset.tab === shown);
    });
    this.shadowRoot.querySelectorAll('.pane').forEach((el) => {
      el.classList.toggle('active', el.dataset.pane === shown);
    });
  }
}
if (!customElements.get('hearthlike-calendar-card-editor')) customElements.define('hearthlike-calendar-card-editor', HearthlikeCalendarCardEditor);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'hearthlike-calendar-card'))
  window.customCards.push({
  type: 'hearthlike-calendar-card',
  name: 'HearthLike Calendar Card',
  description: 'Combined Day / Weekly / Monthly calendar view with a built-in tab bar, Add Event button, and a single visual editor.',
});

// Version banner. dist/build.sh fills in the version from CHANGELOG.md; unbundled or unreleased shows "dev".
console.info(
  '%c HEARTHLIKE-CALENDAR-CARD %c ' + ('__HEARTHLIKE_VERSION__'.startsWith('__') ? 'dev' : 'v__HEARTHLIKE_VERSION__') + ' ',
  'color:#fff;background:#03a9f4;font-weight:700;',
  'color:#03a9f4;background:#fff;font-weight:700;'
);
