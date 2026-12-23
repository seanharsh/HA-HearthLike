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
