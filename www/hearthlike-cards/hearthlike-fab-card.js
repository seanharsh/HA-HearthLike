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
