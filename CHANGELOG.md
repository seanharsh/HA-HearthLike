# Changelog

## [Unreleased]

## [0.1.1] - 2026-12-31

### Added
- Submitted to the HACS default list, which feeds the Home Assistant Marketplace (Home Assistant 2026.11 and newer). Until it is listed there, add `seanharsh/HA-HearthLike` from Settings → Marketplace → Add from link, or as a HACS custom repository of type Dashboard.

### Fixed
- A calendar `color` containing a double quote could break out of the style attribute in the day, week and month event boxes; the value is now escaped everywhere it is used.
- Month view (event boxes): today's finished events are dimmed again.

## [0.1.0] - 2026-12-30

Initial release.

### Added
- Dashboard card: the people badges are the Day columns' headers (no second name and photo over each column), and a person hidden with the filter or a badge tap keeps an empty column so the columns stay under their badges. `person_headers` and `keep_hidden_people` on the calendar card control this; the dashboard sets them for you.
- Add event: the dialog lists only calendars that can take new events, and a calendar can be left out with `add: false` (a checkbox in the Calendars tab).
- Day view: every person in `people` gets a column, even with no calendar of their own, so the columns match the dashboard's people badges.
- Calendar views show changes made through Home Assistant as they happen, and ask local, Google and remote calendars only every 5 minutes otherwise. Other calendars (CalDAV, for one) are still checked every 30 seconds.
- `cache_events` (off by default): show the last loaded events right after a reload.
- Day view: `visible_hours` sets how many hours fit on screen (24 shows the whole day without scrolling), also in the editor.
- Calendars are listed once, in a shared `calendars` list (entity, name, color, icon, `person`, `shared`) that every view and the add-event button use, with a compact Calendars tab in the editor (one collapsed line per calendar, a single "Shows in" choice, and an Add all Home Assistant calendars button). A calendar's `person` (one or several) puts it in each person's Day column, `group` makes a column that is not a person, and `shared` calendars appear in every column.
- Day view: one column per person (or per calendar), with the person's name and photo in the column header.
- `hearthlike-calendar-card`: a filter button that hides and shows calendars, grouped by person, in every view; the choice is kept in the browser.
- `week_start` (Sunday, Monday or Saturday) for the week and month views, in the calendar card's Views tab.
- `hearthlike-dashboard-card`: a `tap_action` for people (`toggle-events` shows or hides that person's events in the calendar, or `more-info`).
- `hearthlike-dashboard-card`: all-in-one panel-view wall display (weather and clock, people badges, the calendar card, quick toggle buttons), with a visual editor.
- `hearthlike-dashboard-card`: `weather_tap_action` (more-info by default, or navigate / URL / call a service / none), and reorder arrows for people and buttons in the editor.
- `hearthlike-calendar-card`: `default_view` (which tab shows first) and `idle_timeout` (return to that view and today after inactivity), with a Views tab in the editor.
- Add-event button: centred plus icon, and its colour follows the HA theme (`--hearthlike-fab-color` / `--hearthlike-fab-icon-color` to override).
- Day, week and month views: per-calendar `icon` (MDI icon, emoji, image or entity picture) shown before event titles; an image that fails to load shows a broken-image icon.
- Editors: searchable icon picker, with emoji suggestions for calendar icons based on the column or calendar name.
- Each card logs its version in the browser console.
- Light themes: visible grid lines and today highlight, and past events stay readable.
- Add-event and event dialogs show their title on current Home Assistant.
- `hearthlike-dashboard-card`: scales to small screens, scrolling when they are too short for everything.
- Day, week and month cards on their own fit a panel view and scroll inside it, opening at the current time.
- Default sizes and spacing for the header, people badges, tabs, week headings and events suit a wall display, and the calendar text sizes can be set with `--hearthlike-*` variables.
- `hearthlike-calendar-card`: Day / Weekly / Monthly tabs with a built-in add-event button and a visual editor.
- `hearthlike-day-card`: per-person hourly day view with all-day row and now-line.
- `hearthlike-week-card`: a weekly hourly grid with overlapping-event layout (`layout: grid`, the default), or a day list over several weeks (`layout: list`, `weeks`).
- `hearthlike-month-card`: month grid with event boxes in each day, each week as tall as its busiest day (`layout: events`, the default), or colored dots with the selected day's events below (`layout: dots`).
- `hearthlike-fab-card`: floating add-event button.
- Edit and delete events (including recurring ones) from the day, week and month views.
