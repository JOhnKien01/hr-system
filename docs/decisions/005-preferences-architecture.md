# ADR-005: Central preference schema and generic preferences provider

- **Date:** 2026-12-19
- **Status:** Proposed (blueprint — not implemented yet)

## Context

User preferences are stored per account in the `users.preferences` JSON column
(`migrations/migrate_user_preferences.js`). The API is:

- `GET /api/account/preferences` returns `{ preferences }`.
- `PUT /api/account/preferences` replaces the stored JSON with `{ preferences }`.

On the frontend, `context/ThemeContext.jsx` owns the whole preferences object
even though it is named for the theme. It currently holds `theme` and
`emailNotifications`. Every setting has its own setter, the whole object is
sent back on every change, and `utils/refreshPreferences.js` normalizes only
those two keys.

This works for a few settings. It makes adding more preferences costly:

- A new setting needs a new normalizer, a new setter, a new context field, and a
  UI control.
- Two tabs or devices that change different settings can overwrite each other
  because the whole JSON object is replaced.
- An older build that saves a full object can drop a newer key it does not know.
- Every preference is account-wide, even when a setting only makes sense for one
  device (for example a collapsed sidebar).

## Decision

### 1. Keep one JSON column

Keep `users.preferences` as a JSON object. Each new **UI-only** preference is a
new key, not a new table or column. Database migrations are not needed for new
preference keys.

### 2. One preference schema in the frontend

Create `frontend/src/utils/preferences.js` as the single definition of every
preference. Each entry declares its default, normalizer, and where it applies:

```js
export const PREFERENCE_DEFS = {
  theme: {
    default: "light",
    normalize: normalizeTheme,
    scope: "account",
  },
  emailNotifications: {
    default: true,
    normalize: normalizeEmailNotifications,
    scope: "account",
    affectsServer: true,
  },
  // Example of a future UI preference:
  // tableDensity: {
  //   default: "comfortable",
  //   normalize: normalizeTableDensity,
  //   scope: "account",
  // },
};
```

`normalizePreferences(raw)` returns all known keys normalized to valid values.
It must:

- Fill missing keys with defaults, so old accounts keep working.
- Ignore invalid saved values and fall back to the default.
- Preserve unknown keys from the stored object, so a newer build's key is not
  erased by an older build.

`frontend/src/utils/refreshPreferences.js` can stay as the home of individual
normalizers or re-export from the new module, but existing imports must keep
working during the move.

### 3. One generic provider and hooks

Replace `ThemeContext` with a generic preferences layer, while keeping the old
hook as a thin wrapper:

- `PreferencesProvider` loads preferences from the API once and owns the state.
- `usePreferences()` returns all preferences plus actions.
- `usePreference(key)` returns one normalized value and a setter for that key.
- `setPreference(key, value)` updates only that key using the schema normalizer.
- `updatePreferences(patch)` updates several keys at once.
- `useTheme()` keeps returning the theme fields/setters used by existing
  components until they are migrated.

Saving is optimistic: the local value changes at once. Saves are debounced and
serialized so fast clicks cannot arrive out of order. A failed save shows a
toast, but the value stays active for the current session.

### 4. Save a patch, not the whole object

Add `PATCH /api/account/preferences` (or make the existing save merge patches;
keep the current full-object behavior working during the transition):

1. Read the current `preferences` JSON for the signed-in user.
2. Merge only the keys in the request patch into the stored object.
3. Write the merged object once and return it.

This prevents two devices from overwriting different keys. It also lets an older
build keep keys it does not know about.

Server rules:

- The body must be a plain object (no arrays, no prototype keys).
- Limit the JSON size (for example 16 KB) and reject oversized payloads.
- Keep audit logging on preference updates, but do not log preference values.
- For preferences that affect server behavior (`emailNotifications`), the
  backend must still define its own default and validation where it reads the
  value. It cannot trust the frontend schema alone.

### 5. Apply global preferences in one place

Preferences that affect the whole UI set root attributes and let CSS apply them:

- `data-theme="light"` (already in use)
- `data-density="compact"`
- `data-sidebar-collapsed="true"`

A single effect in the provider (or the root layout) applies these attributes.
Pages read only the values they need with `usePreference`, not the whole object.

Theme visual assets use the same per-preference grouping:

```
frontend/public/assets/themes/<theme>/
  wallpaper.png
  sidebar-design.png
```

`global.css` declares `--app-wallpaper` and `--sidebar-design` for `light`;
`data-theme` rules override those variables for other themes (`--app-wallpaper-overlay`
is also overrideable). A new theme value adds one folder and one CSS override;
components never hardcode asset paths. The same convention can later cover
other visual preferences (for example `data-density` assets) under
`frontend/public/assets/preferences/<preference>/<value>/` if needed.

### 6. Account vs device scope

- `scope: "account"` preferences are saved in `users.preferences` and follow the
  user to every device (theme, email notifications, table density).
- `scope: "device"` preferences are saved in `localStorage` only and are never
  sent to the server (for example a collapsed sidebar or local zoom).
- The provider hides the difference: `setPreference` writes to the correct place
  based on the schema entry.

Keep this optional until a preference needs it; default new preferences to
`account`.

### 7. Adding a new preference

After the change, adding a UI preference should be:

1. Add one entry to `PREFERENCE_DEFS` (default, normalizer, scope).
2. Read it where it is used: `usePreference("tableDensity")`.
3. Add one control in the matching Settings section (or apply the root
   attribute/CSS if it is a global visual setting).
4. Add a unit test for the normalizer (missing value, invalid value, valid
   value).

No new API route, no new setter, no database migration, and no edits to
unrelated preferences.

## Alternatives considered

- **One column per preference:** clear schema, but every new preference needs a
  migration and API field. Rejected because the JSON column already exists and
  preferences change often.
- **Separate table with key/value rows:** flexible, but adds joins and a
  migration for table setup with no benefit at this size. Rejected.
- **Frontend-only localStorage:** simplest, but preferences would not follow the
  user across devices and would be lost when the app cache is cleared. Rejected
  as the main store; kept only for optional device-scope settings.
- **Dedicated setter per preference (current style):** works now, but grows the
  context and save path with every setting. Rejected as the pattern for new
  preferences.

## Consequences

- Adding most UI preferences becomes small and local.
- The API gains a patch route; the old full-object PUT should be kept until all
  clients are on the new build.
- The frontend schema and the backend reader of a server-affecting preference
  are two places to update for those specific settings. That is intentional:
  the server must not trust client input.
- Unknown keys are preserved, so rolling out a new preference and then opening
  an older build does not delete it.
- Existing components that use `useTheme()` keep working through the
  compatibility wrapper.

## Rollout plan

1. Add `frontend/src/utils/preferences.js` and its normalizer tests. Move the
   existing `theme` and `emailNotifications` normalizers behind it with no
   behavior change.
2. Add the generic provider and hooks, keep `useTheme()` working, and switch
   `ThemeContext` callers.
3. Add the server patch route with merge, size limit, and tests. Switch the
   frontend save path to patches.
4. Add root-attribute application and device-scope support if needed.
5. Add the first new UI preference as a small proof, then use the checklist in
   §7 for future preferences.

## Open questions

- Should settings save immediately (current behavior) or use an explicit Save
  button for some groups? The plan assumes immediate save with debounce.
- Does any planned preference need device scope, or should all stay per account?
