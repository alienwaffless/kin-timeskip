# kin-timeskip

A [Kindroid App](https://kindroid.ai/docs/kindroid-apps) that adds a case-insensitive `/timeskip` command and an in-chat **Timeskip Chronicle** panel for any of your Kindroids (1:1 or group chats).

## Usage in Chat

Type `/timeskip` in any casing (`separate` / `together` is optional, and either order works):

- `/timeskip 7-days separate`
- `/timeskip 4-hours together`
- `/timeskip 10-minutes` *(infers `together` or `separate` automatically from the recent scene)*
- `/timeskip 3-days separate while traveling for work` *(optional trailing context)*

In the **Timeskip** panel, use **What happened during the skip?** for elapsed events
and **Where should the next scene begin?** for the opening location, mood, or moment.
Either field can be left blank. In chat, use either or both labels:

`/timeskip 3-days together During: We explore the city. Resume: We are on the hotel balcony after sunset.`

Existing commands with no labels or a single free-form note still work.

## Features

- **History-aware transitions (`separate` vs. `together`):**
  - If you were **together** before the command and choose **`separate`**, the Kin must part ways with you first.
  - If you were **apart** before the command and choose **`together`**, the Kin must meet up with you during the skip.
  - Omitting the mode (`auto`) continues naturally from the current scene or recent plans.
- **Single concise after-timeskip message:** Instructs the Kin to return **one** in-character message of **at most 12 sentences** via `"reply": true`, and stores a 72-hour continuity fact (`kin tell --key timeskip_latest`) so the Kin stays consistent in subsequent turns.
- **A new setting after each skip.** The first sentence opens somewhere the Kin could plausibly reach in the time that passed. For a short skip, that might be another room or a nearby spot.
- **Automatic multi-persona name detection:** Reads your active persona `name` directly from your latest message in that specific chat via `kin chat` (with per-Kin caching fallback).
- **Multi-Kin & group chat isolation:** Attach the same app to as many Kindroids as you want (Apps settings → **Kins**). Each Kin and group chat maintains its own isolated chronicle and persona context.
- **Zero background polling:** Action-only app with zero external npm dependencies (`chat:read:14`, `ai:kin/flash`).

## Development & Testing

```sh
npm test
```

To deploy updates to your Kindroid account using `kin.mjs`:

```sh
export KIN_TOKEN=kk_...
export KIN_PROGRAM=timeskip
git add -A && git commit -m "Update"
node path/to/kin.mjs send .
```
