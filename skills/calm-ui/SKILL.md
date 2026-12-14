---
name: calm-ui
user-invocable: true
description: "Calm UI for lists, forms, and dialogs. Use when the user wants to make, change, or review UI (screens, pages, components, forms, dialogs, lists), or when a flow has cascading loading states, toasts, or shifting modals."
source: https://maxschmitt.me/posts/calm
---

Source: [A Simple Guide to Calm UI](https://maxschmitt.me/posts/calm)

# Calm UI

Calm comes from removing states the user has to track, not from adding animation. Apply these rules to the flow you are building or reviewing, then walk the checklist at the end.

## Core rules

1. **One loading state per action, held to the end of the round trip.** After submit, the save button keeps its spinner and stays disabled until the write lands *and* the list or record has been refetched. Never hand off to a second spinner on the table, list, or page: two sequential loading states read as two separate operations and make the user wait twice.
2. **No success toasts.** Let the result be the confirmation. A saved item appears in the list, an edited row shows the new values, a deleted row is gone. Do not stack a toast on top of an already-visible outcome.

Deletion follows the same shape: disable the delete control while the request runs, remove the row when the refetch completes. Do not close first and reload later.

## Error handling

- **No error toasts either.** Render the error inline, inside the form or dialog that produced it, near the control the user clicked. A toast can show up in a corner far from the user's attention, then vanish before they read it.
- Keep the entered values after a failed submit so the user can correct and retry.
- Keep the modal or dialog open on failure. Closing it discards the context the error refers to.

## Dialogs

- **Pin height-changing dialogs to the top.** A centered modal shifts the submit button up and down as inline errors appear and disappear. Anchor the top edge (top-aligned container, or a fixed top offset) so the button stays put.
- **Focus the first input when the dialog opens.** Opening a dialog then requiring a second click before typing is a wasted action.
- **Let Enter submit.** Wrap the fields in a `<form onSubmit={save}>` with a `type="submit"` button instead of a bare `<button onClick={save}>`. Enter then works for free, and so does the browser's required-field validation.

```jsx
<form onSubmit={save}>
  <input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
  {error && <p role="alert">{error}</p>}
  <button type="submit" disabled={saving}>
    {saving ? "Saving..." : "Save changes"}
  </button>
</form>
```

## Checklist

Before calling a CRUD flow done:

- [ ] Save/delete control shows a loading state from click until the refetch finishes.
- [ ] No second loading state appears elsewhere in the flow.
- [ ] Nothing is announced with a toast; the changed data is visible in place.
- [ ] Errors render inline, in the dialog, close to the triggering control.
- [ ] Failed submits preserve input and keep the dialog open.
- [ ] Modals are top-pinned, so inline errors do not move the submit button.
- [ ] The first input is focused when a dialog opens.
- [ ] Enter submits the form, via `<form onSubmit>`.

## Out of scope

Animations, optimistic updates, and inline editing are further polish. If the flow already follows the rules above, mention them as optional; do not add them unasked.
