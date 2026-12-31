<h1 align="center">HearthLike Cards for Home Assistant</h1>

<p align="center">
  Lovelace dashboard cards for a family wall display: a shared calendar with day, week and month views,<br>
  people badges, and quick add/edit/delete.
</p>

<p align="center">
  <a href="https://github.com/seanharsh/HA-HearthLike/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/seanharsh/HA-HearthLike?style=flat-square"></a>
  <a href="https://github.com/seanharsh/HA-HearthLike/actions/workflows/hacs.yml"><img alt="HACS validation" src="https://img.shields.io/github/actions/workflow/status/seanharsh/HA-HearthLike/hacs.yml?branch=main&label=HACS%20validation&style=flat-square"></a>
  <img alt="HACS: Dashboard" src="https://img.shields.io/badge/HACS-Dashboard-41BDF5?style=flat-square">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/github/license/seanharsh/HA-HearthLike?style=flat-square"></a>
</p>

<p align="center">
  <a href="docs/hero.jpg"><img alt="The HearthLike dashboard card on two wall-mounted displays, one landscape and one portrait: weather and clock, people badges, a calendar with a column under each person, and quick buttons" src="docs/hero.jpg" width="100%"></a>
</p>

<p align="center"><sub>The dashboard card on a landscape (16:9) and a portrait (9:16) wall display. It sizes itself to the screen.</sub></p>

- **Calendar views** — day, week and month, plus a combined card with an add-event button
- **Edit in place** — add events, and edit or delete them (recurring ones included), from the dashboard
- **All-in-one dashboard card** — weather and clock, people badges, the calendar and quick toggle buttons on one panel view
- **Made for wall displays** — fills a landscape or portrait screen; the header, people badges and buttons size themselves from the screen
- **Visual editors** — the cards can be configured from the dashboard UI, and the dashboard card accepts custom CSS

**Install:** Settings → Marketplace → Add from link → `seanharsh/HA-HearthLike` → Download. HACS and manual steps are under
[Installation](#installation).

## See it in action

<p align="center">
  <img alt="Switching between the Day, Weekly and Monthly tabs, and hiding and showing one person's events with their badge" src="docs/demo.gif" width="80%">
</p>

<p align="center"><sub>With the `toggle-events` tap action, tapping a person's badge hides their events (their column stays in place); the tabs switch views.</sub></p>

## Screenshots

Click an image for full size.

<table>
  <tr>
    <td align="center" width="50%">
      <a href="docs/dashboard-card-light.png"><img alt="The dashboard card: weather and clock, people badges, a calendar and quick buttons" src="docs/dashboard-card-light.png" width="100%"></a><br>
      <sub><b>Dashboard</b> · weather, people, calendar and quick buttons</sub>
    </td>
    <td align="center" width="50%">
      <a href="docs/day-card-light.png"><img alt="The day card: one column per person" src="docs/day-card-light.png" width="100%"></a><br>
      <sub><b>Day</b> · one column per person</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <a href="docs/week-card-light.png"><img alt="The week card: an hourly grid for the week" src="docs/week-card-light.png" width="100%"></a><br>
      <sub><b>Week</b> · hourly grid</sub>
    </td>
    <td align="center" width="50%">
      <a href="docs/month-card-light.png"><img alt="The month card: event boxes in each day" src="docs/month-card-light.png" width="100%"></a><br>
      <sub><b>Month</b> · events in each day</sub>
    </td>
  </tr>
</table>

## Cards at a Glance

| Card | What it does |
|---|---|
| Dashboard (`hearthlike-dashboard-card`) | All-in-one wall display for a panel view: weather + clock, people badges, the calendar, and quick toggle buttons |
| Day (`hearthlike-day-card`) | One day, one column per person (or per calendar) |
| Week (`hearthlike-week-card`) | An hourly week grid with all-day row and now-line, or a day list over several weeks |
| Month (`hearthlike-month-card`) | Month grid with event boxes in each day, or colored dots with the selected day's events below |
| Add event button (`hearthlike-fab-card`) | Floating "+" that creates a calendar event |
| Calendar (`hearthlike-calendar-card`) | Day / Week / Month in a single card with the add button built in |

## Calendars

List your calendars once; every view (and the add-event button) uses the list. Leave it out to show every
calendar in Home Assistant. It is also in the visual editor's Calendars tab: each calendar is one collapsed line, and
tapping it opens its color, icon, where it shows (its own column, specific people, a group, or every column) and whether the Add
Event dialog offers it. The dialog only lists calendars that can take new events (read-only ones, such as holiday feeds, are
left out), and `add: false` leaves out others you don't want in it. **Add all
Home Assistant calendars** fills the list in one click.

```yaml
type: custom:hearthlike-calendar-card
calendars:
  - entity: calendar.family
    name: Family            # optional, defaults to the calendar's own name
    color: "#378ADD"        # optional, otherwise one is picked for you
    icon: mdi:home          # optional, see Event icons
    shared: true            # optional: shown in every Day column
  - entity: calendar.alex
    color: "#b82d3d"
    person: person.alex     # optional: in Alex's Day column (name and photo) and filter group
  - entity: calendar.soccer
    person: [person.alex, person.sam]   # a list puts it in each person's column
  - entity: calendar.pets
    group: Pets             # optional: a column and filter group that is not a person
  - entity: calendar.holidays
    add: false              # optional: leave out of the Add Event dialog
people:                     # optional: the Day columns' order (each person always gets a column)
  - entity: person.alex
week_start: monday          # sunday (default) | monday | saturday
```

- **Day columns:** one per person (all of that person's calendars together), one per `group` name, and one per
  calendar that has neither. People come first, in the `people` order, then any other people, then groups and single calendars. Everyone listed in `people` always has
  a column, even with no calendar of their own, so the columns match the dashboard's people badges. A calendar can list several
  people and then shows in each of their columns. A `shared` calendar has no column of its own and shows in every column (it only gets its own when there are no other columns).
- **Under the dashboard card's badges:** the badges are the column headers, so the calendar leaves out the name and photo
  over each person's column (`person_headers: false`), and a hidden person keeps an empty column (`keep_hidden_people: true`).
  Group and no-person columns keep a small header. Both can be set under the dashboard's `calendar:`; on a standalone
  calendar card the defaults are headers shown and hidden columns removed.
- **Filter:** the button at the right of the tab bar lists the calendars, grouped by person or group, with a tick box for
  each. Unticking a person or group hides that Day column; unticking a calendar hides it everywhere. In the week and
  month views a calendar with people or a group is hidden once all of its people and groups are. Nothing is reloaded. The choice is kept in the browser; Reset shows
  everything again.
- `hearthlike-day-card`, `hearthlike-week-card` and `hearthlike-month-card` take the same `calendars` list on their
  own (the day card also takes `people`). The dashboard card passes its `people` to the calendar. The standalone
  `hearthlike-fab-card` takes `calendars` too (entity ids or objects with `add: false`); without it, it offers every calendar
  that can take new events.

## Loading and updates

The views show changes made through Home Assistant as they happen. Local, Google and remote calendars are otherwise
asked again every 5 minutes (Home Assistant itself syncs Google and remote calendars less often than that); other
calendars, CalDAV among them, are checked every 30 seconds, so changes made on their server still appear.

To show events immediately after a reload, add `cache_events: true` to the calendar card (under `calendar:` on the
dashboard card), or turn it on in the editor's Views tab:

```yaml
type: custom:hearthlike-calendar-card
cache_events: true
```

This keeps a copy of event details (titles, times, places, descriptions) in the browser of every device that opens the
dashboard, per Home Assistant user, for up to 7 days. Logging out does not necessarily remove it, so leave it off on
shared or public devices.

## Default view and idle reset

`hearthlike-calendar-card` shows the Day tab first. Pick another with `default_view`, and set `idle_timeout` (seconds)
to have the card go back to that view, and to today's date, after nobody has touched it for that long (handy on a
wall display). Both are in the visual editor's Views tab.

```yaml
type: custom:hearthlike-calendar-card
default_view: week      # day (default) | week | month
idle_timeout: 120       # seconds; omit or 0 to never reset
```

## Add-event button colour

The "+" button follows your theme's primary colour. Override it with `--hearthlike-fab-color` (button) and
`--hearthlike-fab-icon-color` (the plus), for example from a theme or card-mod.

## Event icons

Give a calendar a small icon that shows in front of its event titles in the day, week and month views. Set `icon`
on a calendar (also in the visual editor):

```yaml
calendars:
  - entity: calendar.hockey
    color: "#fdb827"
    icon: mdi:hockey-puck       # an MDI icon
  - entity: calendar.kids
    color: "#2d7ff9"
    icon: person.riley          # an entity: its picture (or its icon) is used
```

`icon` can also be an emoji (`🏒`) or an image, including SVG (`/local/logo.svg` or a full URL).
An image address must point at the file itself, not at a web page that shows it. An image that fails to load is
replaced by a broken-image icon.

In the visual editors, the icon field searches MDI and installed icon sets, accepts anything else you type, and
offers tappable emoji, led by the ones that suit the calendar name. For other emoji, use your system's
emoji keyboard.

## People tap action

Tapping a person in `hearthlike-dashboard-card` does nothing by default. Give a person a `tap_action` (also in the visual
editor's People tab) to show or hide that person's calendars in the calendar, or to open their popup. People whose events
are hidden are dimmed.

```yaml
people:
  - entity: person.alex
    tap_action:
      action: toggle-events     # toggle-events | more-info | none
```

## Weather tap action

Tapping the weather in `hearthlike-dashboard-card` opens the weather entity's more-info popup. Change that with
`weather_tap_action` (also in the visual editor, General tab):

```yaml
type: custom:hearthlike-dashboard-card
weather: weather.home
weather_tap_action:
  action: navigate              # more-info (default) | navigate | url | call-service | none
  navigation_path: /lovelace/forecast
```

`url` takes `url_path` (and `new_tab: false` to stay in the same tab); `call-service` takes `service`
(`domain.service`) and optional `service_data` and `target`.

## Hours in the Day view

The Day view normally picks how many hours to show from the card's height, and scrolls. Set `visible_hours` to choose
instead; `24` fits the whole day without scrolling (also in the visual editor, Views tab). With more hours on screen,
short events shrink to a single line.

```yaml
day:
  visible_hours: 24     # omit for automatic; hour_start / hour_end trim the day
```

On `hearthlike-day-card` itself, `visible_hours` goes at the top level.

## Week and month layouts

The week view shows one week by the hour by default. The month view shows event boxes in each day by default, each
week as tall as its busiest day.

```yaml
week:
  layout: grid      # grid (default): one week by the hour | list: day columns for several weeks, scrolling
  weeks: 13         # list only: weeks shown, starting with the current one (1-26)
month:
  layout: events    # events (default): boxes in each day | dots: a dot per calendar color, tap a day to list its events
```

The same keys work on `hearthlike-week-card` and `hearthlike-month-card` (also in their editors). The week list shows fewer columns on
narrow screens. `hour_start`, `hour_end` and `px_per_hour` apply to the `grid` layout only. The `dots` layout
fits as many weeks as the screen has room for; set `--hearthlike-month-row-height` (for example `197px`) for
taller rows, and `--hearthlike-month-title-size`, `--hearthlike-month-day-name-size`,
`--hearthlike-month-number-size`, `--hearthlike-month-dot-size` or `--hearthlike-month-list-size` to resize its parts.

The dashboard card sizes its header, people and buttons from its own size, and the calendar takes the rest, so the
buttons and "+" stay on screen on small displays. Only when the calendar would drop below
`--hearthlike-calendar-min-height` (170px) does the card scroll.

## Styling the dashboard card

`hearthlike-dashboard-card` follows your theme out of the box. To change it, use any of these:

- **CSS variables** (from a theme, card-mod, or the card's `style` option):
  `--hearthlike-height`, `--hearthlike-background`, `--hearthlike-text-color`, `--hearthlike-header-font-size`,
  `--hearthlike-header-padding`, `--hearthlike-people-gap`, `--hearthlike-people-padding`, `--hearthlike-avatar-size`,
  `--hearthlike-avatar-font-size`, `--hearthlike-ring-width`, `--hearthlike-name-font-size`,
  `--hearthlike-button-background`, `--hearthlike-button-color`, `--hearthlike-button-active-color`,
  `--hearthlike-button-icon-size`, `--hearthlike-button-padding`, `--hearthlike-calendar-min-height`.
  The calendar views (inside this card or on their own) also read `--hearthlike-tab-font-size` (14px),
  `--hearthlike-day-name-size` (20px, week column headings), `--hearthlike-day-number-size` (29px, week),
  `--hearthlike-event-title-size` (14px) and `--hearthlike-event-time-size` (11.9px). The day, week and month cards
  keep a minimum height of `--hearthlike-view-min-height` (400px); the week list leaves `--hearthlike-week-bottom-space`
  (16px) under its last row, and the month's `dots` day list is inset by `--hearthlike-month-list-inset` (24px).
- **The `style` option**: your CSS is applied inside the card and wins over the built-in rules. It is also
  in the visual editor (General tab).

  ```yaml
  type: custom:hearthlike-dashboard-card
  style: |
    :host { --hearthlike-avatar-size: 120px; }
    .clock { color: orange; }
    .btn.on ha-icon { color: hotpink; }
  ```

  Classes: `.header .weather .clock .people .person .avatar .badge .pname .cal .buttons .btn` (with
  `.on`, `.off` or `.unavailable`) `.bname .bstate`.
- **`::part()`** (for a stylesheet in the same tree as the card, which Home Assistant's own shadow DOM usually prevents; the `style` option is the reliable way): `root`, `header`, `weather`, `clock`, `people`, `person`, `avatar`, `badge`,
  `person-name`, `calendar`, `buttons`, `button`, `button-on` / `button-off` / `button-unavailable`,
  `button-icon`, `button-name`, `button-state`.

The CSS variables also work when set from card-mod or a theme, since they inherit into the card.

## Installation

### Via the Marketplace (Home Assistant 2026.11 and newer)

1. Open **Settings → Marketplace**
2. Choose **Add from link** and enter `seanharsh/HA-HearthLike` (or the full GitHub URL); it is detected as a dashboard
3. Select **HearthLike Cards**, then **Download**
4. Reload the browser so the dashboard resource is picked up

### Via HACS (older releases)

1. Open **HACS** from the Home Assistant sidebar
2. Open the ⋮ menu → **Custom repositories**, add
   `https://github.com/seanharsh/HA-HearthLike` with type **Dashboard**
3. Search for "HearthLike", select **HearthLike Cards**, then **Download**
4. Restart Home Assistant (or reload the browser) so the dashboard resource is picked up

Home Assistant 2026.11 moved HACS into core as the Marketplace; an existing HACS install carries over on its own.

### Manual

1. Copy `dist/hearthlike-cards.js` into your Home Assistant `config/www/` directory
2. In **Settings → Dashboards → Resources**, add as **JavaScript Module**:
   - `/local/hearthlike-cards.js`

## Requirements

- **Home Assistant 2026.10.1** or newer (the oldest release the cards have been tested on)
- **Calendars**: one or more `calendar.*` entities. To add, edit or delete events from the cards, the calendar has to
  support it (for example [Local Calendar](https://www.home-assistant.io/integrations/local_calendar/)); read-only
  calendars are shown but not offered in the Add Event dialog

The day, week and month cards size themselves to their container, so place them in a panel view or a
sections/grid layout with a fixed height. See [`example-dashboard.yaml`](example-dashboard.yaml) for a
complete configuration of every card.

## License

MIT — see [LICENSE](LICENSE).
