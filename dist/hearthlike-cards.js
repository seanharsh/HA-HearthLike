// Bundled build of www/hearthlike-cards/*.js — regenerate with dist/build.sh before tagging a release.

// ---- www/hearthlike-cards/hearthlike-calendar-card.js ----
{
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

}

// ---- www/hearthlike-cards/hearthlike-calendars-editor.js ----
{
// hearthlike-calendars-editor.js
//
// Editor for the shared `calendars:` list, used by every card editor that takes it (the calendar card,
// and the standalone day, week and month cards). Each calendar is one collapsed line (color, name, where it
// shows); tapping it opens the details: entity, name, color, "Shows in", icon.
//
//   Shows in: its own column (default) | specific people (`person`) | a group (`group`) | every column (`shared`)
//   Offer in Add Event: on by default; off sets `add: false`. Only calendars that can take new events are offered anyway.
//
// The list is set with `.value` and changes come back as a `calendars-changed` event ({ detail: { value } }).
// Rows are added, removed and updated in place. Home Assistant sends every change straight back through
// setConfig, and rebuilding the form scrolls the edit dialog to the top, away from the field in use.
const HEARTHLIKE_CAL_PALETTE = ['#378ADD', '#E67E22', '#8E44AD', '#27AE60', '#E74C3C', '#16A085', '#F39C12', '#2980B9'];

class HearthlikeCalendarsEditor extends HTMLElement {
  set value(list) {
    this._calendars = Array.isArray(list) ? list : [];
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this._render();
  }

  get value() {
    return this._calendars || [];
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    // The entity pickers need hass to render, and it can arrive after the list.
    if (first && hass && this.shadowRoot && this._rows) {
      this._render();
      return;
    }
    this.shadowRoot?.querySelectorAll('ha-entity-picker, ha-selector, hearthlike-icon-field').forEach((el) => {
      el.hass = hass;
    });
    if (this._rows) this._renderAddAll();
  }

  _emit() {
    this.dispatchEvent(new CustomEvent('calendars-changed', { detail: { value: this._calendars } }));
  }

  _update(idx, patch) {
    const list = this._calendars.slice();
    const next = { ...list[idx], ...patch };
    // An emptied option is dropped, so the default applies.
    Object.keys(patch).forEach((key) => {
      const empty = Array.isArray(next[key]) && next[key].length === 0;
      if (next[key] === '' || next[key] === undefined || (next[key] === false && key !== 'add') || empty) delete next[key];
    });
    list[idx] = next;
    this._calendars = list;
    this._emit();
    this._updateHead(this._rows.children[idx], next);
  }

  // Which of the four choices a calendar is set to.
  _mode(cal) {
    if (cal.shared) return 'all';
    if ([].concat(cal.person || []).length) return 'people';
    if (cal.group) return 'group';
    return 'own';
  }

  // Changing "Shows in" drops the settings that belong to the other choices.
  _setMode(idx, mode) {
    const patch = { shared: mode === 'all' };
    if (mode !== 'people') patch.person = '';
    if (mode !== 'group') patch.group = '';
    this._update(idx, patch);
    this._updateBody(this._rows.children[idx], this._calendars[idx], mode);
  }

  _add(entity) {
    const list = this._calendars.slice();
    list.push({ entity: entity || '', color: HEARTHLIKE_CAL_PALETTE[list.length % HEARTHLIKE_CAL_PALETTE.length] });
    this._calendars = list;
    this._open = list.length - 1;
    this._emit();
    this._render();
  }

  // Every calendar in Home Assistant that is not in the list yet.
  _addAll() {
    const list = this._calendars.filter((c) => c.entity);
    this._missing().sort().forEach((entity) => {
      list.push({ entity, color: HEARTHLIKE_CAL_PALETTE[list.length % HEARTHLIKE_CAL_PALETTE.length] });
    });
    this._calendars = list;
    this._open = -1;
    this._emit();
    this._render();
  }

  _missing() {
    const have = new Set((this._calendars || []).map((c) => c.entity));
    return Object.keys((this._hass && this._hass.states) || {}).filter((id) => id.startsWith('calendar.') && !have.has(id));
  }

  _remove(idx) {
    const list = this._calendars.slice();
    list.splice(idx, 1);
    this._calendars = list;
    if (this._open === idx) this._open = -1;
    else if (this._open > idx) this._open -= 1;
    this._emit();
    this._render();
  }

  _move(idx, delta) {
    const to = idx + delta;
    if (to < 0 || to >= this._calendars.length) return;
    const list = this._calendars.slice();
    [list[idx], list[to]] = [list[to], list[idx]];
    this._calendars = list;
    if (this._open === idx) this._open = to;
    else if (this._open === to) this._open = idx;
    this._emit();
    this._render();
  }

  _toggle(idx) {
    this._open = this._open === idx ? -1 : idx;
    [...this._rows.children].forEach((row, i) => row.classList.toggle('open', i === this._open));
  }

  _render() {
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    if (!this._rows) this._build();
    const calendars = this._calendars || [];
    while (this._rows.children.length > calendars.length) this._rows.lastElementChild.remove();
    while (this._rows.children.length < calendars.length) this._rows.appendChild(this._createRow(this._rows.children.length));
    this.shadowRoot.querySelector('.ce-empty').hidden = calendars.length > 0;
    calendars.forEach((cal, idx) => this._updateRow(this._rows.children[idx], cal || {}, idx, calendars.length));
    this._renderAddAll();
  }

  _renderAddAll() {
    const missing = this._missing().length;
    const btn = this.shadowRoot.querySelector('.ce-addall');
    btn.hidden = !missing;
    btn.textContent = `+ Add all Home Assistant calendars (${missing})`;
  }

  _build() {
    this.shadowRoot.innerHTML = `
      <style>
        .ce-wrap { display:flex; flex-direction:column; gap:10px; padding:8px 0; }
        .ce-rows { display:flex; flex-direction:column; gap:6px; }
        .ce-rows:empty { display:none; }
        .ce-empty { font-size:13px; color:var(--secondary-text-color); }
        .ce-hint { font-size:12px; color:var(--secondary-text-color); }
        .ce-row { border:1px solid var(--divider-color); border-radius:8px; }
        .ce-row.open { border-color:var(--primary-color); }
        .ce-head { display:flex; align-items:center; gap:8px; padding:6px 6px 6px 10px; cursor:pointer; }
        .ce-swatch { width:14px; height:14px; border-radius:4px; flex:none; }
        .ce-title { flex:1; min-width:0; display:flex; flex-direction:column; }
        .ce-name-text { font-size:14px; color:var(--primary-text-color); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .ce-sub { font-size:12px; color:var(--secondary-text-color); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .ce-btn { background:none; border:none; color:var(--secondary-text-color); font-size:14px; cursor:pointer; padding:4px 6px; }
        .ce-btn:disabled { opacity:0.3; cursor:default; }
        .ce-remove:hover { color:#e24b4a; }
        .ce-chev { color:var(--secondary-text-color); transition:transform 0.15s; padding:0 6px; }
        .ce-row.open .ce-chev { transform:rotate(180deg); }
        .ce-body { display:none; flex-direction:column; gap:10px; padding:4px 10px 12px; }
        .ce-row.open .ce-body { display:flex; }
        .ce-line { display:flex; align-items:center; gap:8px; }
        .ce-line > :first-child { flex:1; min-width:0; }
        .ce-input, .ce-select { font:inherit; padding:8px; border-radius:6px; border:1px solid var(--divider-color); background:var(--card-background-color); color:var(--primary-text-color); box-sizing:border-box; width:100%; }
        .ce-color { width:44px; height:36px; border:none; background:none; padding:0; cursor:pointer; flex:none; }
        .ce-check { display:flex; align-items:center; gap:8px; font-size:13px; color:var(--primary-text-color); }
        .ce-field { display:flex; flex-direction:column; gap:4px; font-size:13px; color:var(--secondary-text-color); }
        .ce-person, .ce-group-field { display:none; }
        .ce-row[data-mode="people"] .ce-person { display:block; }
        .ce-row[data-mode="group"] .ce-group-field { display:flex; }
        .ce-add, .ce-addall { font:inherit; font-size:14px; font-weight:600; padding:8px 14px; border-radius:6px; border:1px solid var(--divider-color); background:none; color:var(--primary-color, #378ADD); cursor:pointer; }
        .ce-addall[hidden] { display:none; }
        .ce-buttons { display:flex; flex-wrap:wrap; gap:8px; }
      </style>
      <div class="ce-wrap">
        <div class="ce-hint">Leave this list empty to show every calendar known to Home Assistant. Add calendars to choose which ones appear, and set each one's color, icon and where it shows once, for every view.</div>
        <div class="ce-rows"></div>
        <div class="ce-empty">No calendars configured, so every calendar is shown.</div>
        <div class="ce-buttons">
          <button class="ce-add">+ Add calendar</button>
          <button class="ce-addall" hidden></button>
        </div>
      </div>
    `;
    this._rows = this.shadowRoot.querySelector('.ce-rows');
    this.shadowRoot.querySelector('.ce-add').addEventListener('click', () => this._add());
    this.shadowRoot.querySelector('.ce-addall').addEventListener('click', () => this._addAll());
  }

  // A row keeps its position for as long as it exists, so its listeners can hold the calendar index.
  _createRow(idx) {
    const row = document.createElement('div');
    row.className = 'ce-row';
    row.innerHTML = `
      <div class="ce-head">
        <span class="ce-swatch"></span>
        <span class="ce-title"><span class="ce-name-text"></span><span class="ce-sub"></span></span>
        <button class="ce-btn ce-up" title="Move up">&#9650;</button>
        <button class="ce-btn ce-down" title="Move down">&#9660;</button>
        <button class="ce-btn ce-remove" title="Remove calendar">&#10005;</button>
        <span class="ce-chev">&#9662;</span>
      </div>
      <div class="ce-body">
        <div class="ce-line ce-entity-line"><span class="ce-entity-slot"></span><input class="ce-color" type="color" title="Color" /></div>
        <input class="ce-input ce-name" type="text" placeholder="Name (optional, defaults to the calendar's own)" />
        <label class="ce-field">Shows in
          <select class="ce-select ce-mode">
            <option value="own">Its own column</option>
            <option value="people">Specific people</option>
            <option value="group">A group</option>
            <option value="all">Every column (shared)</option>
          </select>
        </label>
        <span class="ce-person-slot"></span>
        <label class="ce-field ce-group-field">Group name
          <input class="ce-input ce-group" type="text" placeholder="e.g. Pets" />
        </label>
        <hearthlike-icon-field class="ce-icon"></hearthlike-icon-field>
        <label class="ce-check"><input type="checkbox" class="ce-add" /> Offer in Add Event (if it can take new events)</label>
      </div>`;
    const field = row.querySelector('hearthlike-icon-field');
    field.label = 'Event icon (search, emoji, image URL or entity)';
    field.addEventListener('icon-changed', (ev) => this._update(idx, { icon: ev.detail.value }));
    row.querySelector('.ce-head').addEventListener('click', (ev) => {
      if (!ev.target.closest('.ce-btn')) this._toggle(idx);
    });
    row.querySelector('.ce-color').addEventListener('change', (ev) => this._update(idx, { color: ev.target.value }));
    row.querySelector('.ce-name').addEventListener('change', (ev) => this._update(idx, { name: ev.target.value.trim() }));
    row.querySelector('.ce-group').addEventListener('change', (ev) => this._update(idx, { group: ev.target.value.trim() }));
    row.querySelector('.ce-mode').addEventListener('change', (ev) => this._setMode(idx, ev.target.value));
    row.querySelector('.ce-add').addEventListener('change', (ev) => this._update(idx, { add: ev.target.checked ? '' : false }));
    row.querySelector('.ce-up').addEventListener('click', () => this._move(idx, -1));
    row.querySelector('.ce-down').addEventListener('click', () => this._move(idx, 1));
    row.querySelector('.ce-remove').addEventListener('click', () => this._remove(idx));
    return row;
  }

  _createEntityPicker(row, idx) {
    const picker = document.createElement('ha-entity-picker');
    picker.className = 'ce-entity';
    picker.hass = this._hass;
    picker.includeDomains = ['calendar'];
    picker.label = 'Calendar';
    picker.allowCustomEntity = true;
    picker.addEventListener('value-changed', (ev) => {
      const entity = ev.detail.value || '';
      picker.value = entity;
      row.querySelector('hearthlike-icon-field').entities = [entity];
      this._update(idx, { entity });
    });
    row.querySelector('.ce-entity-slot').replaceWith(picker);
    return picker;
  }

  // Several people can be picked; one is stored as a plain string.
  _createPersonPicker(row, idx) {
    const picker = document.createElement('ha-selector');
    picker.className = 'ce-person';
    picker.hass = this._hass;
    // ha-entity-picker has no multi-select; ha-selector renders HA's multi-entity picker.
    picker.selector = { entity: { multiple: true, domain: 'person' } };
    picker.label = 'People';
    picker.addEventListener('value-changed', (ev) => {
      const people = ev.detail.value || [];
      picker.value = people;
      this._update(idx, { person: people.length === 1 ? people[0] : people });
    });
    row.querySelector('.ce-person-slot').replaceWith(picker);
    return picker;
  }

  _friendly(id) {
    const st = this._hass && this._hass.states && this._hass.states[id];
    return (st && st.attributes && st.attributes.friendly_name) || id;
  }

  // The collapsed line: color, name, and where the calendar shows.
  _updateHead(row, cal) {
    const mode = this._mode(cal);
    row.querySelector('.ce-swatch').style.background = cal.color || '#378ADD';
    row.querySelector('.ce-name-text').textContent = cal.name || (cal.entity ? this._friendly(cal.entity) : 'New calendar');
    const people = [].concat(cal.person || []);
    const icon = cal.icon && !/^[a-z0-9_-]+[:.]/i.test(cal.icon) && !/^(\/|https?:|data:)/i.test(cal.icon) ? '  ·  ' + cal.icon : '';
    row.querySelector('.ce-sub').textContent = {
      own: 'Its own column',
      people: people.map((p) => this._friendly(p)).join(', '),
      group: 'Group: ' + (cal.group || ''),
      all: 'Every column',
    }[mode] + icon;
  }

  _updateBody(row, cal, mode) {
    row.dataset.mode = mode;
    row.querySelector('.ce-mode').value = mode;
  }

  _updateRow(row, cal, idx, count) {
    const field = row.querySelector('hearthlike-icon-field');
    const mode = this._mode(cal);
    row.classList.toggle('open', idx === this._open);
    row.querySelector('.ce-color').value = cal.color || '#378ADD';
    row.querySelector('.ce-up').disabled = idx === 0;
    row.querySelector('.ce-down').disabled = idx === count - 1;
    this._updateBody(row, cal, mode);
    const name = row.querySelector('.ce-name');
    const group = row.querySelector('.ce-group');
    // Never overwrite a name that is being typed.
    if (this.shadowRoot.activeElement !== name) name.value = cal.name || '';
    if (this.shadowRoot.activeElement !== group) group.value = cal.group || '';
    row.querySelector('.ce-add').checked = cal.add !== false;
    if (this._hass) {
      const entity = row.querySelector('.ce-entity') || this._createEntityPicker(row, idx);
      if (entity.value !== (cal.entity || '')) entity.value = cal.entity || '';
      const person = row.querySelector('.ce-person') || this._createPersonPicker(row, idx);
      const people = [].concat(cal.person || []);
      if (JSON.stringify(person.value || []) !== JSON.stringify(people)) person.value = people;
      field.hass = this._hass;
    }
    field.entities = [cal.entity || ''];
    field.hint = cal.name || '';
    field.value = cal.icon || '';
    this._updateHead(row, cal);
  }
}

if (!customElements.get('hearthlike-calendars-editor')) customElements.define('hearthlike-calendars-editor', HearthlikeCalendarsEditor);

}

// ---- www/hearthlike-cards/hearthlike-dashboard-card.js ----
{
// hearthlike-dashboard-card.js
//
// All-in-one family wall display for a panel-mode view. One card that fills the screen with:
//   1. a header: weather temperature on the left, clock on the right
//   2. a row of people badges (photo, presence indicator, name)
//   3. the hearthlike-calendar-card (Day / Weekly / Monthly + add-event button), filling the rest
//   4. a row of quick toggle buttons (lights, switches, ...)
// Every section is optional; leave its key out and it is not drawn.
//
// It replaces the usual stack of third-party cards (grid-layout, stack-in-card, mushroom,
// simple-clock-card, card-mod): nothing besides the HearthLike bundle needs to be installed.
//
// type: custom:hearthlike-dashboard-card
// weather: weather.home            # entity; shows its temperature and condition icon
// weather_tap_action:              # optional; what tapping the weather does (default: open the entity's more-info popup)
//   action: more-info              # more-info | navigate | url | call-service | none
//   navigation_path: /lovelace/forecast   # for navigate
//   url_path: https://example.com        # for url
//   service: script.turn_on              # for call-service, with optional service_data: {...}
// clock:
//   military: false               # true for 24-hour time
//   seconds: false
// people:
//   - entity: person.riley
//     name: Riley                   # optional, defaults to the entity's friendly name
//     color: "#b82d3d"             # ring and name colour
//     tap_action:                  # optional; what tapping the person does (default: nothing)
//       action: toggle-events      # toggle-events (show or hide this person's events in the calendar) | more-info | none
// calendar:                        # passed straight to hearthlike-calendar-card, which lists the calendars once
//   calendars:                     #   (entity, name, color, icon, person, shared); the people above are shared with it
//     - entity: calendar.family
//       person: person.riley
// buttons:
//   - entity: light.family_room
//     name: Family Room            # optional
//     icon: mdi:lightbulb          # optional
//     show_state: false            # optional, default false
//
// style: |                        # optional custom CSS, applied inside the card (wins over the built-in rules)
//   .avatar { border-width: 5px; }
//   .clock { color: orange; }
//
// Styling: the card's colours and sizes follow the active theme and can be changed three ways:
//   - the --hearthlike-* CSS variables (from a theme, card-mod, or `style`): height, background, text-color,
//     header-font-size, header-padding, people-gap, people-padding, avatar-size, avatar-font-size, ring-width,
//     name-font-size, button-background, button-color, button-active-color, button-icon-size, button-padding
//   - the `style:` option above, using the class names .header .weather .clock .people .person .avatar .badge
//     .pname .cal .buttons .btn (.on/.off/.unavailable) .bname .bstate
//   - ::part() selectors, for a stylesheet in the same tree as the card (root, header, weather, clock, people, person, avatar, badge, person-name,
//     calendar, buttons, button, button-on/off/unavailable, button-icon, button-name, button-state)
//
// Use it on a view with `panel: true` so it can take the full height.
// Everything above can be set from the dashboard's visual editor (General / People / Calendars / Views / Buttons tabs).

class HearthlikeDashboardCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement('hearthlike-dashboard-card-editor');
  }

  static getStubConfig(hass) {
    const first = (domain) => Object.keys((hass && hass.states) || {}).find((id) => id.startsWith(domain + '.'));
    const weather = first('weather');
    return {
      ...(weather ? { weather } : {}),
      clock: { military: false },
      people: [],
      buttons: [],
      calendar: {},
    };
  }

  setConfig(config) {
    if (!config) throw new Error('Invalid configuration');
    this._config = config;
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this._build();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._calendar) this._calendar.hass = hass;
    this._update();
  }

  get hass() {
    return this._hass;
  }

  // Home Assistant sets this while the dashboard is being edited.
  set editMode(on) {
    this._editMode = !!on;
    this.toggleAttribute('editing', this._editMode);
  }

  get editMode() {
    return this._editMode;
  }

  getCardSize() {
    return 10;
  }

  connectedCallback() {
    if (this._config && !this._built) this._build();
    this._startClock();
    // The calendar's filter changed (here or in its own panel): dim the people whose events are hidden.
    if (!this._onFilter) this._onFilter = () => this._updatePeople();
    window.addEventListener('hearthlike-filter-changed', this._onFilter);
  }

  disconnectedCallback() {
    clearInterval(this._clockTimer);
    this._clockTimer = null;
    if (this._onFilter) window.removeEventListener('hearthlike-filter-changed', this._onFilter);
  }

  _esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  // ---- structure (built once per setConfig; the calendar card is never rebuilt on state changes) ----

  _build() {
    const c = this._config;
    this._built = true;
    this._sig = {};
    this._calendar = null;
    this.shadowRoot.innerHTML = `
      <style>
        /* Every size and colour below can be overridden with the --hearthlike-* variables (set them from a theme,
           card-mod, or the card's own "style" option), or restyle anything with "style". See the README. */
        :host { display: block; height: var(--hearthlike-height, calc(100dvh - var(--header-height, 56px))); }
        /* Edit mode adds a tab bar above the card and the Edit bar below it (119px together); leave room for both. */
        :host([editing]) { height: var(--hearthlike-height, calc(100dvh - var(--header-height, 56px) - 119px)); }
        /* Sizes follow the card itself (cq units), not the screen, so they also fit a narrow preview or a short screen. */
        .root { container: hearthlike-dashboard / size; display: flex; flex-direction: column; height: 100%; box-sizing: border-box; overflow-x: hidden; overflow-y: auto;
                background: var(--hearthlike-background, var(--primary-background-color));
                color: var(--hearthlike-text-color, var(--primary-text-color)); }
        .header { display: flex; align-items: center; justify-content: space-between; flex: none;
                  font-size: var(--hearthlike-header-font-size, clamp(18px, min(4.85cqmin, 6cqh), 42px)); line-height: 1;
                  padding: var(--hearthlike-header-padding, clamp(4px, 0.8cqmin, 7px) 8px clamp(4px, 0.8cqmin, 7px) 15px); }
        .weather { display: flex; align-items: center; gap: 0.17em; font-weight: 900; }
        .weather.tappable { cursor: pointer; }
        .weather ha-icon { --mdc-icon-size: 1em; display: flex; }
        .clock { margin-left: auto; font-weight: 900; font-variant-numeric: tabular-nums; }
        .people { display: flex; justify-content: space-evenly; align-items: flex-start; flex: none;
                  gap: var(--hearthlike-people-gap, 15px);
                  /* Side padding and gap match the Day view's columns (16px card padding, 52px time gutter, 15px gap), so each badge sits over its column. */
                  padding: var(--hearthlike-people-padding, clamp(5px, min(3.45cqmin, 2.5cqh), 30px) 16px clamp(5px, min(4.7cqmin, 3cqh), 41px) 68px); }
        .person.tappable { cursor: pointer; }
        .person.hidden-events .avatar, .person.hidden-events .pname { opacity: 0.35; }
        .person { display: flex; flex-direction: column; align-items: center; gap: clamp(2px, min(1.25cqmin, 1.2cqh), 11px); min-width: 0; flex: 1 1 0; }
        .avatar { position: relative; flex: none; box-sizing: border-box; border-radius: 50%;
                  width: var(--hearthlike-avatar-size, clamp(26px, min(14cqmin, 11cqh, (100cqw - 84px) / var(--hl-people, 4) - 15px), 122px));
                  height: var(--hearthlike-avatar-size, clamp(26px, min(14cqmin, 11cqh, (100cqw - 84px) / var(--hl-people, 4) - 15px), 122px));
                  border: var(--hearthlike-ring-width, 5px) solid var(--ring, var(--primary-color));
                  background: var(--secondary-background-color); display: flex; align-items: center; justify-content: center;
                  font-size: var(--hearthlike-avatar-font-size, clamp(12px, min(5.5cqmin, 4.3cqh, 30cqw / var(--hl-people, 4)), 48px)); font-weight: 600; line-height: 1; }
        .avatar img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }
        .badge { position: absolute; top: -3px; right: -3px; width: clamp(14px, min(3.45cqmin, 3.2cqh), 30px); height: clamp(14px, min(3.45cqmin, 3.2cqh), 30px); border-radius: 50%;
                 display: flex; align-items: center; justify-content: center; color: #fff;
                 background: var(--badge, var(--secondary-text-color)); }
        .badge ha-icon { --mdc-icon-size: clamp(10px, min(2.3cqmin, 2.1cqh), 20px); display: flex; }
        .pname { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center;
                 font-size: var(--hearthlike-name-font-size, clamp(11px, min(2.45cqmin, 3cqh), 21px)); font-weight: 600; line-height: 0.95; padding-bottom: 1px;
                 color: var(--ring, var(--primary-text-color)); }
        /* The calendar takes what is left, so the buttons and "+" stay on screen. Only when even this minimum
           doesn't fit does the card scroll. */
        .cal { position: relative; flex: 1 1 0; min-height: var(--hearthlike-calendar-min-height, 170px); }
        .cal > * { position: absolute; inset: 0; display: block; }
        .buttons { display: flex; align-items: stretch; flex: none; gap: 1px; overflow-x: auto; }
        .btn { flex: 1 0 64px; display: flex; flex-direction: column; align-items: center; justify-content: flex-start; gap: 4px;
               padding: var(--hearthlike-button-padding, clamp(3px, min(1.4cqmin, 1.4cqh), 12px) 4px); cursor: pointer; border: 0; font: inherit; min-width: 0;
               background: var(--hearthlike-button-background, var(--card-background-color, var(--secondary-background-color)));
               color: var(--hearthlike-button-color, var(--primary-text-color)); }
        .btn:active { filter: brightness(1.2); }
        .btn ha-icon { --mdc-icon-size: var(--hearthlike-button-icon-size, clamp(18px, min(3.1cqmin, 4cqh), 27px)); display: flex; }
        .btn.on ha-icon { color: var(--hearthlike-button-active-color, var(--state-light-active-color, #ffc107)); }
        .btn.off, .btn.unavailable { color: var(--secondary-text-color); }
        .btn.unavailable { opacity: 0.6; }
        .bname { font-size: 14px; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .bstate { font-size: 12px; color: var(--secondary-text-color); text-transform: capitalize; }
        @container hearthlike-dashboard (max-height: 520px) { .btn { gap: 1px; } .bname { font-size: 12px; } .bstate { display: none; } }
      </style>
      <style id="user-style"></style>
      <div class="root" part="root">
        ${c.weather || c.clock ? `<div class="header" part="header">${c.weather ? '<div class="weather" part="weather"></div>' : ''}${c.clock ? '<div class="clock" part="clock"></div>' : ''}</div>` : ''}
        ${Array.isArray(c.people) && c.people.length ? `<div class="people" part="people" style="--hl-people:${Math.max(1, c.people.filter((p) => p && p.entity).length)}"></div>` : ''}
        <div class="cal" part="calendar"></div>
        ${Array.isArray(c.buttons) && c.buttons.length ? '<div class="buttons" part="buttons"></div>' : ''}
      </div>`;
    // Custom CSS from the card config, appended after the built-in rules so it wins.
    this.shadowRoot.getElementById('user-style').textContent = typeof c.style === 'string' ? c.style : '';
    const root = this.shadowRoot;
    this._elWeather = root.querySelector('.weather');
    if (this._elWeather) {
      const act = (c.weather_tap_action && c.weather_tap_action.action) || 'more-info';
      this._elWeather.classList.toggle('tappable', act !== 'none');
      this._elWeather.addEventListener('click', () => this._weatherTap());
    }
    this._elClock = root.querySelector('.clock');
    this._elPeople = root.querySelector('.people');
    if (this._elPeople) {
      this._elPeople.addEventListener('click', (e) => {
        const el = e.target.closest('.person[data-entity]');
        const person = el && this._config.people.find((p) => p && p.entity === el.dataset.entity);
        if (person) this._runAction(person.tap_action || {}, 'none', person.entity);
      });
    }
    this._elButtons = root.querySelector('.buttons');
    if (this._elButtons) {
      this._elButtons.addEventListener('click', (e) => {
        const b = e.target.closest('.btn');
        if (!b || !this._hass) return;
        this._hass.callService('homeassistant', 'toggle', { entity_id: b.dataset.entity });
      });
    }
    if (c.calendar) this._mountCalendar(root.querySelector('.cal'));
    this._startClock();
    this._update();
  }

  _weatherTap() {
    this._runAction(this._config.weather_tap_action || {}, 'more-info', this._config.weather);
  }

  // Runs a tap action. `fallback` is the action used when none is configured, `entity` the one more-info opens.
  _runAction(a, fallback, entity) {
    const action = a.action || fallback;
    if (action === 'none') return;
    if (action === 'toggle-events') {
      if (this._calendar && this._calendar.togglePerson) this._calendar.togglePerson(entity);
    } else if (action === 'more-info') {
      const entityId = a.entity || entity;
      if (entityId) this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId } }));
    } else if (action === 'navigate') {
      if (!a.navigation_path) return;
      history.pushState(null, '', a.navigation_path);
      window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } }));
    } else if (action === 'url') {
      if (a.url_path) window.open(a.url_path, a.new_tab === false ? '_self' : '_blank');
    } else if (action === 'call-service') {
      const [domain, service] = String(a.service || '').split('.');
      if (domain && service && this._hass) this._hass.callService(domain, service, a.service_data || a.data || {}, a.target);
    }
  }

  _mountCalendar(host) {
    const tag = 'hearthlike-calendar-card';
    const make = () => {
      const cal = document.createElement(tag);
      // The people are shared with the calendar: they order its Day columns and filter.
      // The badges are the column headers, and a hidden person keeps an empty column under their badge.
      cal.setConfig({ type: 'custom:' + tag, person_headers: false, keep_hidden_people: true, ...this._config.calendar, people: this._config.people });
      if (this._hass) cal.hass = this._hass;
      host.appendChild(cal);
      this._calendar = cal;
    };
    if (customElements.get(tag)) make();
    else customElements.whenDefined(tag).then(() => { if (!this._calendar) make(); });
  }

  // ---- clock ----

  _startClock() {
    if (!this._elClock || this._clockTimer) return;
    this._tick();
    this._clockTimer = setInterval(() => this._tick(), 1000);
  }

  _tick() {
    if (!this._elClock) return;
    const k = this._config.clock || {};
    const text = new Date().toLocaleTimeString([], {
      hour: 'numeric', minute: '2-digit', second: k.seconds ? '2-digit' : undefined, hour12: !k.military,
    });
    if (this._elClock.textContent !== text) this._elClock.textContent = text;
  }

  // ---- state-driven sections (re-rendered only when what they show changes) ----

  _update() {
    if (!this._built || !this._hass) return;
    this._updateWeather();
    this._updatePeople();
    this._updateButtons();
  }

  _set(key, el, html) {
    if (this._sig[key] === html) return;
    this._sig[key] = html;
    el.innerHTML = html;
  }

  _updateWeather() {
    if (!this._elWeather) return;
    const id = this._config.weather;
    const st = id && this._hass.states[id];
    if (!st) { this._set('weather', this._elWeather, ''); return; }
    const icons = {
      'clear-night': 'weather-night', cloudy: 'weather-cloudy', exceptional: 'alert-circle-outline', fog: 'weather-fog',
      hail: 'weather-hail', lightning: 'weather-lightning', 'lightning-rainy': 'weather-lightning-rainy',
      partlycloudy: 'weather-partly-cloudy', pouring: 'weather-pouring', rainy: 'weather-rainy', snowy: 'weather-snowy',
      'snowy-rainy': 'weather-snowy-rainy', sunny: 'weather-sunny', windy: 'weather-windy', 'windy-variant': 'weather-windy-variant',
    };
    const t = st.attributes.temperature;
    const unit = st.attributes.temperature_unit || (this._hass.config.unit_system || {}).temperature || '';
    const temp = t == null || isNaN(Number(t)) ? '' : Math.round(Number(t)) + unit;
    this._set('weather', this._elWeather,
      `<ha-icon icon="mdi:${icons[st.state] || 'weather-cloudy'}"></ha-icon><span>${this._esc(temp)}</span>`);
  }

  _updatePeople() {
    if (!this._elPeople) return;
    const html = this._config.people.filter((p) => p && p.entity).map((p) => {
      const st = this._hass.states[p.entity];
      const name = p.name || (st && st.attributes.friendly_name) || p.entity;
      const pic = st && st.attributes.entity_picture;
      const state = st ? st.state : 'unknown';
      let badge = '';
      if (state === 'home') badge = '<span class="badge" part="badge" style="--badge:var(--success-color, #43a047)"><ha-icon icon="mdi:home"></ha-icon></span>';
      else if (state === 'not_home') badge = '<span class="badge" part="badge" style="--badge:var(--warning-color, #f57c00)"><ha-icon icon="mdi:home-export-outline"></ha-icon></span>';
      else if (state !== 'unknown' && state !== 'unavailable') badge = '<span class="badge" part="badge" style="--badge:var(--info-color, #039be5)"><ha-icon icon="mdi:map-marker"></ha-icon></span>';
      const face = pic ? `<img src="${this._esc(pic)}" alt="">` : this._esc(String(name).slice(0, 1).toUpperCase());
      const ring = p.color ? `--ring:${this._esc(p.color)};` : '';
      const action = (p.tap_action && p.tap_action.action) || 'none';
      const hidden = this._calendar && this._calendar.isPersonHidden && this._calendar.isPersonHidden(p.entity);
      return `<div class="person${action !== 'none' ? ' tappable' : ''}${hidden ? ' hidden-events' : ''}" part="person" data-entity="${this._esc(p.entity)}" style="${ring}"><div class="avatar" part="avatar">${face}${badge}</div><div class="pname" part="person-name">${this._esc(name)}</div></div>`;
    }).join('');
    this._set('people', this._elPeople, html);
  }

  _updateButtons() {
    if (!this._elButtons) return;
    const html = this._config.buttons.filter((b) => b && b.entity).map((b) => {
      const st = this._hass.states[b.entity];
      const state = st ? st.state : 'unavailable';
      const name = b.name || (st && st.attributes.friendly_name) || b.entity;
      const domain = String(b.entity).split('.')[0];
      const fallback = { light: 'mdi:lightbulb', switch: 'mdi:toggle-switch', input_boolean: 'mdi:toggle-switch', fan: 'mdi:fan' }[domain] || 'mdi:gesture-tap';
      const icon = state === 'unavailable' ? 'mdi:help-circle-outline' : (b.icon || (st && st.attributes.icon) || fallback);
      const cls = state === 'on' ? 'on' : state === 'unavailable' ? 'unavailable' : 'off';
      return `<button class="btn ${cls}" part="button button-${cls}" data-entity="${this._esc(b.entity)}"><ha-icon icon="${this._esc(icon)}" part="button-icon"></ha-icon>`
        + `<span class="bname" part="button-name">${this._esc(name)}</span>${b.show_state ? `<span class="bstate" part="button-state">${this._esc(state)}</span>` : ''}</button>`;
    }).join('');
    this._set('buttons', this._elButtons, html);
  }
}
if (!customElements.get('hearthlike-dashboard-card')) customElements.define('hearthlike-dashboard-card', HearthlikeDashboardCard);

class HearthlikeDashboardCardEditor extends HTMLElement {
  setConfig(config) {
    const next = config || {};
    // HA echoes our own config-changed back through setConfig; skip it so typing keeps its focus.
    if (this._built && JSON.stringify(next) === JSON.stringify(this._config)) return;
    this._config = next;
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this._activeTab = this._activeTab || 'general';
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    (this._calEditors || []).forEach((ed) => { ed.hass = hass; });
    this.shadowRoot?.querySelectorAll('ha-entity-picker, hearthlike-icon-field').forEach((el) => { el.hass = hass; });
  }

  connectedCallback() {
    if (this._config) this._render();
  }

  _emit() {
    this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: this._config }, bubbles: true, composed: true }));
  }

  _esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  // Set or (when value is empty) remove a top-level key.
  _setKey(key, value) {
    const cfg = { ...this._config };
    if (value === '' || value == null) delete cfg[key];
    else cfg[key] = value;
    this._config = cfg;
    this._emit();
  }

  _setItem(key, idx, field, value) {
    const list = (this._config[key] || []).map((it) => ({ ...it }));
    if (value === '' || value === false || value == null) delete list[idx][field];
    else list[idx][field] = value;
    this._config = { ...this._config, [key]: list };
    this._emit();
  }

  _addItem(key, item) {
    this._config = { ...this._config, [key]: [...(this._config[key] || []), item] };
    this._emit();
    this._renderList(key);
  }

  _moveItem(key, idx, delta) {
    const list = (this._config[key] || []).slice();
    const to = idx + delta;
    if (to < 0 || to >= list.length) return;
    [list[idx], list[to]] = [list[to], list[idx]];
    this._config = { ...this._config, [key]: list };
    this._emit();
    this._renderList(key);
  }

  _removeItem(key, idx) {
    const list = (this._config[key] || []).slice();
    list.splice(idx, 1);
    this._config = { ...this._config, [key]: list };
    this._emit();
    this._renderList(key);
  }

  _ensureBuilt() {
    if (this._built) return;
    this._built = true;
    this.shadowRoot.innerHTML = `
      <style>
        .tab-bar { display: flex; margin-bottom: 12px; border-bottom: 1px solid var(--divider-color, rgba(0,0,0,.12)); }
        .tab { flex: 1; text-align: center; padding: 8px 0; cursor: pointer; font-weight: 500; color: var(--secondary-text-color);
               border-bottom: 2px solid transparent; user-select: none; }
        .tab.active { color: var(--primary-color); border-bottom-color: var(--primary-color); }
        .pane { display: none; }
        .pane.active { display: block; }
        .wrap { display: flex; flex-direction: column; gap: 12px; padding: 8px 0; }
        .hint { font-size: 12px; color: var(--secondary-text-color); }
        .empty { font-size: 13px; color: var(--secondary-text-color); }
        .row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 8px; border: 1px solid var(--divider-color); border-radius: 8px; }
        .row ha-entity-picker, .row hearthlike-icon-field { flex: 1 1 100%; min-width: 0; }
        .row input[type=text] { flex: 1 1 120px; min-width: 0; font: inherit; padding: 8px; border-radius: 6px;
                                border: 1px solid var(--divider-color); background: var(--card-background-color); color: var(--primary-text-color); }
        .row input[type=color] { width: 40px; height: 36px; padding: 0; border: 1px solid var(--divider-color); border-radius: 6px; background: none; }
        .row select { font: inherit; padding: 6px; border-radius: 6px; border: 1px solid var(--divider-color); background: var(--card-background-color); color: var(--primary-text-color); max-width: 100%; }
        .row label.chk { display: flex; align-items: center; gap: 4px; font-size: 14px; color: var(--primary-text-color); }
        .actions { margin-left: auto; display: flex; align-items: center; }
        .move:disabled { opacity: 0.3; cursor: default; }
        .remove, .move { background: none; border: none; color: var(--secondary-text-color); font-size: 16px; cursor: pointer; padding: 4px 8px; }
        .remove:hover { color: #e24b4a; }
        .add { align-self: flex-start; font: inherit; font-size: 14px; font-weight: 600; padding: 8px 14px; border-radius: 6px;
               border: 1px solid var(--divider-color); background: none; color: var(--primary-color, #14b8a6); cursor: pointer; }
        .field { display: flex; flex-direction: column; gap: 6px; }
        textarea { font: 13px/1.4 monospace; padding: 8px; border-radius: 6px; border: 1px solid var(--divider-color); background: var(--card-background-color); color: var(--primary-text-color); resize: vertical; box-sizing: border-box; width: 100%; }
        .field label.chk { display: flex; align-items: center; gap: 6px; font-size: 14px; }
        .field select, .field input[type=text] { font: inherit; padding: 8px; border-radius: 6px; border: 1px solid var(--divider-color); background: var(--card-background-color); color: var(--primary-text-color); box-sizing: border-box; width: 100%; }
        .field .bad { border-color: #e24b4a; }
        details.adv summary { cursor: pointer; font-size: 14px; color: var(--primary-text-color); padding: 4px 0; }
        details.adv textarea { margin-top: 8px; }
      </style>
      <div class="tab-bar">
        <div class="tab" data-tab="general">General</div>
        <div class="tab" data-tab="people">People</div>
        <div class="tab" data-tab="calendars">Calendars</div>
        <div class="tab" data-tab="views">Views</div>
        <div class="tab" data-tab="buttons">Buttons</div>
      </div>
      <div class="pane" data-pane="general"></div>
      <div class="pane" data-pane="people"></div>
      <div class="pane" data-pane="calendars"></div>
      <div class="pane" data-pane="views"></div>
      <div class="pane" data-pane="buttons"></div>`;
    this.shadowRoot.querySelectorAll('.tab').forEach((el) => {
      el.addEventListener('click', () => this._setTab(el.dataset.tab));
    });
    // The calendar card's editor supplies the Calendars and Views tabs: one instance for each, with no tab bar of its own.
    const mountCal = () => {
      this._calEditors = ['calendars', 'views'].map((section) => {
        const ed = document.createElement('hearthlike-calendar-card-editor');
        ed.section = section;
        ed.addEventListener('config-changed', (ev) => {
          ev.stopPropagation();
          const cal = { ...ev.detail.config };
          delete cal.type;
          this._config = { ...this._config, calendar: cal };
          this._emit();
          // The other half shows the same config.
          this._calEditors.forEach((other) => { if (other !== ed) other.setConfig({ type: 'custom:hearthlike-calendar-card', ...cal }); });
        });
        this.shadowRoot.querySelector(`[data-pane="${section}"]`).appendChild(ed);
        if (this._hass) ed.hass = this._hass;
        ed.setConfig({ type: 'custom:hearthlike-calendar-card', ...(this._config.calendar || {}) });
        return ed;
      });
    };
    if (customElements.get('hearthlike-calendar-card-editor')) mountCal();
    else customElements.whenDefined('hearthlike-calendar-card-editor').then(mountCal);
  }

  // Pickers are configured before they are attached: ha-entity-picker renders from this.hass
  // as soon as it connects, so setting it afterwards can leave an empty, dead picker.
  _picker(domains, label, value, onChange) {
    const el = document.createElement('ha-entity-picker');
    el.hass = this._hass;
    if (domains) el.includeDomains = domains;
    el.label = label;
    el.value = value || '';
    el.allowCustomEntity = true;
    el.addEventListener('value-changed', (ev) => onChange(ev.detail.value || ''));
    return el;
  }

  _renderGeneral() {
    const pane = this.shadowRoot.querySelector('[data-pane="general"]');
    const clock = this._config.clock;
    const tap = this._config.weather_tap_action || {};
    pane.innerHTML = `
      <div class="wrap">
        <div class="field">
          <div id="weather-slot"></div>
          <div class="hint">Shows its temperature and condition icon in the header. Leave empty to hide the weather.</div>
        </div>
        <div class="field">
          <label for="wta-action">When the weather is tapped</label>
          <select id="wta-action">
            ${[['more-info', 'Open the entity popup (default)'], ['navigate', 'Go to a dashboard path'], ['url', 'Open a URL'], ['call-service', 'Call a service'], ['none', 'Do nothing']]
              .map(([v, l]) => `<option value="${v}" ${tap.action === v || (!tap.action && v === 'more-info') ? 'selected' : ''}>${l}</option>`).join('')}
          </select>
          <input type="text" id="wta-path" placeholder="/lovelace/forecast" value="${this._esc(tap.navigation_path || '')}">
          <input type="text" id="wta-url" placeholder="https://example.com" value="${this._esc(tap.url_path || '')}">
          <input type="text" id="wta-service" placeholder="domain.service, e.g. script.turn_on" value="${this._esc(tap.service || '')}">
          <textarea id="wta-data" rows="3" spellcheck="false" placeholder='Service data as JSON, e.g. {"entity_id": "script.example"}'>${this._esc(tap.service_data ? JSON.stringify(tap.service_data) : '')}</textarea>
        </div>
        <div class="field">
          <label class="chk"><input type="checkbox" id="clock-on" ${clock ? 'checked' : ''}> Show clock</label>
          <label class="chk"><input type="checkbox" id="clock-mil" ${clock && clock.military ? 'checked' : ''} ${clock ? '' : 'disabled'}> 24-hour time</label>
          <label class="chk"><input type="checkbox" id="clock-sec" ${clock && clock.seconds ? 'checked' : ''} ${clock ? '' : 'disabled'}> Show seconds</label>
        </div>
        <details class="field adv" ${this._config.style ? 'open' : ''}>
          <summary>Advanced: custom CSS</summary>
          <textarea id="css" rows="6" spellcheck="false" placeholder=".avatar { border-width: 5px; }&#10;.clock { color: orange; }">${this._esc(this._config.style || '')}</textarea>
          <div class="hint">Applied inside the card. Classes: .header .weather .clock .people .person .avatar .badge .pname .buttons .btn .bname. Variables: --hearthlike-avatar-size, --hearthlike-ring-width, --hearthlike-background and more (see the README).</div>
        </details>
        <div class="hint">Use this card on a view set to Panel mode so it can fill the screen.</div>
      </div>`;
    pane.querySelector('#css').addEventListener('input', (ev) => this._setKey('style', ev.target.value.trim() ? ev.target.value : ''));
    pane.querySelector('#weather-slot').replaceWith(this._picker(['weather'], 'Weather entity', this._config.weather, (v) => this._setKey('weather', v)));
    const setTapVisibility = () => {
      const act = pane.querySelector('#wta-action').value;
      const show = { path: act === 'navigate', url: act === 'url', service: act === 'call-service', data: act === 'call-service' };
      Object.entries(show).forEach(([k, v]) => { pane.querySelector('#wta-' + k).style.display = v ? '' : 'none'; });
    };
    const setTap = () => {
      setTapVisibility();
      const act = pane.querySelector('#wta-action').value;
      let cfg = '';
      if (act === 'none') cfg = { action: 'none' };
      else if (act === 'navigate') cfg = { action: 'navigate', navigation_path: pane.querySelector('#wta-path').value.trim() };
      else if (act === 'url') cfg = { action: 'url', url_path: pane.querySelector('#wta-url').value.trim() };
      else if (act === 'call-service') {
        cfg = { action: 'call-service', service: pane.querySelector('#wta-service').value.trim() };
        const dataEl = pane.querySelector('#wta-data');
        const raw = dataEl.value.trim();
        dataEl.classList.remove('bad');
        if (raw) {
          try { cfg.service_data = JSON.parse(raw); } catch (e) { dataEl.classList.add('bad'); }
        }
      }
      this._setKey('weather_tap_action', cfg);
    };
    pane.querySelector('#wta-action').addEventListener('change', setTap);
    ['#wta-path', '#wta-url', '#wta-service', '#wta-data'].forEach((sel) => pane.querySelector(sel).addEventListener('input', setTap));
    setTapVisibility();
    const setClock = () => {
      const on = pane.querySelector('#clock-on').checked;
      const clockCfg = on ? {
        military: pane.querySelector('#clock-mil').checked,
        seconds: pane.querySelector('#clock-sec').checked,
      } : '';
      pane.querySelector('#clock-mil').disabled = !on;
      pane.querySelector('#clock-sec').disabled = !on;
      this._setKey('clock', clockCfg);
    };
    pane.querySelectorAll('input[type=checkbox]').forEach((el) => el.addEventListener('change', setClock));
  }

  _renderList(key) {
    const pane = this.shadowRoot.querySelector(`[data-pane="${key}"]`);
    const items = this._config[key] || [];
    const people = key === 'people';
    const rows = items.map((it, idx) => `
      <div class="row" data-idx="${idx}">
        <div class="picker-slot" data-idx="${idx}"></div>
        <input type="text" class="f-name" data-idx="${idx}" placeholder="Name (optional)" value="${this._esc(it.name || '')}">
        ${people
          ? `<input type="color" class="f-color" data-idx="${idx}" title="Ring and name colour" value="${this._esc(/^#[0-9a-f]{6}$/i.test(it.color || '') ? it.color : '#378add')}">
             <select class="f-tap" data-idx="${idx}" title="When tapped">
               ${[['', 'Tap: do nothing'], ['toggle-events', 'Tap: show or hide events'], ['more-info', 'Tap: open the person popup']]
                 .map(([v, l]) => `<option value="${v}" ${((it.tap_action && it.tap_action.action) || '') === v ? 'selected' : ''}>${l}</option>`).join('')}
             </select>`
          : `<div class="icon-slot" data-idx="${idx}"></div>
             <label class="chk"><input type="checkbox" class="f-state" data-idx="${idx}" ${it.show_state ? 'checked' : ''}> Show state</label>`}
        <span class="actions">
          <button class="move move-up" data-idx="${idx}" title="Move up" ${idx === 0 ? 'disabled' : ''}>&#9650;</button>
          <button class="move move-down" data-idx="${idx}" title="Move down" ${idx === items.length - 1 ? 'disabled' : ''}>&#9660;</button>
          <button class="remove" data-idx="${idx}" title="Remove">&#10005;</button>
        </span>
      </div>`).join('');
    pane.innerHTML = `
      <div class="wrap">
        <div class="hint">${people
          ? 'Badges shown under the header: photo, home/away indicator and name.'
          : 'Tiles along the bottom. Tapping one toggles the entity (lights, switches, ...).'}</div>
        ${items.length ? rows : `<div class="empty">${people ? 'No people yet.' : 'No buttons yet.'}</div>`}
        <button class="add">+ Add ${people ? 'person' : 'button'}</button>
      </div>`;
    pane.querySelectorAll('.picker-slot').forEach((slot) => {
      const idx = Number(slot.dataset.idx);
      slot.replaceWith(this._picker(people ? ['person'] : null, people ? 'Person' : 'Entity', items[idx].entity,
        (v) => this._setItem(key, idx, 'entity', v)));
    });
    pane.querySelectorAll('.f-name').forEach((el) => el.addEventListener('input', () => this._setItem(key, Number(el.dataset.idx), 'name', el.value.trim())));
    pane.querySelectorAll('.f-tap').forEach((el) => el.addEventListener('change', () => this._setItem(key, Number(el.dataset.idx), 'tap_action', el.value ? { action: el.value } : '')));
    pane.querySelectorAll('.f-color').forEach((el) => el.addEventListener('input', () => this._setItem(key, Number(el.dataset.idx), 'color', el.value)));
    // Buttons draw icons only, so no emoji row here.
    pane.querySelectorAll('.icon-slot').forEach((slot) => {
      const idx = Number(slot.dataset.idx);
      const field = document.createElement('hearthlike-icon-field');
      field.emoji = false;
      field.label = 'Icon (optional)';
      field.value = items[idx].icon || '';
      field.hass = this._hass;
      field.addEventListener('icon-changed', (ev) => this._setItem(key, idx, 'icon', ev.detail.value));
      slot.replaceWith(field);
    });
    pane.querySelectorAll('.f-state').forEach((el) => el.addEventListener('change', () => this._setItem(key, Number(el.dataset.idx), 'show_state', el.checked)));
    pane.querySelectorAll('.move-up').forEach((el) => el.addEventListener('click', () => this._moveItem(key, Number(el.dataset.idx), -1)));
    pane.querySelectorAll('.move-down').forEach((el) => el.addEventListener('click', () => this._moveItem(key, Number(el.dataset.idx), 1)));
    pane.querySelectorAll('.remove').forEach((el) => el.addEventListener('click', () => this._removeItem(key, Number(el.dataset.idx))));
    pane.querySelector('.add').addEventListener('click', () => this._addItem(key, { entity: '' }));
  }

  _render() {
    this._ensureBuilt();
    this._renderGeneral();
    this._renderList('people');
    this._renderList('buttons');
    (this._calEditors || []).forEach((ed) => ed.setConfig({ type: 'custom:hearthlike-calendar-card', ...(this._config.calendar || {}) }));
    this._setTab(this._activeTab);
  }

  _setTab(tab) {
    this._activeTab = tab;
    this.shadowRoot.querySelectorAll('.tab').forEach((el) => el.classList.toggle('active', el.dataset.tab === tab));
    this.shadowRoot.querySelectorAll('.pane').forEach((el) => el.classList.toggle('active', el.dataset.pane === tab));
  }
}
if (!customElements.get('hearthlike-dashboard-card-editor')) customElements.define('hearthlike-dashboard-card-editor', HearthlikeDashboardCardEditor);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'hearthlike-dashboard-card'))
  window.customCards.push({
    type: 'hearthlike-dashboard-card',
    name: 'HearthLike Dashboard Card',
    description: 'All-in-one family wall display for a panel view: weather and clock, people badges, the calendar, and quick toggle buttons.',
  });

// Version banner. dist/build.sh fills in the version from CHANGELOG.md; unbundled or unreleased shows "dev".
console.info(
  '%c HEARTHLIKE-DASHBOARD-CARD %c ' + ('__HEARTHLIKE_VERSION__'.startsWith('__') ? 'dev' : 'v__HEARTHLIKE_VERSION__') + ' ',
  'color:#fff;background:#03a9f4;font-weight:700;',
  'color:#03a9f4;background:#fff;font-weight:700;'
);

}

// ---- www/hearthlike-cards/hearthlike-day-card.js ----
{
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
      <div class="allday-box" data-idx="${idx}" style="top:${62 * item.lane}px;left:${left};width:${width};height:57px;background:${item.color}">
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
          <div class="event${isPast ? ' past' : ''}${e.height < 44 ? ' small' : ''}" data-idx="${idx}" style="top:${e.top}px;height:${e.height}px;left:calc(${e.leftPct}% + ${gap}px);width:calc(${e.widthPct}% - ${2 * gap}px);background:${e.color}">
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

}

// ---- www/hearthlike-cards/hearthlike-fab-card.js ----
{
// hearthlike-fab-card.js
//
// A floating "+" button that opens a dialog to add a calendar event. The calendar card has the same button built in;
// this one is for dashboards that show the day, week or month cards on their own.
//
// Config: calendars (optional) - the calendars the dialog offers, as entity ids or { entity } objects. Without it,
// every calendar in Home Assistant is offered.

class HearthlikeFabCard extends HTMLElement {
  static getStubConfig() {
    return {};
  }

  setConfig(config) {
    this._config = config || {};
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this._dialogOpen = false;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
  }

  getCardSize() {
    return 0;
  }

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

  // The next half hour, as HH:mm (never past 23).
  _nowTimeStr() {
    const d = new Date();
    const minutes = d.getMinutes() < 30 ? 30 : 0;
    let hours = d.getHours() + (d.getMinutes() < 30 ? 0 : 1);
    if (hours > 23) hours = 23;
    return this._pad(hours) + ':' + this._pad(minutes);
  }

  _addOneDay(ymd) {
    const d = new Date(ymd + 'T00:00:00');
    d.setDate(d.getDate() + 1);
    return d.getFullYear() + '-' + this._pad(d.getMonth() + 1) + '-' + this._pad(d.getDate());
  }

  // The calendars the dialog offers: the configured ones (except those set to `add: false`), or every calendar
  // in Home Assistant. Only calendars that can take new events are listed.
  _calendarEntities() {
    if (!this._hass) return [];
    const CREATE_EVENT = 1;
    const canCreate = (id) => id && this._hass.states[id] && ((this._hass.states[id].attributes || {}).supported_features || 0) & CREATE_EVENT;
    const toOption = (id) => ({
      id,
      name: (this._hass.states[id].attributes && this._hass.states[id].attributes.friendly_name) || id,
    });
    const configured = this._config && Array.isArray(this._config.calendars) ? this._config.calendars : null;
    if (configured) {
      return configured
        .filter((c) => !(c && typeof c === 'object' && c.add === false))
        .map((c) => (typeof c === 'string' ? c : c && (c.entity || c.entity_id)))
        .filter(canCreate)
        .map(toOption);
    }
    return Object.keys(this._hass.states)
      .filter((id) => id.startsWith('calendar.'))
      .filter(canCreate)
      .map(toOption);
  }

  _closeAddDialog() {
    const existing = this.shadowRoot.querySelector('ha-dialog.hearthlike-add-dialog');
    if (existing) existing.remove();
    this._dialogOpen = false;
  }

  _openAddDialog() {
    if (this._dialogOpen) return;
    this._closeAddDialog();
    const calendars = this._calendarEntities();
    const today = this._todayStr();
    const startTime = this._nowTimeStr();
    // The event ends an hour after it starts.
    const [startHour, startMinute] = startTime.split(':').map(Number);
    const endHour = Math.min(startHour + 1, 23);
    const endTime = this._pad(endHour) + ':' + this._pad(startMinute);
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
            ${calendars.length ? calendars.map((c) => `<option value="${this._esc(c.id)}">${this._esc(c.name)}</option>`).join('') : '<option value="">No calendar can add events</option>'}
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
            <input class="af-input" id="af-start-time" type="time" value="${startTime}" />
          </label>
        </div>
        <div class="af-row">
          <label class="af-field">
            <span class="af-label">End date</span>
            <input class="af-input" id="af-end-date" type="date" value="${today}" />
          </label>
          <label class="af-field" id="af-end-time-wrap">
            <span class="af-label">End time</span>
            <input class="af-input" id="af-end-time" type="time" value="${endTime}" />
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
    // Hiding the times while "All day" is ticked.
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

    const data = { entity_id: entityId, summary: title };
    if (description) data.description = description;
    if (isAllDay) {
      if (!startDate) {
        errorEl.textContent = 'Start date is required.';
        return;
      }
      // An all-day event's end date is the day after its last day.
      const effectiveEnd = endDate && endDate > startDate ? this._addOneDay(endDate) : this._addOneDay(startDate);
      data.start_date = startDate;
      data.end_date = effectiveEnd;
    } else {
      if (!(startDate && startTime && endDate && endTime)) {
        errorEl.textContent = 'Start and end date/time are required.';
        return;
      }
      const start = startDate + 'T' + startTime + ':00';
      const end = endDate + 'T' + endTime + ':00';
      if (end <= start) {
        errorEl.textContent = 'End must be after start.';
        return;
      }
      data.start_date_time = start;
      data.end_date_time = end;
    }

    try {
      await this._hass.callService('calendar', 'create_event', data);
      this._closeAddDialog();
      // A persistent marker as well as an event, so day, week and month cards on a tab that isn't showing
      // also load again when they come back.
      window.__hearthlikeCalendarUpdatedAt = Date.now();
      window.dispatchEvent(new CustomEvent('hearthlike-calendar-updated'));
    } catch (e) {
      errorEl.textContent = 'Failed to create event: ' + (e && e.message ? e.message : 'unknown error');
    }
  }

  _render() {
    if (!this.shadowRoot) return;
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          position: relative;
          display: block;
          width: 100%;
          height: 100%;
          pointer-events: none;
        }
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
          pointer-events: auto;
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
      <button class="fab" id="fab-btn" aria-label="Add event"><svg viewBox="0 0 24 24" width="32" height="32" aria-hidden="true"><path fill="currentColor" d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg></button>
    `;
    this.shadowRoot.getElementById('fab-btn').addEventListener('click', () => this._openAddDialog());
  }
}
if (!customElements.get('hearthlike-fab-card')) customElements.define('hearthlike-fab-card', HearthlikeFabCard);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'hearthlike-fab-card'))
  window.customCards.push({
    type: 'hearthlike-fab-card',
    name: 'HearthLike Add-Event FAB',
    description: 'Floating add-event button, inspired by Hearth Display',
  });

// Version banner. dist/build.sh fills in the version from CHANGELOG.md; unbundled or unreleased shows "dev".
console.info(
  '%c HEARTHLIKE-FAB-CARD %c ' + ('__HEARTHLIKE_VERSION__'.startsWith('__') ? 'dev' : 'v__HEARTHLIKE_VERSION__') + ' ',
  'color:#fff;background:#03a9f4;font-weight:700;',
  'color:#03a9f4;background:#fff;font-weight:700;'
);

}

// ---- www/hearthlike-cards/hearthlike-icon-field.js ----
{
// hearthlike-icon-field.js
//
// The icon input used by the card editors: Home Assistant's icon picker (search MDI and installed icon sets, or
// type any other value), plus a row of tappable emoji with the ones that suit the calendar's name first.
//
// Properties: hass, value, label, entities (calendar entity ids) and hint (a column name) to rank the emoji,
// emoji (false hides the row). Fires "icon-changed" with { value }.

// [emoji, words it stands for]. A word matches the start of a word in the calendar's names.
const HEARTHLIKE_EMOJI = [
  ['👨‍👩‍👧', 'family'],
  ['🎂', 'birthday anniversary'],
  ['🏫', 'school class teacher'],
  ['💼', 'work office job meeting'],
  ['⚽', 'soccer'],
  ['🩺', 'doctor medical health clinic appointment'],
  ['🎵', 'music piano choir chorus band concert orchestra'],
  ['✈️', 'travel trip flight vacation'],
  ['🗑️', 'trash garbage recycl waste'],
  ['🏒', 'hockey'],
  ['🏀', 'basketball'],
  ['⚾', 'baseball softball'],
  ['🏈', 'football'],
  ['🏊', 'swim pool'],
  ['🤸', 'gymnastics tumbling cheer'],
  ['💃', 'dance ballet'],
  ['🏋️', 'gym workout fitness sport practice'],
  ['🎨', 'art craft'],
  ['📚', 'study library reading homework book'],
  ['🧒', 'kid child'],
  ['🦷', 'dentist dental orthodont'],
  ['🐾', 'pet dog cat vet'],
  ['🚗', 'car drive carpool'],
  ['🍽️', 'dinner meal food menu lunch'],
  ['🛒', 'grocery shopping'],
  ['🧹', 'chore clean'],
  ['🌳', 'yard garden outdoor camp'],
  ['⛪', 'church worship'],
  ['💰', 'bill pay money budget'],
  ['🎉', 'party holiday event celebrat'],
  ['⭐', 'favorite important'],
];
const HEARTHLIKE_EMOJI_SHOWN = 8;

class HearthlikeIconField extends HTMLElement {
  connectedCallback() {
    // Properties set before this element was defined sit on the instance; hand them to the setters.
    for (const key of ['hass', 'value', 'label', 'entities', 'hint', 'emoji']) {
      if (Object.prototype.hasOwnProperty.call(this, key)) {
        const v = this[key];
        delete this[key];
        this[key] = v;
      }
    }
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._picker) {
      this._picker.hass = hass;
      this._renderEmoji();
    } else this._render();
  }

  set value(v) {
    this._value = v || '';
    if (this._picker) this._picker.value = this._value;
    this._renderEmoji();
  }

  get value() {
    return this._value || '';
  }

  set label(v) {
    this._label = v;
    if (this._picker) this._picker.label = v;
  }

  set entities(v) {
    this._entities = Array.isArray(v) ? v : [];
    this._renderEmoji();
  }

  set hint(v) {
    this._hint = v || '';
    this._renderEmoji();
  }

  set emoji(v) {
    this._noEmoji = v === false;
    this._renderEmoji();
  }

  _render() {
    if (!this.isConnected) return;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.innerHTML = `
        <style>
          :host { display:block; }
          .emoji { display:flex; flex-wrap:wrap; align-items:center; gap:4px; margin-top:4px; }
          .emoji:empty { display:none; }
          button { font:inherit; cursor:pointer; border-radius:6px; border:1px solid transparent; background:none; color:var(--primary-text-color); }
          .pick { font-size:20px; line-height:1; padding:5px; }
          .pick:hover { border-color:var(--divider-color); }
          .pick.selected { border-color:var(--primary-color); background:color-mix(in srgb, var(--primary-color) 15%, transparent); }
          .more { font-size:13px; padding:6px 8px; color:var(--primary-color); }
        </style>
        <div class="picker"></div>
        <div class="emoji"></div>`;
      this.shadowRoot.querySelector('.emoji').addEventListener('click', (ev) => {
        const button = ev.target.closest('button');
        if (!button) return;
        if (button.classList.contains('more')) {
          this._all = !this._all;
          this._renderEmoji();
        } else {
          // Tapping the selected emoji again clears the icon.
          this._pick(button.dataset.emoji === this.value ? '' : button.dataset.emoji);
        }
      });
    }
    // HA pickers need hass before they can render.
    if (!this._picker && this._hass) {
      const picker = document.createElement('ha-selector');
      picker.hass = this._hass;
      picker.selector = { icon: {} };
      picker.label = this._label || 'Icon (optional)';
      picker.required = false;
      picker.value = this.value;
      picker.addEventListener('value-changed', (ev) => {
        ev.stopPropagation();
        this._pick(ev.detail.value || '');
      });
      this.shadowRoot.querySelector('.picker').appendChild(picker);
      this._picker = picker;
    }
    this._renderEmoji();
  }

  _pick(value) {
    if (value === this.value) return;
    this.value = value;
    this.dispatchEvent(new CustomEvent('icon-changed', { detail: { value } }));
  }

  // Emoji suiting the column name come first, then those suiting the calendars' names, then the rest.
  _rankedEmoji() {
    const calendars = (this._entities || []).map((id) => {
      const st = this._hass && this._hass.states && this._hass.states[id];
      return id + ' ' + ((st && st.attributes && st.attributes.friendly_name) || '');
    }).join(' ');
    const suits = (text) => {
      const clean = String(text || '').replace(/[._]/g, ' ');
      return ([, words]) => words.split(' ').some((w) => new RegExp('\\b' + w, 'i').test(clean));
    };
    return [...new Set([
      ...HEARTHLIKE_EMOJI.filter(suits(this._hint)),
      ...HEARTHLIKE_EMOJI.filter(suits(calendars)),
      ...HEARTHLIKE_EMOJI,
    ])];
  }

  _renderEmoji() {
    const row = this.shadowRoot && this.shadowRoot.querySelector('.emoji');
    if (!row) return;
    if (this._noEmoji) {
      row.innerHTML = '';
      return;
    }
    const ranked = this._rankedEmoji();
    row.innerHTML = (this._all ? ranked : ranked.slice(0, HEARTHLIKE_EMOJI_SHOWN))
      .map(([emoji, words]) => {
        const name = words.split(' ')[0];
        const selected = emoji === this.value;
        return `<button type="button" class="pick${selected ? ' selected' : ''}" data-emoji="${emoji}" title="${name}" aria-label="${name}" aria-pressed="${selected}">${emoji}</button>`;
      })
      .join('') + `<button type="button" class="more">${this._all ? 'Fewer' : 'More…'}</button>`;
  }
}
if (!customElements.get('hearthlike-icon-field')) customElements.define('hearthlike-icon-field', HearthlikeIconField);

}

// ---- www/hearthlike-cards/hearthlike-live-events.js ----
{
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

}

// ---- www/hearthlike-cards/hearthlike-month-card.js ----
{
// Styles both layouts share: the top bar, event icons and the event dialogs.
const HEARTHLIKE_MONTH_SHARED_CSS = `
  .evicon { display:inline-block; width:1.15em; height:1.15em; margin-right:0.35em; vertical-align:-0.2em; --mdc-icon-size:1.15em; object-fit:contain; } span.evicon { width:auto; height:auto; line-height:1; vertical-align:baseline; } ha-icon.evicon { display:inline-flex; align-items:center; justify-content:center; line-height:0; } .evpic { border-radius:50%; object-fit:cover; }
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
`;

class HearthlikeMonthCard extends HTMLElement {
  // Used when auto-discovering calendars (no "calendars" configured at all)
  // so every calendar gets a distinct, stable color without the user having
  // to pick one. Same palette hearthlike-day-card/hearthlike-week-card use, kept in
  // sync on purpose so a calendar gets the same color on every tab.
  _DEFAULT_PALETTE = ['#378ADD', '#E67E22', '#8E44AD', '#27AE60', '#E74C3C', '#16A085', '#F39C12', '#2980B9'];
  static getStubConfig() {
    // Empty config: with no "calendars" set at all, the card auto-discovers
    // every calendar.* entity on the system, so it renders something useful
    // immediately. Add a "calendars" array to pick specific calendars and
    // assign your own colors.
    return {};
  }
  static getConfigElement() {
    return document.createElement('hearthlike-month-card-editor');
  }
  setConfig(config) {
    config = config || {};
    this._config = {
      // "events" (default): event boxes inside each day, each week as tall as its busiest day.
      // "dots": a dot per calendar on each day and the selected day's events listed below.
      layout: config.layout === 'dots' ? 'dots' : 'events',
      // An empty/omitted "calendars" is the auto-discovery signal (see
      // _getCalendars) rather than an error - lets the card work with zero
      // configuration and still let power users lock in an explicit list.
      calendars: this._withColors(Array.isArray(config.calendars) ? config.calendars.filter((c) => c && c.entity) : []),
      // The first day of the week: 0 Sunday (default), 1 Monday or 6 Saturday.
      week_start: { monday: 1, saturday: 6 }[config.week_start] || 0,
      // Keep a copy of the last loaded events in this browser, to show right after a reload.
      cache_events: config.cache_events === true,
    };
    this._pinnedThisMonth = true;
    this._selectedMonthStart = this._startOfMonth(new Date());
    this._events = null;
    this._fetchedKey = null;
    // Tracks the last "hearthlike-calendar-updated" signal this card has acted
    // on (see _maybeFetch) - same persistent-marker approach hearthlike-day-card
    // and hearthlike-week-card use, so it still works even if this card wasn't
    // mounted (e.g. a different tab was active) when the FAB created an event.
    this._lastCalendarUpdateSeen = window.__hearthlikeCalendarUpdatedAt || 0;
    // Like hearthlike-day-card/hearthlike-week-card's auto-centering: keep scrolling
    // the current week to the top of the grid on every render (initial load,
    // periodic tick, month change) until the viewer actually scrolls the
    // grid themselves, rather than a one-shot "scroll once" that can lose a
    // timing race against layout.
    this._userScrolledMonth = false;
    // dots layout: the tapped day (YYYY-MM-DD); null means today.
    this._selectedDay = null;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this._watchIconErrors();
    }
    this._render();
  }
  set hass(hass) {
    this._hass = hass;
    // Lets the stylesheet soften the past-event dimming on light themes.
    this.toggleAttribute('light', !!(hass && hass.themes && hass.themes.darkMode === false));
    this._startTicking();
    this._maybeFetch();
  }
  connectedCallback() {
    this._startTicking();
    // The tabbed-card this lives in disconnects/reconnects the same element
    // on every tab switch, which resets native scrollTop to 0. Treat
    // "reconnected" as "the viewer just switched into this view" and always
    // re-scroll to the current week, mirroring the day/week cards' approach.
    this._userScrolledMonth = false;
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
    if (this._monthResizeObserver) this._monthResizeObserver.disconnect();
    if (this._onCalendarUpdated) {
      window.removeEventListener('hearthlike-calendar-updated', this._onCalendarUpdated);
      this._onCalendarUpdated = null;
    }
  }
  // Called when the "+" FAB successfully creates a new event, so the newly
  // added event shows up immediately instead of waiting for the next 30s
  // poll or a manual reload.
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
    this._selectedDay = null;
    if (this._dateKey(this._selectedMonthStart) !== this._dateKey(this._startOfMonth(new Date()))) this._goThisMonth();
    else this._maybeFetch(true);
  }
  getCardSize() {
    return 10;
  }
  // Returns the configured calendars, or - if "calendars" was left empty in
  // the config - auto-discovers one entry per calendar.* entity currently
  // known to hass, sorted for a stable order, colored from the default
  // palette. This is what lets the card render usefully with zero config.
  _getCalendars() {
    if (this._config.calendars && this._config.calendars.length) return this._config.calendars;
    if (!this._hass || !this._hass.states) return [];
    const calIds = Object.keys(this._hass.states)
      .filter((id) => id.startsWith('calendar.'))
      .sort();
    return calIds.map((id, i) => ({
      entity: id,
      color: this._DEFAULT_PALETTE[i % this._DEFAULT_PALETTE.length],
    }));
  }
  // A calendar listed without a color gets one from the palette, by its place in the list.
  _withColors(calendars) {
    return calendars.map((c, i) => (c.color ? c : { ...c, color: this._DEFAULT_PALETTE[i % this._DEFAULT_PALETTE.length] }));
  }
  _startOfDay(d) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  }
  _startOfWeek(d) {
    const x = this._startOfDay(d);
    x.setDate(x.getDate() - ((x.getDay() - this._config.week_start + 7) % 7)); // back up to the first day of the week
    return x;
  }
  // Hidden by the calendar card's filter. They stay loaded, so showing them again needs no request.
  set hiddenCalendars(list) {
    this._hidden = new Set(list || []);
    this._render();
  }
  _shownCalendars() {
    return this._getCalendars().filter((c) => !this._hidden || !this._hidden.has(c.entity));
  }
  _startOfMonth(d) {
    return new Date(d.getFullYear(), d.getMonth(), 1);
  }
  _dateKey(d) {
    return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
  }
  _localYMD(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }
  // Builds the full set of day cells for a calendar-style month grid: starts
  // on the first day of the week on/before the 1st of the month and always
  // ends on the last day of a week, so every row is a complete week (4-6 rows
  // depending on the month), matching how a normal calendar app lays out a month.
  _buildMonthDays(monthStart) {
    const gridStart = this._startOfWeek(monthStart);
    const lastDayOfMonth = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 0);
    const days = [];
    const cur = new Date(gridStart);
    for (;;) {
      days.push(new Date(cur));
      const completedWeek = cur.getDay() === (this._config.week_start + 6) % 7;
      const pastMonthEnd = cur.getTime() >= lastDayOfMonth.getTime();
      cur.setDate(cur.getDate() + 1);
      if (completedWeek && pastMonthEnd) break;
      if (days.length >= 42) break; // safety cap: 6 weeks
    }
    return days;
  }
  _startTicking() {
    if (this._tickStarted) return;
    this._tickStarted = true;
    this._interval = setInterval(() => {
      if (this._pinnedThisMonth) {
        const thisMonth = this._startOfMonth(new Date());
        if (thisMonth.getTime() !== this._selectedMonthStart.getTime()) {
          this._selectedMonthStart = thisMonth;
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
      if (!this._config.cache_events) Live.forget(this._hass, entity, start, end);
      else {
        const saved = Live.saved(this._hass, entity, start, end);
        if (saved) events[entity] = saved;
      }
    }
    if (Object.keys(events).length) this._renderSoon();
    return events;
  }

  // force: re-query even when this range is already loaded. 'tick' (the 30s timer and change notices) only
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
    const key = this._dateKey(this._selectedMonthStart);
    const days = this._buildMonthDays(this._selectedMonthStart);
    const start = days[0];
    const end = new Date(days[days.length - 1]);
    end.setDate(end.getDate() + 1);
    const live = this._watch(start, end);
    if (!force && this._fetchedKey === key && this._events) return;
    this._fetchedKey = key;
    // One request per calendar at a time. A new range (_events cleared) or a forced refresh (_load cleared)
    // starts over, and answers to older requests are ignored.
    if (!this._load || this._load.events !== this._events) {
      if (!this._events) this._events = this._savedEvents(this._getCalendars().map((c) => c.entity), start, end);
      this._load = { events: this._events, busy: new Set() };
    }
    const load = this._load;
    const current = () => this._load === load && this._events === load.events;
    await Promise.all(
      this._getCalendars().map(async (cal) => {
        if (load.busy.has(cal.entity)) return;
        if (force === 'tick' && live && load.events[cal.entity] && !live.due(this._hass, cal.entity)) return;
        load.busy.add(cal.entity);
        const loaded = live && live.loading(cal.entity);
        let ok = false;
        try {
          const path =
            'calendars/' +
            cal.entity +
            '?start=' +
            encodeURIComponent(start.toISOString()) +
            '&end=' +
            encodeURIComponent(end.toISOString());
          const events = (await this._hass.callApi('GET', path)) || [];
          ok = true;
          if (this._config.cache_events && live) window.HearthlikeLiveEvents.save(this._hass, cal.entity, start, end, events);
          // Draw each calendar as soon as it arrives.
          if (current() && JSON.stringify(load.events[cal.entity]) !== JSON.stringify(events)) {
            load.events[cal.entity] = events;
            this._renderSoon();
          }
        } catch (e) {
          // Keep what we already had for this calendar; the next tick asks again.
        } finally {
          load.busy.delete(cal.entity);
          if (loaded && loaded(ok) && current()) this._maybeFetch('tick');
        }
      })
    );
    // "No events" is only shown once every calendar has answered.
    if (current() && !load.busy.size && this._loadedEvents !== load.events) {
      this._loadedEvents = load.events;
      this._renderSoon();
    }
  }
  // Calendars that answer close together share one redraw.
  _renderSoon() {
    if (this._renderTimer) return;
    this._renderTimer = setTimeout(() => {
      this._renderTimer = null;
      this._render();
    }, 50);
  }
  _shiftMonth(delta) {
    const d = new Date(this._selectedMonthStart);
    d.setMonth(d.getMonth() + delta);
    this._selectedMonthStart = this._startOfMonth(d);
    this._selectedDay = null;
    this._userScrolledMonth = false;
    this._pinnedThisMonth =
      this._dateKey(this._selectedMonthStart) === this._dateKey(this._startOfMonth(new Date()));
    this._events = null;
    this._render();
    this._maybeFetch();
  }
  _goThisMonth() {
    this._selectedMonthStart = this._startOfMonth(new Date());
    this._pinnedThisMonth = true;
    this._userScrolledMonth = false;
    this._selectedDay = null;
    this._events = null;
    this._render();
    this._maybeFetch();
  }
  _iconFor(entityId) {
    const c = this._getCalendars().find((x) => x.entity === entityId);
    return c && c.icon;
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
  _formatTime(min) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    const period = h < 12 ? 'AM' : 'PM';
    let h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return h12 + (m ? ':' + String(m).padStart(2, '0') : '') + ' ' + period;
  }
  // Every event (all-day or timed) touching a given day, tagged with its
  // calendar color - reused directly to drive the simple per-day event list
  // this card renders (no cross-cell spanning; a multi-day all-day event just
  // shows up in every day cell it covers, same as the Monthly tab always did).
  _rawEventsForDay(dayDate) {
    const out = [];
    const ymd = this._localYMD(dayDate);
    for (const cal of this._shownCalendars()) {
      const events = (this._events && this._events[cal.entity]) || [];
      for (const e of events) {
        const isAllDay = !!(e.start && e.start.date && !e.start.dateTime);
        if (isAllDay) {
          const startYMD = e.start.date;
          const endYMD = e.end.date;
          if (!(startYMD <= ymd && ymd < endYMD)) continue;
          out.push({
            title: e.summary || '(untitled)',
            isAllDay: true,
            color: cal.color,
            entityId: cal.entity,
            description: e.description || '',
            location: e.location || '',
            startRaw: startYMD,
            endRaw: endYMD,
            uid: e.uid || null,
            recurrenceId: e.recurrence_id || null,
            rrule: e.rrule || null,
          });
        } else {
          const s = new Date(e.start.dateTime);
          const en = new Date(e.end.dateTime);
          const dayBase = this._startOfDay(dayDate);
          const startMin = Math.round((s - dayBase) / 60000);
          const endMin = Math.round((en - dayBase) / 60000);
          // Only include this timed event on this day if its time window
          // actually overlaps the day (0-1440 minutes) - without this check
          // every timed event fetched for the whole month would show up on
          // every single day cell instead of just its real date(s).
          if (endMin <= 0 || startMin >= 1440) continue;
          out.push({
            title: e.summary || '(untitled)',
            isAllDay: false,
            startRaw: e.start.dateTime,
            endRaw: e.end.dateTime,
            startMin,
            endMin,
            color: cal.color,
            entityId: cal.entity,
            description: e.description || '',
            location: e.location || '',
            uid: e.uid || null,
            recurrenceId: e.recurrence_id || null,
            rrule: e.rrule || null,
          });
        }
      }
    }
    // All-day events first, then timed events sorted by start time.
    out.sort((a, b) => {
      if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
      if (!a.isAllDay && !b.isAllDay) return a.startMin - b.startMin;
      return 0;
    });
    return out;
  }
  _calendarName(entityId) {
    const st = this._hass && this._hass.states && this._hass.states[entityId];
    return (st && st.attributes && st.attributes.friendly_name) || entityId;
  }
  // Mirrors the exact string Day/Week's event-detail popups produce (e.g.
  // "Monday 20 July 2026" for an all-day event, "Thursday 23 July 2026 8:00
  // AM - 8:30 AM" for a timed one) - built from fixed weekday/month names
  // rather than toLocaleDateString so it can't drift if the browser's locale
  // ever changes.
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
      if (this._dateKey(s) === this._dateKey(lastDay)) {
        return this._formatLongDate(s);
      }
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
  // Bit flags from HA's CalendarEntityFeature enum. A calendar entity only
  // supports edit/delete if it advertises the matching bit in its own
  // `supported_features` attribute.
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
  // Builds a "YYYY-MM-DDTHH:mm:ss±HH:MM" string in the browser's local
  // timezone - the same shape HA's REST calendar API returns for timed
  // events, which is what the `calendar/event/update` websocket command's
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
      // Same persistent-marker signal the FAB uses after creating an event -
      // makes every hearthlike-day-card/hearthlike-week-card/hearthlike-month-card
      // instance (including ones on a currently-inactive tab) drop its cache
      // and refetch.
      window.__hearthlikeCalendarUpdatedAt = Date.now();
      window.dispatchEvent(new CustomEvent('hearthlike-calendar-updated'));
      this._forceRefresh();
    } catch (e) {
      if (errorEl) errorEl.textContent = 'Failed to delete: ' + (e && e.message ? e.message : 'unknown error');
    }
  }
  _renderEventEditView(dlg, record) {
    const s = record.isAllDay ? new Date(record.startRaw + 'T00:00:00') : new Date(record.startRaw);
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
  // ---- dots layout: month grid with one dot per calendar, plus the selected day's events ----

  _renderDots() {
    const monthStart = this._selectedMonthStart;
    const days = this._buildMonthDays(monthStart);
    const todayYMD = this._localYMD(new Date());
    // Today unless a day was tapped; another month starts with nothing selected until one is.
    const wanted = this._selectedDay || todayYMD;
    const selected = days.some((d) => this._localYMD(d) === wanted) ? wanted : null;
    this._dialogRecords = [];
    let listHtml = '';
    const cellsHtml = days
      .map((d) => {
        const ymd = this._localYMD(d);
        const events = this._rawEventsForDay(d);
        const colors = [...new Set(events.map((e) => e.color))];
        if (ymd === selected) listHtml = this._dayListHtml(events);
        const classes = ['day-cell'];
        if (ymd === todayYMD) classes.push('today');
        if (ymd === selected) classes.push('selected');
        if (d.getMonth() !== monthStart.getMonth()) classes.push('other-month');
        if (d.getDay() === 0) classes.push('sunday');
        if (d.getDay() === 6) classes.push('saturday');
        const dots = colors.map((c) => `<span class="dot" style="background:${this._esc(c)}"></span>`).join('');
        return `<div class="${classes.join(' ')}" part="day" data-ymd="${ymd}"><div class="day-num"><span>${d.getDate()}</span></div><div class="dots">${dots}</div></div>`;
      })
      .join('');
    const first = this._config.week_start;
    const head = [...this._WEEKDAY_NAMES.slice(first), ...this._WEEKDAY_NAMES.slice(0, first)].map((n) => `<div class="dow">${n.slice(0, 2)}</div>`).join('');
    this.shadowRoot.innerHTML = `
      <style>
        :host { display:block; height:100%; }
        ha-card { height:100%; min-height:var(--hearthlike-view-min-height, 400px); box-sizing:border-box; padding:4px 16px 0; overflow:hidden; display:flex; flex-direction:column; background:transparent; box-shadow:none; border:none; }
        .topbar { flex:none; display:flex; align-items:stretch; justify-content:center; margin-bottom:4px; }
        .nav { width:50px; flex:none; background:none; border:1px solid var(--divider-color, rgba(127,127,127,0.3)); border-radius:20px; color:var(--primary-text-color); font-size:clamp(20px, 3.2vmin, 28px); line-height:1; cursor:pointer; }
        .date-block { flex:0 1 656px; min-width:0; display:flex; align-items:center; justify-content:center; gap:10px; }
        .date-label { font-size:var(--hearthlike-month-title-size, clamp(22px, 4.8vmin, 42px)); font-weight:600; line-height:1.35; white-space:nowrap; }
        .today-btn { font-size:13px; padding:2px 10px; border-radius:12px; border:1px solid var(--divider-color); background:none; color:var(--primary-color, #378ADD); cursor:pointer; }
        .dow-row, .grid { display:grid; grid-template-columns:repeat(7, minmax(0, 1fr)); }
        .dow-row { flex:none; overflow:hidden; scrollbar-gutter:stable; scrollbar-width:thin; }
        .dow { text-align:center; font-size:var(--hearthlike-month-day-name-size, clamp(13px, 3.2vmin, 28px)); font-weight:600; line-height:1.6; padding:2px 0; border:1px solid var(--divider-color, rgba(127,127,127,0.3)); border-width:1px 1px 0 0; }
        .dow:first-child { border-left-width:1px; }
        .grid-scroll { flex:1 1 0; min-height:96px; overflow-y:auto; scrollbar-gutter:stable; scrollbar-width:thin; }
        .grid { grid-template-rows:repeat(${days.length / 7}, minmax(var(--hearthlike-month-row-height, clamp(64px, 11vmin, 197px)), 1fr)); min-height:100%; }
        .day-cell { min-width:0; overflow:hidden; cursor:pointer; border-top:1px solid var(--divider-color, rgba(127,127,127,0.3)); border-bottom:1px solid transparent; }
        .day-cell.sunday { background:color-mix(in srgb, var(--primary-text-color) 13%, transparent); }
        .day-cell.saturday { background:color-mix(in srgb, var(--primary-text-color) 6%, transparent); }
        .day-cell.selected { box-shadow:inset 0 0 0 2px var(--primary-color, #378ADD); }
        .day-num { display:flex; justify-content:flex-end; padding:2px 6px 0; font-size:var(--hearthlike-month-number-size, clamp(18px, 4.4vmin, 38px)); font-weight:600; line-height:1.35; }
        .day-num span { display:inline-flex; align-items:center; justify-content:center; min-width:1.35em; height:1.35em; border-radius:50%; }
        .today .day-num span { background:var(--primary-color, #378ADD); color:var(--text-primary-color, #fff); }
        .dots { --dot:var(--hearthlike-month-dot-size, clamp(8px, 2.8vmin, 24px)); display:flex; justify-content:center; margin-top:-0.2em; padding:0 2px; }
        .dot { flex:0 1 var(--dot); width:var(--dot); height:var(--dot); border-radius:50%; }
        .dot + .dot { margin-left:calc(var(--dot) * -0.28); }
        .other-month .day-num, .other-month .dots { opacity:0.35; }
        .day-list { flex:0 1 auto; max-height:34%; overflow-y:auto; scrollbar-width:thin; padding:6px var(--hearthlike-month-list-inset, 24px) 6px 24px; border-top:1px solid var(--divider-color, rgba(127,127,127,0.3)); }
        .item { display:flex; flex-wrap:wrap; align-items:center; column-gap:clamp(10px, 3vmin, 42px); min-height:clamp(40px, 7vmin, 62px); padding-left:clamp(16px, 5vmin, 56px); position:relative; cursor:pointer; font-size:var(--hearthlike-month-list-size, clamp(15px, 3.4vmin, 30px)); border-bottom:1px solid var(--divider-color, rgba(127,127,127,0.3)); }
        .bar { position:absolute; left:0; top:5px; bottom:5px; width:clamp(6px, 1.5vmin, 14px); border-radius:7px; }
        .item-title { flex:1 1 55%; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .item-title ha-icon.pin { color:var(--primary-color, #378ADD); --mdc-icon-size:1em; width:1em; height:1em; display:inline-flex; align-items:center; justify-content:center; line-height:0; vertical-align:-0.15em; margin-left:0.3em; }
        .item-time { flex:0 1 38%; white-space:nowrap; }
        .empty { padding:10px 0; color:var(--secondary-text-color); font-size:var(--hearthlike-month-list-size, clamp(15px, 3.4vmin, 30px)); }
        /* Measures the minimum row height, however it was set, for _fitMonthRows. */
        .row-probe { position:absolute; visibility:hidden; pointer-events:none; width:0; height:var(--hearthlike-month-row-height, clamp(64px, 11vmin, 197px)); }
        ${HEARTHLIKE_MONTH_SHARED_CSS}
      </style>
      <ha-card>
        <div class="row-probe"></div>
        <div class="topbar">
          <button class="nav" id="prev">&#8249;</button>
          <div class="date-block">
            <div class="date-label">${this._MONTH_NAMES[monthStart.getMonth()]} ${monthStart.getFullYear()}</div>
            ${this._pinnedThisMonth ? '' : '<button class="today-btn" id="thismonth">This Month</button>'}
          </div>
          <button class="nav" id="next">&#8250;</button>
        </div>
        <div class="dow-row">${head}</div>
        <div class="grid-scroll"><div class="grid">${cellsHtml}</div></div>
        ${selected ? `<div class="day-list" part="day-list">${listHtml}</div>` : ''}
      </ha-card>
    `;
    this.shadowRoot.getElementById('prev').addEventListener('click', () => this._shiftMonth(-1));
    this.shadowRoot.getElementById('next').addEventListener('click', () => this._shiftMonth(1));
    const thisMonthBtn = this.shadowRoot.getElementById('thismonth');
    if (thisMonthBtn) thisMonthBtn.addEventListener('click', () => this._goThisMonth());
    this.shadowRoot.querySelectorAll('.day-cell[data-ymd]').forEach((el) => {
      el.addEventListener('click', () => {
        this._selectedDay = el.dataset.ymd;
        this._render();
      });
    });
    this.shadowRoot.querySelectorAll('.item[data-idx]').forEach((el) => {
      el.addEventListener('click', () => this._openEventDialog(this._dialogRecords[Number(el.dataset.idx)]));
    });
    this._autoScrollMonth();
  }

  _dayListHtml(events) {
    if (!events.length) return this._events && this._loadedEvents === this._events ? '<div class="empty">No events</div>' : '';
    // Times are minutes from the day's midnight; an event running past it is clipped to this day.
    const clock = (min) => `${Math.floor(min / 60) % 12 || 12}:${String(min % 60).padStart(2, '0')} ${min % 1440 < 720 ? 'AM' : 'PM'}`;
    const whole = (e) => e.isAllDay || (e.startMin <= 0 && e.endMin >= 1440);
    return [...events]
      .sort((a, b) => (whole(a) ? -1 : a.startMin) - (whole(b) ? -1 : b.startMin))
      .map((e) => {
        const ridx = this._dialogRecords.push(e) - 1;
        const time = whole(e) ? 'all-day' : clock(Math.max(e.startMin, 0)) + '-' + clock(Math.min(e.endMin, 1440));
        return `<div class="item" part="event" data-idx="${ridx}"><span class="bar" style="background:${this._esc(e.color)}"></span>
          <span class="item-title">${this._iconHtml(this._iconFor(e.entityId))}${this._esc(e.title)}${e.location ? '<ha-icon class="pin" icon="mdi:map-marker"></ha-icon>' : ''}</span>
          <span class="item-time">${time}</span></div>`;
      })
      .join('');
  }

  // dots layout: size the rows so a whole number of weeks fills the grid, never showing a sliver of a row.
  _fitMonthRows(scrollEl) {
    const grid = scrollEl.querySelector('.grid');
    const probe = this.shadowRoot.querySelector('.row-probe');
    if (!grid || !probe || !probe.offsetHeight || scrollEl.clientHeight <= 0) return;
    const weeks = grid.children.length / 7;
    const visible = Math.min(weeks, Math.max(1, Math.floor(scrollEl.clientHeight / probe.offsetHeight)));
    grid.style.gridTemplateRows = `repeat(${weeks}, ${scrollEl.clientHeight / visible}px)`;
  }

  _autoScrollMonth() {
    // Scroll the grid so the row containing today sits at the top, instead
    // of opening on whatever week happens to start the month. Only applies
    // while viewing the actual current month (_pinnedThisMonth) - flipping
    // to a past/future month via the nav arrows leaves scroll position
    // alone. A plain requestAnimationFrame isn't reliable here: like the
    // day/week cards, this card's height is driven by CSS flex/grid from a
    // container that may still report 0 height on the very first frame (or
    // during a tab switch), which would silently scroll to 0 and never
    // retry. A ResizeObserver on .grid-scroll is the backup that fires once
    // the real size is available, and applyScroll re-runs on every render
    // (initial load, periodic tick, reconnect) until the viewer scrolls the
    // grid themselves - a single missed/premature attempt just gets
    // corrected on the next pass instead of getting stuck.
    const scrollEl = this.shadowRoot.querySelector('.grid-scroll');
    if (scrollEl) {
      // Once the viewer has scrolled, a re-render (tick, new data, tapped day) keeps their position. It is
      // recorded as it happens: a view that was just hidden can't be asked where it was.
      if (this._userScrolledMonth) scrollEl.scrollTop = this._gridScroll || 0;
      scrollEl.addEventListener('scroll', () => {
        if (scrollEl.clientHeight > 0) this._gridScroll = scrollEl.scrollTop;
      }, { passive: true });
      const applyMonthScroll = () => {
        this._fitMonthRows(scrollEl);
        if (this._userScrolledMonth && scrollEl.clientHeight > 0) scrollEl.scrollTop = this._gridScroll || 0;
        if (!this._pinnedThisMonth || this._userScrolledMonth) return;
        if (scrollEl.clientHeight <= 0) return;
        const todayEl = this.shadowRoot.querySelector('.day-cell.today');
        if (!todayEl) return;
        // offsetTop is measured against offsetTop's nearest *positioned*
        // ancestor, not necessarily .grid-scroll - none of .grid,
        // .grid-scroll, or ha-card set "position", so .day-cell's offsetTop
        // was actually landing relative to some ancestor way outside this
        // card (off by roughly a row's worth of pixels, which is why the
        // previous version scrolled about one week short). Measuring both
        // rects and diffing is independent of the positioned-ancestor chain
        // entirely, so it lands exactly on the row regardless of what (if
        // anything) up the tree happens to be positioned.
        const todayRect = todayEl.getBoundingClientRect();
        const scrollRect = scrollEl.getBoundingClientRect();
        scrollEl.scrollTop = scrollEl.scrollTop + (todayRect.top - scrollRect.top);
      };
      requestAnimationFrame(applyMonthScroll);
      if (this._monthResizeObserver) this._monthResizeObserver.disconnect();
      this._monthResizeObserver = new ResizeObserver(() => applyMonthScroll());
      this._monthResizeObserver.observe(scrollEl);
      // shadowRoot.innerHTML is rebuilt fresh on every render, so scrollEl is
      // a brand-new element each time - attach directly rather than
      // guarding with a "did I already attach" flag (that flag would never
      // let a listener reach the new element after the first render).
      ['wheel', 'touchstart', 'pointerdown'].forEach((evt) =>
        scrollEl.addEventListener(evt, () => { this._userScrolledMonth = true; }, { passive: true })
      );
    }
  }

  _render() {
    if (!this._config || !this.shadowRoot) return;
    this._stale = !!this._inactive;
    if (this._stale) return;
    // While an event-detail dialog is open, skip the periodic/data-driven
    // re-render entirely rather than let a background tick or fetch nuke the
    // dialog out from under the viewer mid-read.
    if (this._dialogOpen) return;
    if (this._config.layout === 'dots') {
      this._renderDots();
      return;
    }
    const monthStart = this._selectedMonthStart;
    const monthLabel = this._MONTH_NAMES[monthStart.getMonth()] + ' ' + monthStart.getFullYear();
    const days = this._buildMonthDays(monthStart);
    const numWeeks = days.length / 7;
    const today = this._startOfDay(new Date());
    const todayKey = this._dateKey(today);
    const dayNamesShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const first = this._config.week_start;
    dayNamesShort.push(...dayNamesShort.splice(0, first));
    const headerHtml = dayNamesShort.map((n) => `<div class="dow">${n}</div>`).join('');
    this._dialogRecords = [];
    const cellsHtml = days
      .map((d) => {
        const isToday = this._dateKey(d) === todayKey;
        const isPastDay = d.getTime() < today.getTime();
        const inMonth = d.getMonth() === monthStart.getMonth();
        const events = this._rawEventsForDay(d);
        const itemsHtml = events
          .map((e) => {
            const ridx = this._dialogRecords.length;
            this._dialogRecords.push({
              title: e.title,
              isAllDay: e.isAllDay,
              entityId: e.entityId,
              description: e.description,
              location: e.location,
              startRaw: e.startRaw,
              endRaw: e.endRaw,
              uid: e.uid,
              recurrenceId: e.recurrenceId,
              rrule: e.rrule,
            });
            const meta = e.isAllDay ? 'Entire day' : this._formatTime(e.startMin) + ' – ' + this._formatTime(e.endMin);
            const isPastEvent = !e.isAllDay && isToday && e.endMin <= today.getHours() * 60 + today.getMinutes();
            return `
          <div class="mevent${isPastEvent ? ' past' : ''}" data-idx="${ridx}" style="background:${e.color}">
            <div class="mevent-meta">${this._esc(meta)}</div>
            <div class="mevent-title">${this._iconHtml(this._iconFor(e.entityId))}${this._esc(e.title)}</div>
          </div>`;
          })
          .join('');
        return `
      <div class="day-cell${isToday ? ' today' : ''}${isPastDay ? ' past-day' : ''}${inMonth ? '' : ' other-month'}">
        <div class="day-num${isToday ? ' today-num' : ''}">${d.getDate()}${d.getDate() === 1 ? ' ' + this._MONTH_NAMES[d.getMonth()].slice(0, 3) : ''}</div>
        <div class="day-events">${itemsHtml}</div>
      </div>`;
      })
      .join('');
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
        .dow-row { flex:none; display:grid; grid-template-columns:repeat(7, 1fr); gap:4px; margin-bottom:4px; }
        .dow { text-align:center; font-size:clamp(11px, 1.4vmin, 16px); font-weight:600; letter-spacing:0.03em; text-transform:uppercase; color:var(--secondary-text-color); padding:2px 0; }
        .grid-scroll { flex:1 1 0; min-height:0; overflow-y:auto; scrollbar-width:thin; }
        .grid { display:grid; grid-template-columns:repeat(7, 1fr); grid-template-rows:repeat(${numWeeks}, minmax(52px, auto)); align-content:start; gap:4px; min-height:100%; }
        .day-cell { position:relative; min-width:0; min-height:0; border-radius:6px; padding:3px 4px; display:flex; flex-direction:column; gap:clamp(4px, 0.55vmin, 7px); overflow:hidden; }
        .day-cell.today { background:color-mix(in srgb, var(--primary-text-color) 5%, transparent); }
        .day-cell.other-month { opacity:0.35; }
        .day-cell.past-day:not(.other-month) { filter:brightness(0.6); }
        .day-num { flex:none; font-size:clamp(11px, 1.3vmin, 16px); font-weight:400; color:var(--primary-text-color); }
        .day-num.today-num { color:var(--primary-color, #378ADD); }
        .day-events { flex:1 1 auto; min-height:0; display:flex; flex-direction:column; gap:clamp(4px, 0.42vmin, 6px); scrollbar-width:thin; }
        .mevent { flex:none; border-radius:3px; padding:5px 8px 5px 10px; box-sizing:border-box; cursor:pointer; overflow:hidden; }
        .mevent-meta { font-size:var(--hearthlike-event-time-size, 11.9px); font-weight:500; color:rgba(255,255,255,0.85); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-bottom:2px; }
        .mevent-title { font-size:var(--hearthlike-event-title-size, 14px); font-weight:800; color:#fff; line-height:1.2; white-space:normal; overflow-wrap:break-word; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; text-overflow:ellipsis; }
        .mevent.past { filter:brightness(0.55); }
        :host([light]) .mevent.past { filter:saturate(0.45); opacity:0.7; }
        :host([light]) .day-cell.past-day:not(.other-month) { filter:saturate(0.45); opacity:0.7; }
        :host([light]) .day-cell.other-month { opacity:0.55; }
        ${HEARTHLIKE_MONTH_SHARED_CSS}
      </style>
      <ha-card>
        <div class="topbar">
          <button class="nav" id="prev">&#8249;</button>
          <div class="date-block">
            <div class="date-label">${monthLabel}</div>
            ${this._pinnedThisMonth ? '' : '<button class="today-btn" id="thismonth">This Month</button>'}
          </div>
          <button class="nav" id="next">&#8250;</button>
        </div>
        <div class="dow-row">${headerHtml}</div>
        <div class="grid-scroll"><div class="grid">${cellsHtml}</div></div>
      </ha-card>
    `;
    this.shadowRoot.getElementById('prev').addEventListener('click', () => this._shiftMonth(-1));
    this.shadowRoot.getElementById('next').addEventListener('click', () => this._shiftMonth(1));
    const thisMonthBtn = this.shadowRoot.getElementById('thismonth');
    if (thisMonthBtn) thisMonthBtn.addEventListener('click', () => this._goThisMonth());
    this.shadowRoot.querySelectorAll('.mevent[data-idx]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = parseInt(el.getAttribute('data-idx'), 10);
        this._openEventDialog(this._dialogRecords[idx]);
      });
    });
    this._autoScrollMonth();
  }
}
if (!customElements.get('hearthlike-month-card')) customElements.define('hearthlike-month-card', HearthlikeMonthCard);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'hearthlike-month-card'))
  window.customCards.push({
  type: 'hearthlike-month-card',
  name: 'HearthLike Month Card',
  description: 'Full month calendar grid view, inspired by Hearth Display',
});
// Visual GUI editor for hearthlike-month-card: its layout option and the shared calendars list.
class HearthlikeMonthCardEditor extends HTMLElement {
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
    this.shadowRoot.querySelectorAll('.hde-cals, .hde-weekstart').forEach((el) => {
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
    this.shadowRoot.getElementById('hde-layout').value = this._config.layout === 'dots' ? 'dots' : 'events';
    this.shadowRoot.getElementById('hde-weekstart').value = this._config.week_start || '';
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
        <label class="hde-field">Layout
          <select id="hde-layout">
            <option value="events">Event boxes in each day (default)</option>
            <option value="dots">Dots, with the selected day's events below</option>
          </select>
        </label>
        <label class="hde-field hde-weekstart">Week starts on
          <select id="hde-weekstart">
            <option value="">Sunday (default)</option>
            <option value="monday">Monday</option>
            <option value="saturday">Saturday</option>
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
    this.shadowRoot.getElementById('hde-layout').addEventListener('change', (ev) => this._setOption('layout', ev.target.value === 'dots' ? 'dots' : ''));
    this.shadowRoot.getElementById('hde-weekstart').addEventListener('change', (ev) => this._setOption('week_start', ev.target.value));
    this._applyEmbedded();
  }
}
if (!customElements.get('hearthlike-month-card-editor')) customElements.define('hearthlike-month-card-editor', HearthlikeMonthCardEditor);

// Version banner. dist/build.sh fills in the version from CHANGELOG.md; unbundled or unreleased shows "dev".
console.info(
  '%c HEARTHLIKE-MONTH-CARD %c ' + ('__HEARTHLIKE_VERSION__'.startsWith('__') ? 'dev' : 'v__HEARTHLIKE_VERSION__') + ' ',
  'color:#fff;background:#03a9f4;font-weight:700;',
  'color:#03a9f4;background:#fff;font-weight:700;'
);

}

// ---- www/hearthlike-cards/hearthlike-week-card.js ----
{
// Styles both layouts share: event icons and the event dialogs.
const HEARTHLIKE_WEEK_SHARED_CSS = `
  .evicon { display:inline-block; width:1.15em; height:1.15em; margin-right:0.35em; vertical-align:-0.2em; --mdc-icon-size:1.15em; object-fit:contain; } span.evicon { width:auto; height:auto; line-height:1; vertical-align:baseline; } ha-icon.evicon { display:inline-flex; align-items:center; justify-content:center; line-height:0; } .evpic { border-radius:50%; object-fit:cover; }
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
`;

class HearthlikeWeekCard extends HTMLElement {
  // Used when auto-discovering calendars (no "calendars" configured at all)
  // so every calendar gets a distinct, stable color without the user having
  // to pick one.
  _DEFAULT_PALETTE = ['#378ADD', '#E67E22', '#8E44AD', '#27AE60', '#E74C3C', '#16A085', '#F39C12', '#2980B9'];

  static getStubConfig() {
    // Empty config: with no "calendars" set at all, the card auto-discovers
    // every calendar.* entity on the system, so it renders something useful
    // immediately. Add a "calendars" array to pick specific calendars and
    // assign your own colors.
    return {};
  }

  static getConfigElement() {
    return document.createElement('hearthlike-week-card-editor');
  }

  setConfig(config) {
    config = config || {};
    this._config = {
      // "grid" (default): one week as an hourly grid. "list": scrolling day columns, one box per event.
      layout: config.layout === 'list' ? 'list' : 'grid',
      // list layout: how many weeks, starting with the current one, can be scrolled through.
      weeks: Math.min(26, Math.max(1, Math.round(Number(config.weeks)) || 13)),
      hour_start: config.hour_start ?? 0,
      hour_end: config.hour_end ?? 24,
      px_per_hour: config.px_per_hour ?? 80,
      // An empty/omitted "calendars" is the auto-discovery signal (see
      // _getCalendars) rather than an error - lets the card work with zero
      // configuration and still let power users lock in an explicit list.
      calendars: this._withColors(Array.isArray(config.calendars) ? config.calendars.filter((c) => c && c.entity) : []),
      // The first day of the week: 0 Sunday (default), 1 Monday or 6 Saturday.
      week_start: { monday: 1, saturday: 6 }[config.week_start] || 0,
      // Keep a copy of the last loaded events in this browser, to show right after a reload.
      cache_events: config.cache_events === true,
    };
    this._pinnedThisWeek = true;
    this._selectedWeekStart = this._startOfWeek(new Date());
    this._events = null;
    this._fetchedKey = null;
    // Tracks the last "hearthlike-calendar-updated" signal this card has acted
    // on (see _maybeFetch). window.__hearthlikeCalendarUpdatedAt is a persistent
    // marker rather than a one-shot event, so it still works even if this
    // card wasn't mounted (e.g. a different tab was active) at the moment
    // the FAB created a new event.
    this._lastCalendarUpdateSeen = window.__hearthlikeCalendarUpdatedAt || 0;
    // Same persistent-centering approach as hearthlike-day-card: keep re-centering
    // on current time on every render/resize until the viewer manually
    // scrolls, rather than a one-shot flag that can get stuck on a timing race.
    this._userScrolled = false;
    this._lastScrollTop = null;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this._watchIconErrors();
    }
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    // Lets the stylesheet soften the past-event dimming on light themes.
    this.toggleAttribute('light', !!(hass && hass.themes && hass.themes.darkMode === false));
    this._startTicking();
    this._maybeFetch();
  }

  connectedCallback() {
    this._startTicking();
    // The tabbed-card this lives in actually disconnects/reconnects the same
    // element on every tab switch (rather than just hiding it with CSS), and
    // reattaching a scrollable element resets its native scrollTop to 0
    // regardless of what we'd remembered. So "reconnected" is treated as
    // "the viewer just switched into this view" and always re-centers on the
    // current time, rather than trying to preserve a scroll position that's
    // already been silently reset out from under us.
    this._userScrolled = false;
    this._lastScrollTop = null;
    this._listScroll = 0;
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

  // Called when the "+" FAB successfully creates a new event, so the newly
  // added event shows up immediately instead of waiting for the next 30s
  // poll or a manual reload.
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
    if (this._dateKey(this._selectedWeekStart) !== this._dateKey(this._startOfWeek(new Date()))) this._goThisWeek();
    else this._maybeFetch(true);
  }

  getCardSize() {
    return 10;
  }

  // Returns the configured calendars, or - if "calendars" was left empty in
  // the config - auto-discovers one entry per calendar.* entity currently
  // known to hass, sorted for a stable order, colored from the default
  // palette. This is what lets the card render usefully with zero config.
  _getCalendars() {
    if (this._config.calendars && this._config.calendars.length) return this._config.calendars;
    if (!this._hass || !this._hass.states) return [];
    const calIds = Object.keys(this._hass.states)
      .filter((id) => id.startsWith('calendar.'))
      .sort();
    return calIds.map((id, i) => ({
      entity: id,
      color: this._DEFAULT_PALETTE[i % this._DEFAULT_PALETTE.length],
    }));
  }

  // A calendar listed without a color gets one from the palette, by its place in the list.
  _withColors(calendars) {
    return calendars.map((c, i) => (c.color ? c : { ...c, color: this._DEFAULT_PALETTE[i % this._DEFAULT_PALETTE.length] }));
  }
  _startOfDay(d) {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  }

  _startOfWeek(d) {
    const x = this._startOfDay(d);
    x.setDate(x.getDate() - ((x.getDay() - this._config.week_start + 7) % 7)); // back up to the first day of the week
    return x;
  }

  // Hidden by the calendar card's filter. They stay loaded, so showing them again needs no request.
  set hiddenCalendars(list) {
    this._hidden = new Set(list || []);
    this._render();
  }
  _shownCalendars() {
    return this._getCalendars().filter((c) => !this._hidden || !this._hidden.has(c.entity));
  }

  _dateKey(d) {
    return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate();
  }

  _localYMD(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  _startTicking() {
    if (this._tickStarted) return;
    this._tickStarted = true;
    this._interval = setInterval(() => {
      if (this._pinnedThisWeek) {
        const thisWeek = this._startOfWeek(new Date());
        if (thisWeek.getTime() !== this._selectedWeekStart.getTime()) {
          this._selectedWeekStart = thisWeek;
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
      if (!this._config.cache_events) Live.forget(this._hass, entity, start, end);
      else {
        const saved = Live.saved(this._hass, entity, start, end);
        if (saved) events[entity] = saved;
      }
    }
    if (Object.keys(events).length) this._renderSoon();
    return events;
  }

  // force: re-query even when this range is already loaded. 'tick' (the 30s timer and change notices) only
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
    const key = this._dateKey(this._selectedWeekStart);
    const start = new Date(this._selectedWeekStart);
    const end = new Date(this._selectedWeekStart);
    end.setDate(end.getDate() + 7 * (this._config.layout === 'list' ? this._config.weeks : 1));
    const live = this._watch(start, end);
    if (!force && this._fetchedKey === key && this._events) return;
    this._fetchedKey = key;
    // One request per calendar at a time. A new range (_events cleared) or a forced refresh (_load cleared)
    // starts over, and answers to older requests are ignored.
    if (!this._load || this._load.events !== this._events) {
      if (!this._events) this._events = this._savedEvents(this._getCalendars().map((c) => c.entity), start, end);
      this._load = { events: this._events, busy: new Set() };
    }
    const load = this._load;
    const current = () => this._load === load && this._events === load.events;
    await Promise.all(
      this._getCalendars().map(async (cal) => {
        if (load.busy.has(cal.entity)) return;
        if (force === 'tick' && live && load.events[cal.entity] && !live.due(this._hass, cal.entity)) return;
        load.busy.add(cal.entity);
        const loaded = live && live.loading(cal.entity);
        let ok = false;
        try {
          const path =
            'calendars/' +
            cal.entity +
            '?start=' +
            encodeURIComponent(start.toISOString()) +
            '&end=' +
            encodeURIComponent(end.toISOString());
          const events = (await this._hass.callApi('GET', path)) || [];
          ok = true;
          if (this._config.cache_events && live) window.HearthlikeLiveEvents.save(this._hass, cal.entity, start, end, events);
          // Draw each calendar as soon as it arrives.
          if (current() && JSON.stringify(load.events[cal.entity]) !== JSON.stringify(events)) {
            load.events[cal.entity] = events;
            this._renderSoon();
          }
        } catch (e) {
          // Keep what we already had for this calendar; the next tick asks again.
        } finally {
          load.busy.delete(cal.entity);
          if (loaded && loaded(ok) && current()) this._maybeFetch('tick');
        }
      })
    );
    // "No events" is only shown once every calendar has answered.
    if (current() && !load.busy.size && this._loadedEvents !== load.events) {
      this._loadedEvents = load.events;
      this._renderSoon();
    }
  }

  // Calendars that answer close together share one redraw.
  _renderSoon() {
    if (this._renderTimer) return;
    this._renderTimer = setTimeout(() => {
      this._renderTimer = null;
      this._render();
    }, 50);
  }

  _shiftWeek(delta) {
    const d = new Date(this._selectedWeekStart);
    d.setDate(d.getDate() + delta * 7);
    this._selectedWeekStart = this._startOfWeek(d);
    this._pinnedThisWeek =
      this._dateKey(this._selectedWeekStart) === this._dateKey(this._startOfWeek(new Date()));
    this._events = null;
    this._render();
    this._maybeFetch();
  }

  _goThisWeek() {
    this._selectedWeekStart = this._startOfWeek(new Date());
    this._pinnedThisWeek = true;
    this._events = null;
    this._userScrolled = false;
    this._listScroll = 0;
    this._render();
    this._maybeFetch();
  }

  _iconFor(entityId) {
    const c = this._getCalendars().find((x) => x.entity === entityId);
    return c && c.icon;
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

  _rawEventsForDay(dayDate) {
    // Combine every configured calendar's events, tag each with its color.
    const out = [];
    const ymd = this._localYMD(dayDate);
    for (const cal of this._shownCalendars()) {
      const events = (this._events && this._events[cal.entity]) || [];
      for (const e of events) {
        const isAllDay = !!(e.start && e.start.date && !e.start.dateTime);
        if (isAllDay) {
          const startYMD = e.start.date;
          const endYMD = e.end.date;
          if (!(startYMD <= ymd && ymd < endYMD)) continue;
          out.push({
            title: e.summary || '(untitled)',
            isAllDay: true,
            color: cal.color,
            entityId: cal.entity,
            description: e.description || '',
            location: e.location || '',
            startRaw: startYMD,
            endRaw: endYMD,
            uid: e.uid || null,
            recurrenceId: e.recurrence_id || null,
            rrule: e.rrule || null,
          });
        } else {
          out.push({
            title: e.summary || '(untitled)',
            isAllDay: false,
            startRaw: e.start.dateTime,
            endRaw: e.end.dateTime,
            color: cal.color,
            entityId: cal.entity,
            description: e.description || '',
            location: e.location || '',
            uid: e.uid || null,
            recurrenceId: e.recurrence_id || null,
            rrule: e.rrule || null,
          });
        }
      }
    }
    return out;
  }

  _calendarName(entityId) {
    const st = this._hass && this._hass.states && this._hass.states[entityId];
    return (st && st.attributes && st.attributes.friendly_name) || entityId;
  }

  // Mirrors the exact string Monthly's underlying week-planner-card produces
  // in its own event-detail popup (e.g. "Monday 20 July 2026" for an all-day
  // event, "Thursday 23 July 2026 8:00 AM - 8:30 AM" for a timed one) — built
  // from fixed weekday/month names rather than toLocaleDateString so it can't
  // drift from Monthly's format if the browser's locale ever changes.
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
      if (this._dateKey(s) === this._dateKey(lastDay)) {
        return this._formatLongDate(s);
      }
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

  // Bit flags from HA's CalendarEntityFeature enum. A calendar entity only
  // supports edit/delete if it advertises the matching bit in its own
  // `supported_features` attribute - e.g. the built-in Google Calendar
  // integration sets CREATE_EVENT|DELETE_EVENT (3) but never UPDATE_EVENT,
  // so "Edit" simply never appears for those calendars, while "Delete" does.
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

  // Builds a "YYYY-MM-DDTHH:mm:ss±HH:MM" string in the browser's local
  // timezone - the same shape HA's REST calendar API returns for timed
  // events (e.g. the "dateTime" field), which is what the
  // `calendar/event/update` websocket command's dtstart/dtend fields expect.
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
      // Same persistent-marker signal the FAB uses after creating an event -
      // makes every hearthlike-day-card/hearthlike-week-card instance (including
      // ones on a currently-inactive tab) drop its cache and refetch.
      window.__hearthlikeCalendarUpdatedAt = Date.now();
      window.dispatchEvent(new CustomEvent('hearthlike-calendar-updated'));
      this._forceRefresh();
    } catch (e) {
      if (errorEl) errorEl.textContent = 'Failed to delete: ' + (e && e.message ? e.message : 'unknown error');
    }
  }

  _renderEventEditView(dlg, record) {
    const s = record.isAllDay ? new Date(record.startRaw + 'T00:00:00') : new Date(record.startRaw);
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

  _layoutTimedEvents(dayDate, hourStart, hourEnd, pxPerHour) {
    const dayStartMin = hourStart * 60;
    const dayEndMin = hourEnd * 60;
    const dayBase = this._startOfDay(dayDate);
    const raw = this._rawEventsForDay(dayDate).filter((e) => !e.isAllDay);
    let items = [];
    for (const e of raw) {
      const s = new Date(e.startRaw);
      const en = new Date(e.endRaw);
      let startMin = Math.round((s - dayBase) / 60000);
      let endMin = Math.round((en - dayBase) / 60000);
      if (endMin <= dayStartMin || startMin >= dayEndMin) continue;
      const trueStartMin = startMin;
      const trueEndMin = endMin;
      startMin = Math.max(startMin, dayStartMin);
      endMin = Math.min(endMin, dayEndMin);
      if (endMin <= startMin) endMin = startMin + 15;
      items.push({
        title: e.title,
        startMin,
        endMin,
        trueStartMin,
        trueEndMin,
        color: e.color,
        entityId: e.entityId,
        description: e.description,
        location: e.location,
        startRaw: e.startRaw,
        endRaw: e.endRaw,
        uid: e.uid,
        recurrenceId: e.recurrenceId,
        rrule: e.rrule,
      });
    }
    items.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    const clusters = [];
    let cur = [];
    let curEnd = -Infinity;
    for (const it of items) {
      if (cur.length && it.startMin >= curEnd) {
        clusters.push(cur);
        cur = [];
        curEnd = -Infinity;
      }
      cur.push(it);
      curEnd = Math.max(curEnd, it.endMin);
    }
    if (cur.length) clusters.push(cur);
    const laidOut = [];
    for (const cluster of clusters) {
      const colsEnd = [];
      for (const it of cluster) {
        let placed = false;
        for (let i = 0; i < colsEnd.length; i++) {
          if (colsEnd[i] <= it.startMin) {
            it._col = i;
            colsEnd[i] = it.endMin;
            placed = true;
            break;
          }
        }
        if (!placed) {
          it._col = colsEnd.length;
          colsEnd.push(it.endMin);
        }
      }
      const numCols = colsEnd.length;
      for (const it of cluster) {
        laidOut.push({
          title: it.title,
          startMin: it.trueStartMin,
          endMin: it.trueEndMin,
          top: ((it.startMin - dayStartMin) / 60) * pxPerHour,
          height: Math.max(((it.endMin - it.startMin) / 60) * pxPerHour, 68),
          leftPct: (it._col / numCols) * 100,
          widthPct: (1 / numCols) * 100,
          color: it.color,
          entityId: it.entityId,
          description: it.description,
          location: it.location,
          startRaw: it.startRaw,
          endRaw: it.endRaw,
          uid: it.uid,
          recurrenceId: it.recurrenceId,
          rrule: it.rrule,
        });
      }
    }
    return laidOut;
  }

  // Positions a box that spans one or more of the 7 day columns, accounting
  // for the real 15px flex `gap` between columns - a plain
  // fraction-of-numCols percentage would misalign a box under the wrong
  // columns once a real gap exists between them. Same technique already
  // used by hearthlike-day-card for its merged multi-person all-day boxes.
  _colSpanBox(numCols, gapPx, startIdx, spanCount) {
    const availPx = `(100% - ${(numCols - 1) * gapPx}px)`;
    const colWidthExpr = `${availPx} / ${numCols}`;
    const left = `calc(${startIdx} * (${colWidthExpr}) + ${startIdx * gapPx}px)`;
    const width = `calc((${colWidthExpr}) * ${spanCount} + ${(spanCount - 1) * gapPx}px)`;
    return { left, width };
  }

  _dayIndexInWeek(weekStart, ymd) {
    const d = new Date(ymd + 'T00:00:00');
    return Math.round((d - weekStart) / 86400000);
  }

  // Merges a multi-day all-day event (e.g. a week-long vacation) into a
  // single box spanning every day column it covers, instead of rendering one
  // separate badge per day it happens to be active on. Mirrors
  // hearthlike-day-card's _mergedAllDayEvents, but here the "columns" being
  // spanned are the 7 day columns of the visible week rather than person
  // columns within a single day.
  _mergedWeekAllDayEvents(days) {
    const weekStart = days[0];
    const weekStartYMD = this._localYMD(days[0]);
    const weekEndYMD = this._localYMD(days[6]);
    const today = this._startOfDay(new Date());
    const map = new Map();
    for (const cal of this._shownCalendars()) {
      const events = (this._events && this._events[cal.entity]) || [];
      for (const e of events) {
        const isAllDay = !!(e.start && e.start.date && !e.start.dateTime);
        if (!isAllDay) continue;
        const startYMD = e.start.date;
        const endYMD = e.end.date; // exclusive
        // Skip events that don't overlap the visible week at all.
        if (endYMD <= weekStartYMD || startYMD > weekEndYMD) continue;
        const title = e.summary || '(untitled)';
        const uid = e.uid || null;
        // Prefer the event's own uid as the identity key (robust against
        // multi-day spans); fall back to the same title+color dedup the
        // old per-day code used, for the rare event with no uid.
        const key = uid ? 'u:' + uid : cal.color + '|' + title + '|' + startYMD + '|' + endYMD;
        if (map.has(key)) continue;
        const lastInclDate = new Date(endYMD + 'T00:00:00');
        lastInclDate.setDate(lastInclDate.getDate() - 1);
        const minIdx = Math.max(0, this._dayIndexInWeek(weekStart, startYMD));
        const maxIdx = Math.min(6, this._dayIndexInWeek(weekStart, this._localYMD(lastInclDate)));
        map.set(key, {
          title,
          color: cal.color,
          entityId: cal.entity,
          description: e.description || '',
          location: e.location || '',
          startRaw: startYMD,
          endRaw: endYMD,
          uid,
          recurrenceId: e.recurrence_id || null,
          rrule: e.rrule || null,
          minIdx,
          maxIdx,
          // The whole span is faded together only once every day it covers
          // has fully elapsed - a box that's still running today or into
          // the future stays bright, matching how a whole past day (rather
          // than an individual past event) gets dimmed elsewhere.
          isPast: lastInclDate.getTime() < today.getTime(),
        });
      }
    }
    const items = Array.from(map.values());
    items.sort((a, b) => a.minIdx - b.minIdx || (b.maxIdx - b.minIdx) - (a.maxIdx - a.minIdx));
    const lanes = [];
    for (const it of items) {
      let placed = false;
      for (let i = 0; i < lanes.length; i++) {
        if (lanes[i] < it.minIdx) {
          it._lane = i;
          lanes[i] = it.maxIdx;
          placed = true;
          break;
        }
      }
      if (!placed) {
        it._lane = lanes.length;
        lanes.push(it.maxIdx);
      }
    }
    return {
      items: items.map((it) => ({
        title: it.title,
        color: it.color,
        lane: it._lane,
        minIdx: it.minIdx,
        maxIdx: it.maxIdx,
        entityId: it.entityId,
        description: it.description,
        location: it.location,
        startRaw: it.startRaw,
        endRaw: it.endRaw,
        uid: it.uid,
        recurrenceId: it.recurrenceId,
        rrule: it.rrule,
        isPast: it.isPast,
      })),
      laneCount: lanes.length,
    };
  }

  // ---- list layout: seven day columns per row, scrolling through the coming weeks ----

  // Events touching one day, all-day first then by start time. Timed events that run past midnight are
  // clipped to the day, and a day they cover completely shows as "Entire day".
  _listEventsForDay(day) {
    const start = this._startOfDay(day);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const out = [];
    for (const e of this._rawEventsForDay(day)) {
      if (e.isAllDay) {
        out.push({ ...e, label: 'Entire day', order: 0, ended: false });
        continue;
      }
      const s = new Date(e.startRaw);
      const en = new Date(e.endRaw);
      if (!(s < end && (en > start || s >= start))) continue;
      const whole = s <= start && en >= end;
      const from = s > start ? s : start;
      const to = en < end ? en : end;
      out.push({
        ...e,
        label: whole ? 'Entire day' : this._formatClockTime(from) + ' - ' + this._formatClockTime(to),
        order: whole ? 0 : from.getTime(),
        ended: en <= new Date(),
      });
    }
    return out.sort((a, b) => a.order - b.order);
  }

  _renderList() {
    const today = this._startOfDay(new Date());
    this._dialogRecords = [];
    const daysHtml = [];
    for (let i = 0; i < 7 * this._config.weeks; i++) {
      const d = new Date(this._selectedWeekStart);
      d.setDate(d.getDate() + i);
      const isToday = d.getTime() === today.getTime();
      const isPastDay = d < today;
      const events = this._listEventsForDay(d);
      const eventsHtml = events
        .map((e) => {
          const ridx = this._dialogRecords.push(e) - 1;
          return `<div class="ev${isToday && e.ended ? ' past' : ''}" part="event" data-idx="${ridx}" style="background:${this._esc(e.color)};border-color:${this._esc(e.color)}">
            <div class="ev-time">${e.label}</div>
            <div class="ev-title">${this._iconHtml(this._iconFor(e.entityId))}${this._esc(e.title)}</div>
          </div>`;
        })
        .join('');
      daysHtml.push(`<div class="day${isToday ? ' today' : ''}${isPastDay ? ' past-day' : ''}" part="day">
        <div class="date"><span class="number">${d.getDate()}</span><span class="month">${this._MONTH_NAMES[d.getMonth()]}</span><span class="month short">${this._MONTH_NAMES[d.getMonth()].slice(0, 3)}</span><span class="weekday">${this._WEEKDAY_NAMES[d.getDay()].slice(0, 3)}</span></div>
        <div class="events">${eventsHtml || (this._events && this._loadedEvents === this._events ? '<div class="none">No events</div>' : '')}</div>
      </div>`);
    }
    this.shadowRoot.innerHTML = `
      <style>
        :host { display:block; height:100%; }
        ha-card { height:100%; min-height:var(--hearthlike-view-min-height, 400px); box-sizing:border-box; padding:0 16px; overflow:hidden; display:flex; flex-direction:column; background:transparent; box-shadow:none; border:none; container-type:inline-size; }
        .wk-head, .wk-grid { display:grid; grid-template-columns:repeat(7, minmax(0, 1fr)); column-gap:15px; }
        .wk-head { flex:none; padding-top:10px; overflow:hidden; scrollbar-gutter:stable; scrollbar-width:thin; }
        .wk-head div { text-align:center; font-size:var(--hearthlike-day-name-size, 20px); font-weight:600; line-height:32px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .list-scroll { flex:1 1 0; min-height:0; overflow-y:auto; scrollbar-gutter:stable; scrollbar-width:thin; padding:8px 0 var(--hearthlike-week-bottom-space, 16px); }
        .wk-grid { row-gap:15px; }
        .day { min-width:0; border-radius:4px; }
        .day.today { background:color-mix(in srgb, var(--primary-text-color) 5%, transparent); }
        .day.past-day { opacity:0.3; }
        :host([light]) .day.past-day { filter:saturate(0.45); opacity:0.65; }
        .date { display:flex; align-items:baseline; gap:4px; line-height:35px; white-space:nowrap; overflow:hidden; }
        .number { font-size:var(--hearthlike-day-number-size, 29px); font-weight:500; }
        .month, .weekday { font-size:14px; }
        .weekday, .month.short { display:none; }
        .weekday { margin-left:auto; padding-right:4px; font-weight:600; }
        .events { margin-top:10px; display:flex; flex-direction:column; gap:5px; }
        .ev { box-sizing:border-box; border-radius:3px; border-left:5px solid; padding:10px 10px 10px 10px; color:#fff; cursor:pointer; overflow-wrap:anywhere; }
        .ev.past { filter:brightness(0.5); }
        :host([light]) .ev.past { filter:saturate(0.45); opacity:0.7; }
        .ev-time { font-size:var(--hearthlike-event-time-size, 11.9px); font-weight:500; line-height:1.4; margin-bottom:3px; }
        .ev-title { font-size:var(--hearthlike-event-title-size, 14px); font-weight:800; line-height:1.2; }
        .none { border-radius:5px; padding:5px; font-size:14px; line-height:17px; background:color-mix(in srgb, var(--primary-text-color) 5%, transparent); }
        @container (max-width: 1099px) { .wk-head, .wk-grid { column-gap:8px; } .wk-grid { row-gap:12px; } }
        /* Too narrow for seven columns: fewer columns, and each day carries its own weekday name. */
        @container (max-width: 839px) { .wk-head { display:none; } .wk-grid { grid-template-columns:repeat(4, minmax(0, 1fr)); } .weekday, .month.short { display:inline; } .month:not(.short) { display:none; } }
        @container (max-width: 559px) { .wk-grid { grid-template-columns:repeat(2, minmax(0, 1fr)); } .day.past-day { display:none; } }
        @container (max-width: 339px) { .wk-grid { grid-template-columns:minmax(0, 1fr); } }
        ${HEARTHLIKE_WEEK_SHARED_CSS}
      </style>
      <ha-card>
        <div class="wk-head" part="header">${[...this._WEEKDAY_NAMES.slice(this._config.week_start), ...this._WEEKDAY_NAMES.slice(0, this._config.week_start)].map((n) => `<div>${n}</div>`).join('')}</div>
        <div class="list-scroll"><div class="wk-grid">${daysHtml.join('')}</div></div>
      </ha-card>
    `;
    this.shadowRoot.querySelectorAll('.ev[data-idx]').forEach((el) => {
      el.addEventListener('click', () => this._openEventDialog(this._dialogRecords[Number(el.dataset.idx)]));
    });
    const scroller = this.shadowRoot.querySelector('.list-scroll');
    const restore = () => { if (scroller.clientHeight > 0) scroller.scrollTop = this._listScroll || 0; };
    restore();
    scroller.addEventListener('scroll', () => { if (scroller.clientHeight > 0) this._listScroll = scroller.scrollTop; }, { passive: true });
    if (this._resizeObserver) this._resizeObserver.disconnect();
    this._resizeObserver = new ResizeObserver(restore);
    this._resizeObserver.observe(scroller);
  }

  _render() {
    if (!this._config || !this.shadowRoot) return;
    this._stale = !!this._inactive;
    if (this._stale) return;
    // While an event-detail dialog is open, skip the periodic/data-driven
    // re-render entirely rather than let a background tick or fetch nuke the
    // dialog out from under the viewer mid-read.
    if (this._dialogOpen) return;
    if (this._config.layout === 'list') {
      this._renderList();
      return;
    }
    const cfg = this._config;
    const hourStart = cfg.hour_start;
    const hourEnd = cfg.hour_end;
    const pxPerHour = cfg.px_per_hour;
    const totalHeight = (hourEnd - hourStart) * pxPerHour;

    const weekStart = this._selectedWeekStart;
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      days.push(d);
    }
    const today = this._startOfDay(new Date());
    const todayKey = this._dateKey(today);

    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);
    const sameMonth = weekStart.getMonth() === weekEnd.getMonth();
    const rangeLabel = sameMonth
      ? weekStart.toLocaleDateString(undefined, { month: 'long' }) +
        ' ' +
        weekStart.getDate() +
        ' – ' +
        weekEnd.getDate() +
        ', ' +
        weekEnd.getFullYear()
      : weekStart.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
        ' – ' +
        weekEnd.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
        ', ' +
        weekEnd.getFullYear();

    const dayNamesShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    const headerHtml = days
      .map((d, i) => {
        const isToday = this._dateKey(d) === todayKey;
        const isPastDay = d.getTime() < today.getTime();
        return `
      <div class="col-header${isToday ? ' today' : ''}${isPastDay ? ' past-day' : ''}">
        <span class="day-name">${dayNamesShort[d.getDay()]}</span>
        <span class="day-num${isToday ? ' today-num' : ''}">${d.getDate()}</span>
      </div>`;
      })
      .join('');

    // All-day row: events spanning multiple days render as one continuous
    // box across every day column they cover (like a multi-day vacation),
    // instead of a separate badge repeated on each day.
    const colGap = 15;
    const merged = this._mergedWeekAllDayEvents(days);
    // Lane height fits the "Entire day" box of the wall display: two lines of title plus padding.
    const laneHeight = 57;
    const laneGap = 5;
    const alldayHeight = merged.laneCount ? merged.laneCount * laneHeight + (merged.laneCount - 1) * laneGap : 0;
    this._dialogRecords = [];
    const alldayItemsHtml = merged.items
      .map((it) => {
        const { left, width } = this._colSpanBox(days.length, colGap, it.minIdx, it.maxIdx - it.minIdx + 1);
        const ridx = this._dialogRecords.length;
        this._dialogRecords.push({
          title: it.title,
          isAllDay: true,
          entityId: it.entityId,
          description: it.description,
          location: it.location,
          startRaw: it.startRaw,
          endRaw: it.endRaw,
          uid: it.uid,
          recurrenceId: it.recurrenceId,
          rrule: it.rrule,
        });
        return `
      <div class="allday-box${it.isPast ? ' past-day' : ''}" data-idx="${ridx}" style="top:${it.lane * (laneHeight + laneGap)}px;left:${left};width:${width};height:${laneHeight}px;background:${it.color}">
        ${this._iconHtml(this._iconFor(it.entityId))}${this._esc(it.title)}
      </div>`;
      })
      .join('');
    const alldayRowHtml = merged.items.length
      ? `<div class="allday-row">
          <div class="spacer allday-label">All-Day</div>
          <div class="allday-flex" style="height:${alldayHeight}px">${alldayItemsHtml}</div>
        </div>`
      : '';

    const hourRows = [];
    for (let h = hourStart; h <= hourEnd; h++) hourRows.push(h);

    const hourLabelsHtml = hourRows
      .map(
        (h) => `<div class="hour-label" style="top:${(h - hourStart) * pxPerHour}px">${this._formatHour(h)}</div>`
      )
      .join('');

    const hlineHtml = hourRows
      .map((h) => `<div class="hline" style="top:${(h - hourStart) * pxPerHour}px"></div>`)
      .join('');

    const now = new Date();
    const nowMinReal = now.getHours() * 60 + now.getMinutes();
    const showNowLine = nowMinReal >= hourStart * 60 && nowMinReal <= hourEnd * 60;
    const nowTop = ((nowMinReal - hourStart * 60) / 60) * pxPerHour;

    const colBodiesHtml = days
      .map((d) => {
        const isToday = this._dateKey(d) === todayKey;
        const isPastDay = d.getTime() < today.getTime();
        const events = this._layoutTimedEvents(d, hourStart, hourEnd, pxPerHour);
        const eventsHtml = events
          .map((e) => {
            // Only today's column can have individually-faded events (some
            // already ended, some still upcoming/ongoing) — past days are
            // already dimmed as a whole column below.
            const isPastEvent = isToday && e.endMin <= nowMinReal;
            // A full-width (non-overlapping) event fills its day column
            // edge-to-edge, matching the Monthly tab's event boxes — the
            // spacing between events now comes entirely from the 15px gap
            // between day columns, not from per-event insets. Only events
            // actually sharing a time slot side-by-side keep a hairline
            // 1px gap so they don't visually merge into one block.
            const inset = e.widthPct < 100 ? 1 : 0;
            const ridx = this._dialogRecords.length;
            this._dialogRecords.push({
              title: e.title,
              isAllDay: false,
              entityId: e.entityId,
              description: e.description,
              location: e.location,
              startRaw: e.startRaw,
              endRaw: e.endRaw,
              uid: e.uid,
              recurrenceId: e.recurrenceId,
              rrule: e.rrule,
            });
            return `
          <div class="event${isPastEvent ? ' past' : ''}" data-idx="${ridx}" style="top:${e.top}px;height:${e.height}px;left:calc(${e.leftPct}% + ${inset}px);width:calc(${e.widthPct}% - ${inset * 2}px);background:${e.color}">
            <div class="event-title">${this._iconHtml(this._iconFor(e.entityId))}${this._esc(e.title)}</div>
            <div class="event-time">${this._formatTime(e.startMin)} – ${this._formatTime(e.endMin)}</div>
          </div>`;
          })
          .join('');
        const nowLineHtml = isToday && showNowLine
          ? `<div class="now-line" style="top:${nowTop}px"><span class="now-dot"></span></div>`
          : '';
        return `<div class="col-body${isToday ? ' today' : ''}${isPastDay ? ' past-day' : ''}">${eventsHtml}${nowLineHtml}</div>`;
      })
      .join('');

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
        .col-header { flex:1; min-width:0; display:flex; flex-direction:column; align-items:center; gap:2px; padding:2px 4px; border-radius:8px; }
        .col-header.today { background:color-mix(in srgb, var(--primary-text-color) 5%, transparent); }
        .day-name { font-size:var(--hearthlike-day-name-size, 20px); font-weight:600; letter-spacing:0.03em; text-transform:uppercase; color:var(--secondary-text-color); }
        .day-num { font-size:var(--hearthlike-day-number-size, 29px); font-weight:500; color:var(--primary-text-color); }
        .allday-row { flex:none; display:flex; margin-bottom:6px; }
        .allday-row .spacer { width:52px; flex:none; }
        .allday-label { display:flex; align-items:center; justify-content:center; text-align:center; line-height:1.1; font-size:clamp(11px, 1.3vmin, 16px); font-weight:800; color:var(--secondary-text-color); }
        .allday-flex { flex:1; position:relative; }
        .allday-box { position:absolute; border-radius:3px; box-sizing:border-box; font-size:var(--hearthlike-event-title-size, 14px); font-weight:800; line-height:1.25; padding:10px 10px 10px 15px; white-space:normal; overflow:hidden; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; text-overflow:ellipsis; color:#fff; }
        .allday-box.past-day { opacity:0.3; }
        .grid-scroll { flex:1 1 0; min-height:0; overflow-y:auto; overflow-x:hidden; -webkit-overflow-scrolling:touch; scrollbar-width:thin; }
        .grid-wrap { display:flex; position:relative; }
        .hour-col { position:relative; width:52px; flex:none; }
        .hour-label { position:absolute; right:8px; white-space:nowrap; transform:translateY(4px); font-size:clamp(11px, 1.3vmin, 16px); font-weight:800; color:var(--secondary-text-color); }
        .cols-wrap { position:relative; flex:1; display:flex; gap:15px; border-top:1px solid var(--divider-color, rgba(127,127,127,0.3)); }
        .hour-lines { position:absolute; left:0; right:0; top:0; bottom:0; pointer-events:none; z-index:0; }
        .hline { position:absolute; left:0; right:0; border-top:1px solid var(--divider-color, rgba(127,127,127,0.3)); }
        .col-body { position:relative; flex:1; min-width:0; z-index:1; }
        .col-body.today { background:color-mix(in srgb, var(--primary-text-color) 3%, transparent); border-radius:6px; }
        .event { position:absolute; border-radius:3px; padding:5px 8px 5px 10px; box-sizing:border-box; overflow:hidden; }
        .event-title { font-size:var(--hearthlike-event-title-size, 14px); font-weight:800; line-height:1.2; color:#fff; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; white-space:normal; overflow:hidden; text-overflow:ellipsis; }
        .event-time { font-size:var(--hearthlike-event-time-size, 11.9px); font-weight:500; color:rgba(255,255,255,0.85); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-bottom:2px; }
        .now-line { position:absolute; left:0; right:0; height:0; border-top:2px solid #e24b4a; z-index:5; }
        .now-dot { position:absolute; left:-4px; top:-4px; width:8px; height:8px; border-radius:50%; background:#e24b4a; }
        .col-header.past-day { opacity:0.3; }
        .col-body.past-day { filter:brightness(0.3); }
        .event.past { filter:brightness(0.5); }
        :host([light]) .event.past { filter:saturate(0.45); opacity:0.7; }
        :host([light]) .col-body.past-day { filter:saturate(0.45); opacity:0.65; }
        :host([light]) .allday-box.past-day { filter:saturate(0.45); opacity:0.65; }
        .event, .allday-box { cursor:pointer; } ${HEARTHLIKE_WEEK_SHARED_CSS}
      </style>
      <ha-card>
        <div class="topbar">
          <button class="nav" id="prev">&#8249;</button>
          <div class="date-block">
            <div class="date-label">${rangeLabel}</div>
            ${this._pinnedThisWeek ? '' : '<button class="today-btn" id="thisweek">This Week</button>'}
          </div>
          <button class="nav" id="next">&#8250;</button>
        </div>
        <div class="headers-row">
          <div class="spacer"></div>
          <div class="headers-flex">${headerHtml}</div>
        </div>
        ${alldayRowHtml}
        <div class="grid-scroll">
          <div class="grid-wrap">
            <div class="hour-col" style="height:${totalHeight}px">${hourLabelsHtml}</div>
            <div class="cols-wrap" style="height:${totalHeight}px">
              <div class="hour-lines">${hlineHtml}</div>
              ${colBodiesHtml}
            </div>
          </div>
        </div>
      </ha-card>
    `;

    this.shadowRoot.getElementById('prev').addEventListener('click', () => this._shiftWeek(-1));
    this.shadowRoot.getElementById('next').addEventListener('click', () => this._shiftWeek(1));
    const thisWeekBtn = this.shadowRoot.getElementById('thisweek');
    if (thisWeekBtn) thisWeekBtn.addEventListener('click', () => this._goThisWeek());

    this.shadowRoot.querySelectorAll('.event[data-idx], .allday-box[data-idx]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = parseInt(el.getAttribute('data-idx'), 10);
        this._openEventDialog(this._dialogRecords[idx]);
      });
    });

    const gridScrollEl = this.shadowRoot.querySelector('.grid-scroll');
    if (gridScrollEl) {
      const applyScroll = () => {
        const viewportH = gridScrollEl.clientHeight;
        if (viewportH <= 0) return;
        const shouldCenter = !this._userScrolled || this._lastScrollTop == null;
        const anchorTop = ((nowMinReal - hourStart * 60) / 60) * pxPerHour;
        const maxScroll = Math.max(0, totalHeight - viewportH);
        // Snap to the nearest hour boundary so the topmost visible hour
        // label/gridline is never left half-clipped by the scroll
        // container's edge (which happened whenever "now" landed close to
        // an hour line, cutting the label in half and making the all-day
        // row above look like it ran straight into a broken/cut-off event).
        const rawCenteredScrollTop = Math.max(0, Math.min(anchorTop - viewportH / 2, maxScroll));
        const centeredScrollTop = Math.max(
          0,
          Math.min(Math.round(rawCenteredScrollTop / pxPerHour) * pxPerHour, maxScroll)
        );
        const targetScrollTop = shouldCenter
          ? centeredScrollTop
          : Math.max(0, Math.min(this._lastScrollTop, maxScroll));
        gridScrollEl.scrollTop = targetScrollTop;
        this._lastScrollTop = targetScrollTop;
      };
      requestAnimationFrame(applyScroll);
      if (this._resizeObserver) this._resizeObserver.disconnect();
      this._resizeObserver = new ResizeObserver(() => applyScroll());
      this._resizeObserver.observe(gridScrollEl);
      // Recorded as it happens: a view that was just hidden can't be asked where it was.
      gridScrollEl.addEventListener('scroll', () => {
        if (gridScrollEl.clientHeight > 0) this._lastScrollTop = gridScrollEl.scrollTop;
      }, { passive: true });
      ['wheel', 'touchstart', 'pointerdown'].forEach((evt) =>
        gridScrollEl.addEventListener(evt, () => { this._userScrolled = true; }, { passive: true })
      );
    }
  }
}

if (!customElements.get('hearthlike-week-card')) customElements.define('hearthlike-week-card', HearthlikeWeekCard);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'hearthlike-week-card'))
  window.customCards.push({
  type: 'hearthlike-week-card',
  name: 'HearthLike Week Card',
  description: 'Sunday-start week view: day columns over several weeks, or an hourly grid',
});

// Visual GUI editor for hearthlike-week-card: its layout options and the shared calendars list.
class HearthlikeWeekCardEditor extends HTMLElement {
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
    this.shadowRoot.querySelectorAll('.hde-cals, .hde-weekstart').forEach((el) => {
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
    const list = this._config.layout === 'list';
    this.shadowRoot.getElementById('hde-layout').value = list ? 'list' : 'grid';
    this.shadowRoot.getElementById('hde-weeks-field').hidden = !list;
    // Never overwrite a number that is being typed.
    const weeks = this.shadowRoot.getElementById('hde-weeks');
    if (this.shadowRoot.activeElement !== weeks) weeks.value = Number(this._config.weeks) || '';
    this.shadowRoot.getElementById('hde-weekstart').value = this._config.week_start || '';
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
        <label class="hde-field">Layout
          <select id="hde-layout">
            <option value="grid">Hourly grid, one week (default)</option>
            <option value="list">Day list, several weeks</option>
          </select>
        </label>
        <label class="hde-field" id="hde-weeks-field">Weeks to show (1-26)
          <input id="hde-weeks" type="number" min="1" max="26" placeholder="13" />
        </label>
        <label class="hde-field hde-weekstart">Week starts on
          <select id="hde-weekstart">
            <option value="">Sunday (default)</option>
            <option value="monday">Monday</option>
            <option value="saturday">Saturday</option>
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
    this.shadowRoot.getElementById('hde-layout').addEventListener('change', (ev) => this._setOption('layout', ev.target.value === 'list' ? 'list' : ''));
    this.shadowRoot.getElementById('hde-weeks').addEventListener('change', (ev) => this._setOption('weeks', Number(ev.target.value) || ''));
    this.shadowRoot.getElementById('hde-weekstart').addEventListener('change', (ev) => this._setOption('week_start', ev.target.value));
    this._applyEmbedded();
  }
}
if (!customElements.get('hearthlike-week-card-editor')) customElements.define('hearthlike-week-card-editor', HearthlikeWeekCardEditor);

// Version banner. dist/build.sh fills in the version from CHANGELOG.md; unbundled or unreleased shows "dev".
console.info(
  '%c HEARTHLIKE-WEEK-CARD %c ' + ('__HEARTHLIKE_VERSION__'.startsWith('__') ? 'dev' : 'v__HEARTHLIKE_VERSION__') + ' ',
  'color:#fff;background:#03a9f4;font-weight:700;',
  'color:#03a9f4;background:#fff;font-weight:700;'
);

}
