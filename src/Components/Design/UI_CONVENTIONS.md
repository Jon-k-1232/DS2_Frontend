# DS2 UI conventions

Rules for buttons, wording, footers, form controls and page layout. Shared pieces live in
`src/Components/Design` (`PageHeader`, `StatTile`, `FilterToolbar`, `FormActions`) and
`src/Components/Dialogs` (`ConfirmDialog`, `GeneralDialog`). When you touch a page, bring it in line with these rules.

## 1. Button tiers

| Tier        | Props                                  | Use for                                                                |
|-------------|----------------------------------------|------------------------------------------------------------------------|
| Primary     | `variant='contained'`                  | The main create/save action. **Only one** per form, dialog or page header. |
| Secondary   | `variant='outlined'`                   | Export, Print, Refresh, alternative actions.                           |
| Tertiary    | `variant='text'`                       | Cancel, Close, Back.                                                   |
| Destructive | `color='error'`                        | Trigger: `variant='outlined' color='error'` ('Delete invoice'). Final confirm in `ConfirmDialog`: contained error. |

```jsx
<Button variant='contained'>Save client</Button>
<Button variant='outlined' startIcon={<PrintIcon />}>Print</Button>
<Button variant='text' onClick={onClose}>Cancel</Button>
<Button variant='outlined' color='error' onClick={askToDelete}>Delete retainer</Button>
```

The grid toolbar's add buttons (`arrayOfButtons` in `CustomToolbar`) are the grid's primary action, so they render
contained and small.

## 2. Wording

- Use sentence case on buttons and dialog titles: 'Save retainer', not 'Save Retainer'.
- 'Add <noun>' opens a create form: 'Add client'.
- 'Save <noun>' submits a create or an edit: 'Save retainer', 'Save client'.
- 'Delete <noun>' deletes: 'Delete payment'.
- Keep domain verbs where they say more: 'Record payment', 'Finalize', 'Issue credit'.
- Never use 'Submit'. Never use 'Add a New ...' or 'Add New Type of ...'.

### Casing and vocabulary

- Sentence case for every visible label: page titles, section headings, tabs, stat tiles, checkbox and radio
  labels, form field labels and placeholders, column headers defined in the frontend, menu items, detail-row labels,
  and dialog and empty-state titles. Write 'Billing period', not 'Billing Period'.
- Keep abbreviations and proper nouns as written: AR, WIP, NSF, ACH, CSV, PDF, AI, ID, EIN, PO, QuickBooks, KFA and
  business names.
- Say **Client**, not Customer. Say **Business** or **Billing business**, not Entity. A time or charge row is a
  **Work entry**, not a Transaction.
- Write confirmation titles as statements, not questions: 'Delete payment', not 'Delete payment?' (see section 6).
- These rules cover on-screen text only. Leave code identifiers, routes, API fields and test ids unchanged.

## 3. Footers

Each form has one right-aligned footer row: **[Cancel (text)] then [Primary (contained)]**, with the primary on the right.
Secondary actions, if any, go at the far left of the same row.

Build it with `FormActions`. Don't assemble the buttons by hand.

```jsx
import { FormActions } from '../../Components/Design';

<form onSubmit={handleSave}>
   {/* fields */}
   <FormActions primaryLabel='Save retainer' busy={saving} onCancel={onClose} />
</form>
```

| Prop              | Default    | Notes                                                              |
|-------------------|------------|--------------------------------------------------------------------|
| `primaryLabel`    | (required) | Follows section 2.                                                 |
| `onPrimary`       |            | Click handler. Usually left out when the form's `onSubmit` handles the save. |
| `primaryType`     | `'submit'` | Use `'button'` when the footer is not inside a `<form>`.           |
| `primaryDisabled` | `false`    |                                                                    |
| `busy`            | `false`    | Disables both buttons and shows a spinner in the primary.          |
| `onCancel`        |            | Falls back to the host dialog's cancel. With neither, no Cancel button renders. |
| `cancelLabel`     | `'Cancel'` |                                                                    |
| `destructive`     | `false`    | Gives the primary `color='error'`.                                 |
| `extra`           |            | A node at the left, e.g. `<Button variant='outlined'>Preview</Button>`. |

**In dialogs** the footer belongs in `DialogActions`, never inside `DialogContent`. If you own the `Dialog`:

```jsx
<Dialog open={open} onClose={onClose} aria-labelledby={titleId}>
   <DialogTitle id={titleId}>Add client</DialogTitle>
   <DialogContent>{/* fields */}</DialogContent>
   <DialogActions>
      <Button variant='text' onClick={onClose}>Cancel</Button>
      <Button variant='contained' onClick={save}>Save client</Button>
   </DialogActions>
</Dialog>
```

**Forms shown by a host dialog** (`GeneralDialog`, or `arrayOfButtons` in `CustomToolbar`) end with `FormActions` and leave
out `onCancel`. The host passes its close handler through `DialogFormContext`, and while a `FormActions` is mounted the
host drops its own legacy Cancel row and renders `FormActions` in its `DialogActions`, so the dialog shows a single
footer that does not scroll with the fields. The primary stays tied to the `<form>` through the button's `form`
attribute (the form's own `id` if it has one), so `onSubmit` still runs. Forms that have not been migrated yet still
get the legacy row. **When you migrate a form,** delete its centered 'Submit' button and add `FormActions` in its
place.

**Forms not in a dialog** end with the same `FormActions` row.

## 4. Form controls

`TextField`, `Autocomplete` and `Select` use `variant='outlined' size='small' fullWidth` and sit inside a responsive grid:

```jsx
<Grid container spacing={2}>
   <Grid item xs={12} sm={6}>
      <TextField label='Amount' variant='outlined' size='small' fullWidth />
   </Grid>
   <Grid item xs={12} sm={6}>
      <Autocomplete options={clients} renderInput={params => <TextField {...params} label='Client' variant='outlined' size='small' fullWidth />} />
   </Grid>
</Grid>
```

## 5. Page order

1. `PageHeader`: the title, plus the page's one primary action in `actions`.
2. A `StatTileGroup` of `StatTile`s (optional).
3. `FilterToolbar`.
4. The content (grid, detail sections).

```jsx
<>
   <PageHeader title='Retainers' actions={<Button variant='contained' onClick={openAdd}>Add retainer</Button>} />
   <StatTileGroup>
      <StatTile title='Held' value={formatMoney(held)} />
   </StatTileGroup>
   <FilterToolbar activeCount={activeCount} onClear={clearFilters}>{/* filters */}</FilterToolbar>
   <PaginationGrid ... />
</>
```

The layout shell (`src/Layouts/Drawer`) owns the page gutters (`px: { xs: 2, sm: 3 }`). Pages must not add their own outer
padding or margin around the whole page.

## 6. Confirmations

Ask for confirmation through `ConfirmDialog`. Name the record (client, amount, date) instead of asking 'Are you sure?'.
The order is always Cancel (text, left) then confirm (contained, right).

```jsx
<ConfirmDialog
   title='Delete payment'
   description={`Delete the ${formatMoney(amount)} payment from ${clientName} on ${formatDate(date)}?`}
   confirmLabel='Delete payment'
   busy={deleting}
   onCancel={() => setPending(null)}
   onConfirm={deletePayment}
/>
```

`confirmColor` defaults to `'error'`, which is right for destructive actions. Pass `confirmColor='primary'` for
confirmations that destroy nothing, such as 'Finalize' or 'Send invoice'. `busy` disables both buttons while the action
runs. `confirmDisabled` disables only the confirm button (for example, when a blocker turns up after the dialog
opened), so Cancel stays usable. `cancelLabel` (default `'Cancel'`) renames the dismiss button when 'Cancel' would read as
the action itself, e.g. 'Keep receipt' beside 'Yes, cancel receipt'.

## 7. Async states

Use `SectionSkeleton` on the first read of a page or tab. During a background refresh, keep the previous rows visible
and place a `LinearProgress` above the table. After a successful read with zero rows, replace the table and its
pagination with `EmptyState`. A DataGrid can show the empty message through its `localeText` instead.
Show read failures with `LoadError` and wire Retry to the failed read. Never use an Alert for loading or empty states,
or `window.alert` for feedback.

## 8. Form feedback

Place form-level Alerts directly above the footer. Keep an error visible until the next edit or submit.

## 9. Value formatting

Use `formatMoney`, `formatDate` and `formatQuantity` from `gridFormatters.js` for values in grids, summaries,
tables and other read-only text. Pass the DATE column's field name to `formatDate`, or use `{ calendarDate: true }`
for a calendar day. Show an em dash (—) for a missing value. Keep form inputs and request values in their original format.
