import React, { useContext, useRef, useState } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import dayjs from 'dayjs';
import { context } from '../../App';
import { putEditTransaction } from '../../Services/ApiCalls/PutCalls';
import { fetchSingleTransaction } from '../../Services/ApiCalls/FetchCalls';
import { priceTransaction } from '../../Pages/Transactions/TransactionForms/AddTransaction/FormSubComponents/TimeTrackingIncrements';
import ReasonDialog from './ReasonDialog';
import { OVERRIDE_REASON_MIN, blockedByText, canBillAnyway } from './ruleHelpers';

/**
 * Reads a manual create/update response. Returns null unless a billing rule is
 * named in it.
 * `saved` is the PERSISTED line (response.changed.transactions[0]), or null
 * when the save was rejected or no line came back. It is the only source of the
 * values "Bill anyway" sends. `payload` is what was sent; no value from it ever
 * reaches the override (its customerID is at most used to look the persisted
 * row up, see resolveSavedRow).
 */
export const blockedFromResponse = (response, payload) => {
   const blockedBy = response?.billableBlockedBy;
   if (!Array.isArray(blockedBy) || !blockedBy.length) return null;
   const accepted = !response.status || response.status === 200;
   const row = accepted ? response.changed?.transactions?.[0] : null;
   return { blockedBy, saved: row?.transaction_id ? row : null, payload };
};

/** The rules named by a rejected request's body: nothing was persisted, whatever it carries. */
export const blockedFromRejection = data => blockedFromResponse({ billableBlockedBy: data?.billableBlockedBy });

// A calendar date as 'YYYY-MM-DD' (see SharedPostObjects): a date-only or
// ISO string keeps its own calendar day instead of shifting through a timezone.
const calendarDate = value => {
   if (value === null || value === undefined || value === '') return value;
   if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
   return dayjs(value).format('YYYY-MM-DD');
};

// Persisted transaction column -> update endpoint request field(s), i.e. the
// keys formObjectForTransactionPost produces for putEditTransaction
// (PUT /transactions/updateTransaction). Column names are the
// customer_transactions columns (e.g. actual_duration_minutes,
// source_timesheet_entry_id), not the request or timesheet_entries names.
const SAVED_TO_REQUEST = [
   ['customer_id', ['customerID']],
   ['customer_job_id', ['customerJobID', 'selectedJobID']],
   ['logged_for_user_id', ['loggedForUserID']],
   ['general_work_description_id', ['selectedGeneralWorkDescriptionID']],
   ['retainer_id', ['selectedRetainerID']],
   ['transaction_type', ['transactionType']],
   ['quantity', ['quantity']],
   ['unit_cost', ['unitCost']],
   ['total_transaction', ['totalTransaction']],
   ['actual_duration_minutes', ['minutes']],
   ['detailed_work_description', ['detailedJobDescription']],
   ['note', ['note']],
   ['is_excess_to_subscription', ['isInAdditionToMonthlyCharge']],
   ['source_timesheet_entry_id', ['timesheetEntryID']],
   ['billing_entity_id', ['entityId']]
];

/** Maps the persisted line to the update request fields it carries (absent columns are skipped). */
export const savedTransactionToUpdateRequest = saved => {
   const request = {};
   if (!saved) return request;
   for (const [column, fields] of SAVED_TO_REQUEST) {
      if (saved[column] === undefined) continue;
      for (const field of fields) request[field] = saved[column];
   }
   if (saved.transaction_date !== undefined) {
      request.transactionDate = calendarDate(saved.transaction_date);
      request.selectedDate = request.transactionDate;
   }
   return request;
};

/**
 * Columns the update endpoint needs to re-save a line unchanged: the ones the
 * edit form loads a line from. `null` is a real value (kept as null);
 * `undefined` means the response did not carry the column.
 */
export const REQUIRED_SAVED_COLUMNS = [
   'customer_id',
   'customer_job_id',
   'logged_for_user_id',
   'general_work_description_id',
   'retainer_id',
   'transaction_type',
   'quantity',
   'unit_cost',
   'transaction_date',
   'detailed_work_description',
   'is_excess_to_subscription',
   'billing_entity_id'
];

export const missingSavedColumns = saved => REQUIRED_SAVED_COLUMNS.filter(column => saved?.[column] === undefined);

const sameId = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);

/**
 * The persisted line, complete. A save response may carry only the changed
 * columns; then the full row is loaded from the server. Throws (and nothing is
 * billed) if a required column still cannot be obtained. Submitted values
 * never fill a gap.
 */
export const resolveSavedRow = async (blocked, accountID, userID) => {
   const saved = blocked.saved;
   if (!missingSavedColumns(saved).length) return saved;
   // Lookup key only: locates the row; the row's own values are what is sent.
   const customerId = saved.customer_id ?? blocked.payload?.customerID;
   const fetched = customerId === null || customerId === undefined ? null : await fetchSingleTransaction(customerId, saved.transaction_id, accountID, userID);
   const row = fetched?.activeTransactionsData?.transactionData?.[0];
   const complete = row && sameId(row.transaction_id, saved.transaction_id) ? { ...saved, ...row } : saved;
   if (missingSavedColumns(complete).length) {
      throw new Error('The saved line could not be loaded in full, so nothing was billed. Reload the page and try again.');
   }
   return complete;
};

/**
 * The update payload that bills the saved line anyway: the SAME line with only
 * the values the server persisted (which can differ from what was submitted,
 * e.g. a normalized quantity or rate), plus the override. `saved` must be
 * complete (see resolveSavedRow).
 */
export const billAnywayPayload = (saved, reason, loggedInUser = {}) => {
   const missing = missingSavedColumns(saved);
   if (missing.length) throw new Error(`The saved line is missing ${missing.join(', ')}; nothing was billed.`);
   const persisted = savedTransactionToUpdateRequest(saved);
   // Minutes are never re-sent. The quantity re-sent is the persisted one, and
   // the database keeps the saved duration and its source when a Time line is
   // re-saved with no minutes and the same quantity (trigger
   // ds2_work_cost_snapshot; backend scenario-H5 "description-only edit").
   // Re-sending the stored duration would relabel it as "entered actual" and
   // would be refused for a line whose duration was estimated from a
   // quarter-hour quantity (1.25 h = 75 min rounds to 1.3 h, not 1.25 h).
   persisted.minutes = null;
   // Keep the total consistent with the persisted quantity and rate.
   if (saved.total_transaction === undefined) persisted.totalTransaction = priceTransaction(saved.transaction_type, saved.quantity, saved.unit_cost).toFixed(2);
   return {
      accountID: loggedInUser.accountID,
      loggedByUserID: loggedInUser.userID,
      ...persisted,
      transactionID: saved.transaction_id,
      // Explicit null (no business) stays null.
      entityId: saved.billing_entity_id,
      isTransactionBillable: true,
      billableOverrideReason: reason
   };
};

const RESPONSE_LISTS = ['transactionsList', 'accountRetainersList', 'accountJobsList', 'paymentsList'];

/** Applies the refreshed lists an update response carries, keeping anything it omits. */
export const withResponseLists = (customerData, response) => {
   const next = { ...customerData };
   for (const key of RESPONSE_LISTS) {
      if (response && response[key] !== undefined) next[key] = response[key];
   }
   return next;
};

/**
 * A functional update for the workspace setter: only the lists the response
 * actually returned are replaced, against the setter's CURRENT state. Never
 * pass a form's own `customerData` here: on the edit route that copy carries
 * lists scoped to one record (e.g. that record's jobs only).
 */
export const responseListsUpdate = response => current => withResponseLists(current, response);

export const announceTransactionsUpdated = () => {
   try {
      window.dispatchEvent(new CustomEvent('transactions:updated'));
   } catch (e) {
      // no-op if window not available
   }
};

/** An override error that also names the rules in the override's own response, when it carries any. */
const withBlockers = (message, blockedBy) => (Array.isArray(blockedBy) && blockedBy.length ? `${message} ${blockedByText(blockedBy)}` : message);

/**
 * "Not billable: …" plus, when a line was persisted, that it was saved as not
 * billable and, for admins, "Bill anyway…", which re-saves the SAME line
 * (transaction_id) through the update endpoint with a reason. It never creates
 * a second line and sends at most one override per blocked save.
 */
/**
 * `disabledReason` (optional) disables "Bill anyway…" and says why, e.g.
 * while the form's next save is pending.
 * `guard` (optional) is shared with the form's ordinary save so the two writes
 * to the same line can never overlap: `guard.acquire()` returns false while
 * another write is in flight; `guard.release()` ends the override.
 */
export default function BillableBlockedNotice({ blocked, disabledReason, onBilled, guard }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser || {};
   const admin = canBillAnyway(loggedInUser);
   const [open, setOpen] = useState(false);
   const [billed, setBilled] = useState(null);
   const inFlight = useRef(false);
   const done = useRef(null);

   if (!blocked) return null;
   const { saved: persisted } = blocked;
   const alreadyBilled = billed && billed.transactionId === persisted?.transaction_id;

   const confirm = async reason => {
      // The line this override acts on, fixed when it starts: the completion is
      // reported for this id even if the form has moved on to a newer line.
      const transactionId = blocked.saved.transaction_id;
      if (inFlight.current || done.current === transactionId) return;
      // The button is disabled for this too; this also covers a dialog that was already open.
      if (disabledReason) throw new Error(disabledReason);
      if (guard && !guard.acquire()) throw new Error('Another save of this line is in progress. Try again when it finishes.');
      inFlight.current = true;
      try {
         // Only a sparse saved row needs the extra round trip.
         const savedRow = missingSavedColumns(blocked.saved).length ? await resolveSavedRow(blocked, accountID, userID) : blocked.saved;
         const response = await putEditTransaction(billAnywayPayload(savedRow, reason, { accountID, userID }), accountID, userID);
         if (response?.status && response.status !== 200) throw new Error(withBlockers(response.message || 'The line was not billed.', response.billableBlockedBy));
         const saved = response?.changed?.transactions?.[0];
         if ((Array.isArray(response?.billableBlockedBy) && response.billableBlockedBy.length) || saved?.is_transaction_billable === false) {
            throw new Error(withBlockers('The server kept this line not billable.', response?.billableBlockedBy));
         }
         done.current = transactionId;
         setBilled({ transactionId });
         setOpen(false);
         // `onBilled(response, transactionId)`: callers must ignore a
         // completion whose id is not the line they currently show.
         if (onBilled) onBilled(response, transactionId);
      } catch (e) {
         throw new Error(withBlockers(e?.response?.data?.message || e?.message || 'Unable to bill this line. Please retry.', e?.response?.data?.billableBlockedBy));
      } finally {
         inFlight.current = false;
         if (guard) guard.release();
      }
   };

   if (alreadyBilled) return <Alert severity='success' sx={{ mt: 1 }}>Billed anyway. This line is now billable.</Alert>;

   return (
      <Alert severity='warning' sx={{ mt: 1, textAlign: 'left' }}>
         <Typography variant='body2'>{blockedByText(blocked.blockedBy)}</Typography>
         {persisted && <Typography variant='body2'>The line was saved as not billable.</Typography>}
         {persisted && admin && (
            <Box sx={{ mt: 1 }}>
               <Button size='small' variant='outlined' onClick={() => setOpen(true)} disabled={Boolean(disabledReason)}>Bill anyway…</Button>
               {disabledReason && <Typography variant='caption' component='div' sx={{ mt: 0.5 }}>{disabledReason}</Typography>}
            </Box>
         )}
         <ReasonDialog
            open={open}
            title='Bill this line anyway'
            description='The saved line will be billed even though a billing rule says it is not billable. Your reason is recorded in the audit history.'
            minLength={OVERRIDE_REASON_MIN}
            reasonLabel='Reason for billing anyway'
            confirmLabel='Bill anyway'
            onCancel={() => setOpen(false)}
            onConfirm={confirm}
         />
      </Alert>
   );
}
