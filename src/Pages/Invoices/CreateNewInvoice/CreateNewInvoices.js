import { FilterToolbar, PageHeader, StatTile, StatTileGroup, SummaryCard } from '../../../Components/Design';
import EntityPicker from '../../../Components/BillingEntities/EntityPicker';
import RecurringCharges from '../../RecurringCustomer/RecurringCharges';
import { recurringCall, recurringError } from '../../../Services/ApiCalls/RecurringCalls';
import React, { useState, useEffect, useContext, useRef, useMemo, useCallback } from 'react';
import { Divider, Paper, Stack, Typography, TextField, Box, Button, Alert, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from '@mui/material';
import LinearProgress from '@mui/material/LinearProgress';
import CreateInvoiceGrid from '../InvoiceGrids/CreateInvoiceGrid';
import { checksByClient, isBalanceEnvelope, pendingCheckRows, scopedGrid, withChecks } from '../InvoiceGrids/balanceRows';
import { getOutstandingBalanceList, getPreBillChecks, fetchFileDownload } from '../../../Services/ApiCalls/FetchCalls';
import CreateInvoiceCheckBoxes from './SubComponents/CreateInvoiceCheckBoxes';
import { postInvoiceCreation } from '../../../Services/ApiCalls/PostCalls';
import { createStatementDrafts, listStatementDrafts } from '../../../Services/ApiCalls/StatementDraftCalls';
import { context } from '../../../App';
import { checksCount, clientName, defaultWorkThrough, invoiceSelectionSummary, isValidWorkThrough, longDate, phoenixToday, selectedInvoiceTotal } from './billingPeriod';
import ChecksConfirmDialog, { FlaggedClientList, UnavailableChecksAck, checksQuestion } from './SubComponents/ChecksConfirmDialog';
import DraftsPanel, { isDefinitiveRefusal, isOpenDraft } from './SubComponents/DraftsPanel';

const initialState = {
   invoicesToCreate: [],
   invoiceCreationSettings: { isFinalized: false, isRoughDraft: false, isCsvOnly: true, globalInvoiceNote: '', allowSameDayRebill: false }
};

// Balances are only valid for the business AND work-through date they were
// loaded for; every response is stored under this key and shown (and billable)
// only while it matches the current selection.
const balanceKey = (entityId, through) => (entityId && through ? `${entityId}|${through}` : null);
const EMPTY_BALANCES = { key: null, entityId: null, data: null, error: null };
// Selection errors; choosing rows or an output clears the matching one.
const SELECT_INVOICES = 'Select at least one invoice.';
const SELECT_OUTPUT = 'Select an output: finalized invoices, rough draft PDFs or CSV only.';
// Most rows one pre-bill checks request may carry.
const CHECKS_BATCH = 500;
// A pending row whose answer will not come keeps what the grid itself showed.
const unavailableChecks = row => ({ ...row.checks, status: 'unavailable' });
// No further answers are coming for the stored grid: nothing stays pending.
const abandonPendingChecks = balances => {
   const grid = scopedGrid(balances.data?.outstandingBalanceList?.activeOutstandingBalancesData, balances.entityId);
   const unanswered = pendingCheckRows(grid).filter(row => !balances.checks?.[row.key]);
   if (!unanswered.length) return balances;
   return { ...balances, checks: { ...balances.checks, ...Object.fromEntries(unanswered.map(row => [row.key, unavailableChecks(row)])) } };
};

// customerData (the prop) is intentionally not read — the invoicesList
// update below always applies on top of the LATEST context via the
// functional setCustomerData(prev => ...) form, never a value closed over
// from this render.
export default function CreateNewInvoices({ setCustomerData }) {
   const [entityId,setEntityId]=useState(null);
   // An inactive business takes no new billing; its open drafts can still be
   // reviewed and discarded.
   const [inactive,setInactive]=useState(false);
   // The selected business's name, so the finalize confirmation says which business it bills for.
   const [entityName,setEntityName]=useState('');
   const handleSelectedEntity=useCallback(entity=>setEntityName(entity?.name || ''),[]);
   const [recurring,setRecurring]=useState(null),[preparing,setPreparing]=useState(false),[reloadRevision,setReloadRevision]=useState(0);
   const inFlight=useRef(false);
   const prepareCount=useRef(0);
   const [postStatus, setPostStatus] = useState(null);
   const [selectedRowsToInvoice, setSelectedRowsToInvoice] = useState(initialState);
   // { key, entityId, data, error, loadId, checks } — the last balance response
   // for one business + date, and the pre-bill check answers received for it.
   const [balances, setBalances] = useState(EMPTY_BALANCES);
   const [loadingKey, setLoadingKey] = useState(null);
   const loadSeq = useRef(0);
   const latestLoad = useRef({});
   // The checks still to be read for the grid on screen.
   const checksJob = useRef(null);
   // Selections (business|date) whose grid was refused and not yet replaced.
   const rejectedKeys = useRef(new Set());
   // Leaving the page makes every pending load and check answer stale.
   useEffect(() => () => { latestLoad.current = {}; }, []);
   const [submitError, setSubmitError] = useState(null);
   // Focus moves to the result Alert when a submit answers, so keyboard and screen reader users land on it.
   const resultAlertRef = useRef(null);
   // Counted once per completed submission, so a new result takes focus even while an earlier one (a preview, an error) is still open.
   const [completedSubmissions, setCompletedSubmissions] = useState(0);
   useEffect(() => { if (completedSubmissions) resultAlertRef.current?.focus(); }, [completedSubmissions]);
   const [isLoading, setIsLoading] = useState(false);
   const [openDialog, setOpenDialog] = useState(false);
   const [finalizeRows, setFinalizeRows] = useState([]);
   // A new revision clears the checked rows. Ordinary refreshes reconcile them by client ID.
   const [batchRevision, setBatchRevision] = useState(0);
   // Customers whose statement the last batch actually created: the grid drops
   // ONLY their per-row drafts (note, show-write-offs) and keeps the drafts of
   // customers the backend skipped, so a retry never loses unsaved instructions.
   const [completedCustomerIds, setCompletedCustomerIds] = useState([]);
   // Work-through date: the field value, and the last valid value actually used
   // for the list, preview, CSV, finalize and drafts.
   const [workThroughInput, setWorkThroughInput] = useState(() => defaultWorkThrough());
   const [workThroughDate, setWorkThroughDate] = useState(() => defaultWorkThrough());
   const workThroughRef = useRef(workThroughDate);
   workThroughRef.current = workThroughDate;
   const currentKey = balanceKey(entityId, workThroughDate);
   const currentKeyRef = useRef(currentKey);
   currentKeyRef.current = currentKey;
   const entityRef = useRef(entityId);
   entityRef.current = entityId;
   // Statement drafts by draftId, each carrying its business (entityId). The
   // server's per-business open-drafts list is the source of truth: it replaces
   // that business's entries on every load. Only the current business's drafts
   // are shown, so a late response can never surface on another business's
   // screen.
   const [drafts, setDrafts] = useState({});
   // entityId -> why its open-drafts list failed to load ('' when it loaded).
   const [draftErrors, setDraftErrors] = useState({});
   const draftSeq = useRef({});
   const [preparingDrafts, setPreparingDrafts] = useState(false);
   const [draftsBusy, setDraftsBusy] = useState(false);
   const [draftNotice, setDraftNotice] = useState(null);
   const [checksDialog, setChecksDialog] = useState(false);
   // The finalize confirmation's "checks were unavailable" acknowledgement.
   const [ackUnavailable, setAckUnavailable] = useState(false);
   // Set when Finalize or CSV was refused for pending checks; the message itself is derived (pendingChecksMessage).
   const [checksRefused, setChecksRefused] = useState(false);

   const {
      loggedInUser: { accountID, userID, token, accessLevel }
   } = useContext(context);
   const isAdmin = ['admin', 'super admin'].includes(String(accessLevel || '').toLowerCase());
   const today = phoenixToday();
   const workThroughValid = isValidWorkThrough(workThroughInput, today);

   const { invoicesToCreate, invoiceCreationSettings } = selectedRowsToInvoice;
   const { isFinalized, isRoughDraft, isCsvOnly, globalInvoiceNote, allowSameDayRebill } = invoiceCreationSettings;
   // Enables the "Allow same-day re-bill" checkbox — it must stay a no-op
   // (and disabled) unless the selection actually contains a row the backend
   // would otherwise skip for already being billed today.
   const hasBilledTodaySelected = invoicesToCreate.some(row => row?.billed_today);
   const flaggedSelected = invoicesToCreate.filter(row => checksCount(row) > 0);
   // A row whose checks are still loading (or could not be read) has not been
   // cleared: pending blocks a finalize, unavailable needs an explicit OK.
   const pendingSelected = invoicesToCreate.filter(row => row.checks?.status === 'pending');
   const unavailableSelected = invoicesToCreate.filter(row => row.checks?.status === 'unavailable');

   // Only the response for the CURRENT business + date is shown or billable.
   const shownBalances = balances.key !== null && balances.key === currentKey ? balances : EMPTY_BALANCES;
   const outstandingBalanceData = shownBalances.data;
   const balanceError = shownBalances.error;
   const loadingList = currentKey !== null && loadingKey === currentKey;
   // A rejected grid (its billing date changed) stays on screen while it is
   // loaded again, but nothing may be billed from it.
   const balancesReady = Boolean(outstandingBalanceData) && !balanceError && !loadingList && !shownBalances.rejected;
   // Rows are scoped to the business the list was loaded for (the list groups
   // balances by business + client) before `checks` is merged in; the grid,
   // drafts panel and confirm dialogs all read these same rows.
   const activeData = outstandingBalanceData?.outstandingBalanceList?.activeOutstandingBalancesData;
   const scopedEntity = shownBalances.entityId;
   const checkAnswers = shownBalances.checks;
   const loadedGrid = useMemo(() => scopedGrid(activeData, scopedEntity), [activeData, scopedEntity]);
   const enrichedGrid = useMemo(() => withChecks(loadedGrid, checkAnswers), [loadedGrid, checkAnswers]);
   const gridRows = enrichedGrid?.rows;
   // Names of clients seen for each business, so a draft keeps its client's
   // name when the cutoff on screen no longer lists that client. Names only:
   // checks always come from a current list.
   const knownClients = useRef(new Map());
   // Only when the rows change, not on every render of the page.
   useMemo(() => {
      for (const row of gridRows || []) {
         knownClients.current.set(`${scopedEntity}|${row.customer_id}`, { customer_id: row.customer_id, display_name: row.display_name, business_name: row.business_name, customer_name: row.customer_name });
      }
   }, [gridRows, scopedEntity]);
   const clientFor = customerId => (gridRows || []).find(row => String(row.customer_id) === String(customerId))
      || knownClients.current.get(`${entityId}|${customerId}`);
   const shownDrafts = Object.values(drafts).filter(d => entityId && Number(d.entityId) === Number(entityId));
   // The grid's "Waiting for approval" label comes from the same open-drafts
   // list as the panel, not from the balance rows.
   const waitingCustomerIds = shownDrafts.filter(isOpenDraft).map(d => d.customerId);

   // Reads one grid load's pending pre-bill checks in batches, filling the grid
   // as each answers. Nothing waits on this. Once a newer load is requested, or
   // the selection moves on, an answer changes nothing.
   const loadChecks = async job => {
      const current = () => latestLoad.current[job.key] === job.loadId && currentKeyRef.current === job.key;
      while (job.waiting.length && current()) {
         const batch = job.waiting.slice(0, CHECKS_BATCH);
         // Without the grid's billing date no request can be made.
         const answer = job.billingDate
            ? await getPreBillChecks(accountID, userID, token, { pairs: batch, billingDate: job.billingDate, workThroughDate: job.through })
            : null;
         if (!current()) return;
         if (answer?.status === 409 && answer?.code === 'BILLING_DATE_CHANGED') {
            rejectGrid(job);
            return;
         }
         job.waiting = job.waiting.slice(batch.length);
         const answers = Object.fromEntries(batch.map(row => [row.key, answer?.checksByRow?.[row.key] || unavailableChecks(row)]));
         setBalances(prev => (prev.loadId === job.loadId ? { ...prev, checks: { ...prev.checks, ...answers } } : prev));
      }
   };

   // Unchecks every row; typed notes stay.
   const clearGridSelection = () => {
      setSelectedRowsToInvoice(prev => ({ ...prev, invoicesToCreate: [] }));
      setCompletedCustomerIds([]);
      setBatchRevision(n => n + 1);
   };

   // The billing day changed under the grid on screen: close any unsubmitted
   // confirmation, drop the selection (typed notes stay) and load the whole
   // grid again. If a billing date already refused in this chain of reloads is
   // refused again, stop retrying and clear the grid; Refresh billing starts
   // over.
   const rejectGrid = job => {
      checksJob.current = null;
      if (!inFlight.current) setOpenDialog(false);
      setChecksDialog(false);
      clearGridSelection();
      rejectedKeys.current.add(job.key);
      if (job.rejectedDates.includes(job.billingDate)) {
         setBalances(prev => (prev.loadId === job.loadId ? { key: job.key, entityId: job.entityId, data: null, error: 'the billing date changed again', loadId: job.loadId } : prev));
         return;
      }
      setBalances(prev => (prev.loadId === job.loadId ? { ...prev, rejected: true } : prev));
      setSubmitError('The billing date changed, so the balances must be loaded again. Review them and select invoices again.');
      loadBalances(job.entityId, job.through, { rejectedDates: [...job.rejectedDates, job.billingDate] });
   };

   // Loads balances for one business + date. Responses superseded by a newer
   // request for the same key, or arriving after the selection moved on, are
   // ignored. keepOnFailure keeps the on-screen data after a commit (the
   // caller warns) unless that data was rejected. An ordinary same-key failure
   // hides the grid and blocks billing until a retry, preserving per-row drafts.
   // Pre-bill checks follow separately (loadChecks). rejectedDates lists the
   // billing dates already refused when this load replaces a rejected grid.
   const loadBalances = async (forEntity, through, { keepOnFailure = false, rejectedDates = [] } = {}) => {
      const key = balanceKey(forEntity, through);
      const seq = ++loadSeq.current;
      latestLoad.current[key] = seq;
      setLoadingKey(key);
      let list;
      try {
         list = await getOutstandingBalanceList(accountID, userID, token, forEntity, through, { deferChecks: true });
      } catch (error) {
         list = { message: error?.message };
      }
      if (latestLoad.current[key] !== seq || currentKeyRef.current !== key) return { state: 'stale' };
      setLoadingKey(null);
      // A 200 without grid rows and columns is as unusable as a failure.
      if (!isBalanceEnvelope(list)) {
         const message = list?.status === 200 ? 'the server returned an incomplete balance list' : list?.message || 'request failed';
         const kept = keepOnFailure && checksJob.current?.key === key ? { ...checksJob.current, loadId: seq } : null;
         checksJob.current = kept;
         setBalances(prev => {
            if (prev.key === key && prev.data && !prev.rejected) {
               return { ...prev, loadId: seq, error: keepOnFailure ? prev.error : message };
            }
            return { key, entityId: forEntity, data: null, error: message };
         });
         // The grid that stays on screen still needs its remaining checks.
         if (kept) loadChecks(kept);
         return { state: 'failed', message };
      }
      setBalances({ key, entityId: forEntity, data: list, error: null, loadId: seq, checks: {} });
      // Rows picked while a refused grid was still on screen never carry into
      // its replacement: totals may differ.
      if (rejectedKeys.current.delete(key)) clearGridSelection();
      const grid = scopedGrid(list.outstandingBalanceList.activeOutstandingBalancesData, forEntity);
      checksJob.current = { key, entityId: forEntity, through, loadId: seq, billingDate: list.billingDate, waiting: pendingCheckRows(grid), rejectedDates };
      loadChecks(checksJob.current);
      return { state: 'ok' };
   };

   useEffect(() => {
      if (!entityId) return undefined;
      // Preparing (again) supersedes the grid on screen from this moment: its
      // pending load and checks answers change nothing.
      latestLoad.current = {};
      checksJob.current = null;
      setLoadingKey(null);
      // Nothing is prepared (so no balances load) for an inactive business.
      if (inactive) { setPreparing(false);setRecurring(null);setSubmitError(null); return undefined; }
      let live = true;
      setPreparing(true);setRecurring(null);setSubmitError(null);
      recurringCall('/prepare','post',{entityId},crypto.randomUUID())
         .then(prepared => {
            if (!live) return;
            prepareCount.current += 1;
            setRecurring({ ...prepared, entityId, prepareId: prepareCount.current });
            // The grid includes the charges just generated, so it is asked for as
            // soon as preparation succeeds, not after the panel has rendered. The
            // date-change effect below covers later dates.
            loadBalances(entityId, workThroughRef.current);
         })
         // A failed preparation loads no new grid, so the old one stops "checking".
         .catch(error => { if (live) { setSubmitError(recurringError(error)); setBalances(abandonPendingChecks); } })
         .finally(() => { if (live) setPreparing(false); });
      return () => { live = false; };
      // loadBalances is recreated every render; preparation must rerun only for these inputs.
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [entityId,inactive,accountID,userID,token,reloadRevision]);

   // Balances load right after recurring preparation succeeds (in its callback
   // above, once per preparation), and again here whenever the work-through date
   // changes for a business that is already prepared (also while a load is
   // pending). While a business is still preparing, the callback uses the date
   // current at that moment.
   const preparedFor = recurring?.entityId ?? null;
   const preparedRef = useRef(preparedFor);
   preparedRef.current = preparedFor;
   useEffect(() => {
      if (!entityId || preparedRef.current !== entityId) return;
      loadBalances(entityId, workThroughDate);
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [workThroughDate]);

   // A different business or date means different eligibility and totals:
   // drop the selection (and the grid's checked rows).
   useEffect(() => {
      setSelectedRowsToInvoice(prev => (prev.invoicesToCreate.length ? { ...prev, invoicesToCreate: [] } : prev));
      setCompletedCustomerIds([]);
      setBatchRevision(n => n + 1);
   }, [currentKey]);

   // Loads one business's open drafts. The server list replaces everything
   // cached for that business: a draft no longer listed is closed. A failed
   // load keeps the cache and says so. Resolves true only when the list was
   // applied.
   const reloadDrafts = async forEntity => {
      if (!forEntity) return false;
      const seq = (draftSeq.current[forEntity] || 0) + 1;
      draftSeq.current[forEntity] = seq;
      let list, failure = '';
      try {
         list = await listStatementDrafts(accountID, userID, forEntity);
      } catch (error) {
         failure = error?.message || 'request failed';
      }
      if (draftSeq.current[forEntity] !== seq) return false;
      setDraftErrors(prev => ({ ...prev, [forEntity]: failure }));
      if (failure) return false;
      setDrafts(prev => ({
         ...Object.fromEntries(Object.entries(prev).filter(([, d]) => Number(d.entityId) !== Number(forEntity))),
         ...Object.fromEntries(list.map(d => [d.draftId, { ...d, entityId: d.entityId ?? forEntity }]))
      }));
      return true;
   };

   useEffect(() => {
      if (entityId) reloadDrafts(entityId);
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [entityId, accountID, userID, reloadRevision]);

   // Checks for drafts about to be sent, read fresh for each draft's own
   // business and stored work-through date (not the cutoff on screen). A draft
   // whose client is missing from that list, or whose list failed, stays
   // unknown.
   const resolveSendChecks = async list => {
      const groups = new Map();
      for (const d of list) {
         if (!d.entityId || !d.workThroughDate) continue;
         const key = `${d.entityId}|${d.workThroughDate}`;
         groups.set(key, [...(groups.get(key) || []), d]);
      }
      const resolved = new Map();
      for (const group of groups.values()) {
         const { entityId: forEntity, workThroughDate: through } = group[0];
         let response;
         try {
            response = await getOutstandingBalanceList(accountID, userID, token, forEntity, through);
         } catch (error) {
            continue;
         }
         if (!isBalanceEnvelope(response)) continue;
         const byClient = checksByClient(response, forEntity);
         for (const d of group) if (byClient.has(String(d.customerId))) resolved.set(d.draftId, byClient.get(String(d.customerId)));
      }
      return resolved;
   };

   // Balances are read only for a business whose recurring charges are prepared;
   // otherwise the load that follows preparation covers it.
   const reloadBalancesIfPrepared = (forEntity, through) => (preparedRef.current === forEntity
      ? loadBalances(forEntity, through, { keepOnFailure: true })
      : Promise.resolve({ state: 'skipped' }));

   // Re-reads one business's drafts, and the balances whose checks they affect.
   const refreshDraftsFor = async (forEntity, through) => {
      const authoritative = await reloadDrafts(forEntity);
      const outcome = await reloadBalancesIfPrepared(forEntity, through);
      return { authoritative, balances: outcome.state };
   };

   const handleWorkThroughChange = value => {
      setWorkThroughInput(value);
      if (isValidWorkThrough(value, phoenixToday())) setWorkThroughDate(value);
   };

   // Shared readiness checks for finalize / preview / CSV and Prepare for approval.
   const blockingError = () => {
      if(inactive) return 'This business is inactive, so new billing is off.';
      if(preparing || !recurring || loadingList) return 'Wait for recurring charges to finish preparing, then review the balances.';
      if(recurring.catchUpRequired) return 'Review recurring catch-up before creating invoices for this business.';
      if (!entityId) return 'Choose a billing business.';
      if (!workThroughValid) return `Choose a work-through date on or before today (${longDate(today)}).`;
      if (!balancesReady) return balanceError
         ? `Balances for work through ${longDate(workThroughDate)} did not load. Use Refresh billing.`
         : `Wait for the balances for work through ${longDate(workThroughDate)} to load.`;
      if (invoicesToCreate.length === 0) return SELECT_INVOICES;
      return null;
   };

   // Finalizing locks statements and a CSV is posted without the server blocking
   // on checks, so both wait for every selected client's checks: a row that turns
   // out unavailable must still reach its acknowledgement.
   const finalizeBlockingError = () => ((isFinalized || isCsvOnly) && pendingSelected.length
      ? `Checks are still loading for ${pendingSelected.length} client${pendingSelected.length === 1 ? '' : 's'}. Wait for them to finish, then ${isFinalized ? 'finalize' : 'create the CSV'}.`
      : null);
   // Shown after a refused attempt, from the rows selected now: it goes away once no selected row is pending.
   const pendingChecksMessage = checksRefused ? finalizeBlockingError() : null;
   // The flag is set by a refused attempt (not derivable from the rows alone), so it is cleared here, only when it is set.
   const checksBlocked = Boolean(finalizeBlockingError());
   useEffect(() => {
      if (checksRefused && !checksBlocked) setChecksRefused(false);
   }, [checksRefused, checksBlocked]);

   const handleSubmit = () => {
      setChecksRefused(false);
      const blocked = blockingError();
      if (blocked) {setSubmitError(blocked);return;}

      if (!isFinalized && !isRoughDraft && !isCsvOnly) {
         setSubmitError(SELECT_OUTPUT);
         return;
      }

      if (finalizeBlockingError()) {setSubmitError(null);setChecksRefused(true);return;}

      if (isFinalized) {
         setFinalizeRows(invoicesToCreate);
         setAckUnavailable(false);
         setOpenDialog(true);
         return;
      }

      // Pre-bill checks warn (the server does not block) before a CSV; so do
      // checks that could not be read.
      if (isCsvOnly && (flaggedSelected.length || unavailableSelected.length)) {
         setChecksDialog(true);
         return;
      }

      submitInvoice();
   };

   const prepareDrafts = async () => {
      const blocked = blockingError();
      if (blocked) {setSubmitError(blocked);return;}
      setSubmitError(null);
      setDraftNotice(null);
      setPreparingDrafts(true);
      const forEntity = entityId, through = workThroughDate;
      const named = id => clientName(clientFor(id) || { customerId: id });
      try {
         const created = await createStatementDrafts(accountID, userID, {
            entityId: forEntity,
            workThroughDate: through,
            customerIds: invoicesToCreate.map(row => Number(row.customer_id))
         });
         // Stored under the business they were prepared for, whatever is on screen now.
         setDrafts(prev => ({ ...prev, ...Object.fromEntries(created.map(d => [d.draftId, { ...d, entityId: d.entityId ?? forEntity }])) }));
         if (entityRef.current === forEntity) {
            setDraftNotice({ severity: 'success', message: `Prepared ${created.length} draft${created.length === 1 ? '' : 's'} for approval, work through ${longDate(through)}. Nothing was sent.` });
            setSelectedRowsToInvoice(prev => ({ ...prev, invoicesToCreate: [] }));
            setCompletedCustomerIds([]);
            setBatchRevision(n => n + 1);
         }
         // The prepared clients now carry an open draft: re-read the drafts and
         // the balances so the checks and status on screen are current.
         const refreshed = await refreshDraftsFor(forEntity, through);
         if (refreshed.balances === 'failed' && entityRef.current === forEntity) {
            setDraftNotice(prev => ({ ...prev, severity: 'warning', message: `${prev?.message || ''} The balances did not refresh; use Refresh billing before sending.`.trim() }));
         }
      } catch (error) {
         if (isDefinitiveRefusal(error)) {
            if (entityRef.current === forEntity) {
               const names = (error.customerIds || []).map(named);
               setDraftNotice({ severity: 'error', message: `${error.message}${names.length ? ` (${names.join(', ')})` : ''} Nothing was saved.` });
            }
            // A conflict means the server holds something this screen may not
            // show, e.g. a draft another session just prepared. Re-read; the
            // refusal message stays.
            if (error.status === 409) await refreshDraftsFor(forEntity, through);
            return;
         }
         // No answer or a server error: drafts may have been saved. Re-read
         // before suggesting a retry (a blind retry would get a 409).
         const { authoritative } = await refreshDraftsFor(forEntity, through);
         if (entityRef.current !== forEntity) return;
         setDraftNotice({ severity: 'warning', message: `Preparing drafts could not be confirmed (${error.message}). Some drafts may have been saved. ${authoritative
            ? 'The drafts list was refreshed; check it before trying again.'
            : 'The drafts list did not refresh; use Refresh billing and check it before trying again.'}` });
      } finally {
         setPreparingDrafts(false);
      }
   };

   // After drafts were sent: refresh the business they belong to (a no-op if
   // the screen has moved on — the next load reads fresh balances anyway).
   const refreshBalances = async forEntity => {
      await reloadDrafts(forEntity);
      const outcome = await reloadBalancesIfPrepared(forEntity, workThroughRef.current);
      if (outcome.state === 'failed') throw new Error('Drafts were sent, but the balances did not refresh. Use Refresh billing.');
      if (outcome.state === 'ok') {
         setSelectedRowsToInvoice(prev => ({ ...prev, invoicesToCreate: [] }));
         setCompletedCustomerIds([]);
         setBatchRevision(n => n + 1);
      }
   };

   const submitInvoice = async () => {
      if(inFlight.current)return;
      // A confirmation can outlive the balances it was opened for.
      const blocked = blockingError();
      if (blocked || finalizeBlockingError()) {
         setOpenDialog(false);setChecksDialog(false);
         if (blocked) setSubmitError(blocked);
         else {setSubmitError(null);setChecksRefused(true);}
         return;
      }
      inFlight.current=true;
      if (isFinalized) setFinalizeRows(invoicesToCreate);
      setIsLoading(true);
      setSubmitError(null);
      setChecksDialog(false);
      const forEntity = entityId, through = workThroughDate;

      // Every exit path below — non-200 status, a failed file download, or a
      // thrown request error — used to leave isLoading stuck true forever
      // because setIsLoading(false) only ran at the very end of the success
      // path. try/finally guarantees it always clears.
      try {
         let postedItem;
         try {
            postedItem = await postInvoiceCreation({...selectedRowsToInvoice,invoiceCreationSettings:{...selectedRowsToInvoice.invoiceCreationSettings,entityId:forEntity,workThroughDate:through}}, accountID, userID);
         } finally {
            setOpenDialog(false);
         }

         setPostStatus(postedItem);

         if (postedItem.status !== 200) return;

         // The commit (finalize/rough-draft/CSV creation itself) already
         // happened server-side by this point — status 200 means it's real,
         // regardless of what happens next. A failed download or balance
         // refresh must never make a committed batch look like it didn't
         // happen: that risks a re-submit issuing a duplicate statement
         // (especially dangerous with same-day rebill enabled), and it hides
         // exactly the skipped-customer/invoice-number detail an accountant
         // needs to reconcile the batch or retry only what's missing.
         // A rough draft or CSV is a review step before finalizing: the selection,
         // notes and output options stay for the next run.
         const isReviewRun = !isFinalized && (isRoughDraft || isCsvOnly);
         if (!isReviewRun) {
            setSelectedRowsToInvoice(initialState);
            // Tell the grid which customers were actually invoiced (submitted minus
            // skipped) and bump batchRevision: it clears its selection so checked rows
            // always match what was submitted, but keeps skipped customers' drafts.
            const skippedIds = new Set((postedItem.skippedCustomers || []).map(row => Number(row.customer_id)));
            setCompletedCustomerIds((selectedRowsToInvoice.invoicesToCreate || []).filter(row => !skippedIds.has(Number(row.customer_id))).map(row => row.customer_id));
            setBatchRevision(revision => revision + 1);
         }
         if (postedItem.invoicesList) setCustomerData(prev => ({ ...prev, invoicesList: postedItem.invoicesList }));

         const warnings = [...(postedItem.warnings || [])];

         if (postedItem.fileLocation) {
            try {
               const downloadedPdfFile = await fetchFileDownload(postedItem.fileLocation, 'zipped_files.zip', accountID, userID);
               if (downloadedPdfFile.status !== 200) {
                  throw new Error(downloadedPdfFile.message || 'File download failure');
               }
            } catch (error) {
               warnings.push(`Invoices were created successfully, but the download failed: ${error?.message || 'File download failure'}. Retrieve the file from Invoices.`);
            }
         }

         // Refresh the outstanding balance data — even when the download
         // failed above, the billing itself still committed and the
         // on-screen balances need to reflect that.
         try {
            // getOutstandingBalanceList swallows an HTTP/network failure and
            // resolves with [] rather than rejecting (see FetchCalls.js).
            // Require an actual 200 before replacing what's on screen; on any
            // other shape, keep the last-known-good balance data for this
            // business + date and only add a warning.
            const outcome = await loadBalances(forEntity, through, { keepOnFailure: true });
            if (outcome.state === 'failed') throw new Error(outcome.message || 'Balance refresh failed');
            const refreshed = await recurringCall(`/due?entityId=${forEntity}`);
            setRecurring(previous => ({ ...previous, ...refreshed }));
         } catch (error) {
            warnings.push(`Invoices were created successfully; refresh the page to see updated balances: ${error?.message || 'Balance refresh failed'}.`);
         }

         // No auto-clear: a same-day-rebill or all-skipped batch's warning/skip
         // detail (who got skipped, why, and their existing invoice number) has
         // to stay on screen until the user has actually read it and dismissed
         // it themselves — 2 seconds was not enough to reconcile a batch or to
         // read with assistive technology.
         setPostStatus({ ...postedItem, warnings, workThroughDate: through });
      } catch (error) {
         setPostStatus({
            status: 500,
            message: error?.response?.data?.message || error?.message || 'An error occurred while creating invoices.'
         });
      } finally {
         inFlight.current=false;
         setIsLoading(false);
         setCompletedSubmissions(count => count + 1);
      }
   };

   const handleSelectedRowsChange = selectedRows => {
      // The grid reports its selection after every render of its rows, usually still empty: that
      // must not render the whole page again when the balances have just arrived.
      setSelectedRowsToInvoice(prev => (!prev.invoicesToCreate.length && !selectedRows.length ? prev : { ...prev, invoicesToCreate: selectedRows }));
      if (submitError === SELECT_INVOICES) setSubmitError(null);
   };

   const handleCreationSettings = (propertyName, propertyValue) => {
      if (submitError === SELECT_OUTPUT) setSubmitError(null);
      setSelectedRowsToInvoice(prev => ({
         ...prev,
         invoiceCreationSettings: { ...prev.invoiceCreationSettings, [propertyName]: propertyValue }
      }));
   };

   const handleCloseDialog = () => setOpenDialog(false);
   // Once submitted, the dialog keeps describing that request even if checks invalidate the grid.
   const confirmationRows = openDialog && !isLoading ? invoicesToCreate : finalizeRows;
   const finalizeCount = `${confirmationRows.length} invoice${confirmationRows.length === 1 ? '' : 's'}`;

   // Summary tiles: read-only figures from state already on this page. A figure
   // that is not known shows as a dash, never as zero.
   const gridShown = !inactive && !balanceError && Boolean(outstandingBalanceData);
   // Individual checks; the confirmation dialogs count flagged clients.
   const selectedChecks = flaggedSelected.reduce((sum, row) => sum + checksCount(row), 0);
   const checksPending = pendingSelected.length > 0;
   const checksUnavailable = unavailableSelected.length > 0;
   // '' once this business's drafts list has loaded, undefined before that.
   const draftFailure = draftErrors[entityId];
   const openDraftsKnown = Boolean(entityId) && (draftFailure === '' || waitingCustomerIds.length > 0);
   // Name the action after the output the checkboxes select; with none selected, the click reports the selection error.
   const createLabel = isFinalized
      ? 'Finalize invoices'
      : isCsvOnly && isRoughDraft
         ? 'Create CSV and draft PDFs'
         : isCsvOnly
            ? 'Create CSV'
            : isRoughDraft
               ? 'Create draft PDFs'
               : 'Create invoices';

   return (
      <>
         <Stack spacing={3}>
            <PageHeader
               title='Create invoices'
               businessPicker={<EntityPicker allowInactive value={entityId} onSelectedEntity={handleSelectedEntity}disabled={isLoading || preparingDrafts || draftsBusy} onChange={(value,entity)=>{entityRef.current=value;setEntityId(value);setInactive(entity?.active===false);setSelectedRowsToInvoice(initialState);setDraftNotice(null);setSubmitError(null);setBatchRevision(n=>n+1);}} />}
            />

            <StatTileGroup>
               <StatTile
                  hero
                  title='Selected total'
                  value={gridShown ? selectedInvoiceTotal(invoicesToCreate) : '—'}
                  note='Across selected clients'
                  explanation='Sum of Invoice total over the selected rows; a selected credit balance reduces it.'
               />
               <StatTile
                  title='Clients selected'
                  value={gridShown ? invoicesToCreate.length : '—'}
                  note='In the balance list'
                  explanation='Rows selected in the balance list for this business and work-through date.'
               />
               <StatTile
                  title='Flagged checks'
                  value={gridShown ? selectedChecks : '—'}
                  note={checksPending ? 'Checks still loading' : checksUnavailable ? 'Some checks unavailable' : 'On selected clients'}
                  explanation='Pre-bill checks added up across the selected clients; one client can have several.'
               />
               <StatTile
                  title='Open drafts'
                  value={openDraftsKnown ? waitingCustomerIds.length : '—'}
                  note={draftFailure ? 'May be out of date' : 'Not yet sent'}
                  explanation='Statement drafts for this business that are prepared or approved, and neither sent nor discarded.'
               />
            </StatTileGroup>

            <Paper variant='outlined' sx={{ borderRadius: 2 }}>
               <FilterToolbar>
                  <TextField
                     type='date'
                     variant='outlined'
                     size='small'
                     label='Work through'
                     id='work-through-date'
                     sx={{ width: 200 }}
                     value={workThroughInput}
                     onChange={e => handleWorkThroughChange(e.target.value)}
                     disabled={isLoading || preparingDrafts || inactive}
                     error={!workThroughValid}
                     InputLabelProps={{ shrink: true }}
                     inputProps={{ max: today, 'aria-describedby': 'work-through-help' }}
                  />
                  <Button variant='outlined' disabled={isLoading || preparing || !entityId} onClick={() => {
                     if (shownBalances.rejected) clearGridSelection();
                     setSelectedRowsToInvoice(prev => ({ ...prev, invoiceCreationSettings: initialState.invoiceCreationSettings }));
                     setReloadRevision(n => n + 1);
                  }}>Refresh billing</Button>
                  <Typography id='work-through-help' variant='caption' color={workThroughValid ? 'text.secondary' : 'error'} sx={{ flex: '1 1 260px' }}>
                     {workThroughValid
                        ? 'Only unbilled work dated on or before the Work through date is billed, except generated recurring charges, which are included if dated on or before today. Other later work waits for the next statement.'
                        : `Choose a date on or before today (${longDate(today)}).`}
                  </Typography>
               </FilterToolbar>
            </Paper>

            {inactive && <Alert severity='info'>This business is inactive, so new billing is off. Its open statement drafts can still be reviewed and discarded.</Alert>}

            {preparing && <LinearProgress aria-label='Preparing recurring charges' />}
            {recurring?.skippedPlans?.length > 0 && (
               <Alert severity='warning'>
                  Skipped {recurring.skippedPlans.length} recurring plan{recurring.skippedPlans.length === 1 ? '' : 's'}:
                  <Box component='ul' sx={{ margin: '4px 0 0', paddingLeft: '20px' }}>
                     {recurring.skippedPlans.map(skipped => (
                        <li key={skipped.planId}>{skipped.notice}</li>
                     ))}
                  </Box>
               </Alert>
            )}
            {recurring && <RecurringCharges plans={recurring.plans || []} disabled={isLoading || preparing} onChanged={()=>{setSelectedRowsToInvoice(initialState);setBatchRevision(n=>n+1);setReloadRevision(n=>n+1);}} />}
            <SummaryCard label='Invoice actions' sx={{ mb: 0 }}>
               <CreateInvoiceCheckBoxes
                  invoiceCreationSettings={invoiceCreationSettings}
                  setInvoiceCreationSettings={handleCreationSettings}
                  hasBilledTodaySelected={hasBilledTodaySelected}
               />

               <TextField
                  variant='outlined'
                  size='small'
                  fullWidth
                  label='(Optional) add note to appear on all invoices'
                  value={globalInvoiceNote}
                  onChange={e => handleCreationSettings('globalInvoiceNote', e.target.value)}
               />

               <Box display='flex' justifyContent='flex-end' flexWrap='wrap' gap={2}>
                  <Button variant='outlined' onClick={prepareDrafts} disabled={isLoading || preparing || preparingDrafts || inactive}>
                     Prepare for approval
                  </Button>
                  <Button variant='contained' onClick={handleSubmit} disabled={isLoading || preparing || preparingDrafts || inactive || loadingList}>
                     {createLabel}
                  </Button>
               </Box>
               {draftNotice && (
                  <Alert severity={draftNotice.severity} onClose={() => setDraftNotice(null)}>
                     {draftNotice.message}
                  </Alert>
               )}
               {preparingDrafts && <LinearProgress aria-label='Preparing drafts for approval' />}
               <Box display='flex' justifyContent='flex-end'>
                  {(submitError || pendingChecksMessage) && <Alert severity='error' role='alert'>{submitError || pendingChecksMessage}</Alert>}

                  {postStatus && (
                     <Stack spacing={1} sx={{ width: '100%', alignItems: 'flex-end' }}>
                        <Alert ref={resultAlertRef} tabIndex={-1} severity={postStatus.status === 200 ? 'success' : 'error'} onClose={() => setPostStatus(null)}>
                           {postStatus.message}
                        </Alert>
                        {postStatus.status === 200 && postStatus.workThroughDate && (
                           <Typography variant='caption'>{`Work through ${longDate(postStatus.workThroughDate)}`}</Typography>
                        )}
                        {Array.isArray(postStatus.skippedCustomers) && postStatus.skippedCustomers.length > 0 && (
                           <Alert severity='warning' sx={{ width: '100%' }}>
                              Skipped {postStatus.skippedCustomers.length} client{postStatus.skippedCustomers.length === 1 ? '' : 's'}:
                              <Box component='ul' sx={{ margin: '4px 0 0', paddingLeft: '20px' }}>
                                 {postStatus.skippedCustomers.map(skipped => (
                                    <li key={skipped.customer_id}>
                                       {skipped.display_name || `Client #${skipped.customer_id}`}
                                       {skipped.invoice_number ? ` (${skipped.invoice_number})` : ''}
                                       {skipped.reason ? ` — ${skipped.reason}` : ''}
                                    </li>
                                 ))}
                              </Box>
                           </Alert>
                        )}
                        {Array.isArray(postStatus.warnings) && postStatus.warnings.length > 0 && (
                           <Alert severity='warning' sx={{ width: '100%' }}>
                              <Box component='ul' sx={{ margin: 0, paddingLeft: '20px' }}>
                                 {postStatus.warnings.map((warning, index) => (
                                    <li key={index}>{typeof warning === 'string' ? warning : warning?.message || JSON.stringify(warning)}</li>
                                 ))}
                              </Box>
                           </Alert>
                        )}
                     </Stack>
                  )}
               </Box>
               {isLoading && <LinearProgress />}
            </SummaryCard>

            {/* Keyed by account, user and business: switching resets the panel's selection and results, and it reads that scope's unconfirmed send. */}
            <DraftsPanel
               key={`${accountID}|${userID}|${entityId || 'none'}`}
               accountID={accountID}
               userID={userID}
               entityId={entityId}
               isAdmin={isAdmin}
               billingDisabled={inactive}
               drafts={shownDrafts}
               setDrafts={setDrafts}
               clientFor={clientFor}
               onSent={() => refreshBalances(entityId)}
               refreshDrafts={() => refreshDraftsFor(entityId, workThroughRef.current).then(r => r.authoritative)}
               resolveSendChecks={resolveSendChecks}
               loadError={draftErrors[entityId] || ''}
               onBusyChange={setDraftsBusy}
               disabled={isLoading || preparing}
            />

            <Divider />

            {!inactive && <Typography variant='subtitle1' aria-live='polite'>{`Work through ${longDate(workThroughDate)}`}</Typography>}
            {loadingList && <LinearProgress aria-label='Loading balances for the work-through date' />}
            {!inactive && balanceError && <Alert severity='error'>{`Unable to load balances for work through ${longDate(workThroughDate)}: ${balanceError}. Use Refresh billing.`}</Alert>}
            {!inactive && (!balanceError || outstandingBalanceData) && (
               <div hidden={Boolean(balanceError)}>
                  <CreateInvoiceGrid batchRevision={batchRevision} completedCustomerIds={completedCustomerIds} outstandingBalanceData={outstandingBalanceData || []} gridData={enrichedGrid} entityId={scopedEntity} waitingCustomerIds={waitingCustomerIds} setSelectedRowsToInvoice={handleSelectedRowsChange} />
               </div>
            )}
         </Stack>

         {/* While the batch is being created, Escape and the backdrop do not close the confirmation. */}
         <Dialog open={openDialog} onClose={isLoading ? undefined : handleCloseDialog} aria-labelledby='confirm-finalize-title'>
            <DialogTitle id='confirm-finalize-title'>Confirm finalization</DialogTitle>
            <DialogContent>
               <DialogContentText sx={{ fontWeight: 600 }}>{`You are finalizing ${finalizeCount} for ${entityName || 'the selected business'}.`}</DialogContentText>
               <DialogContentText>{invoiceSelectionSummary(confirmationRows)}</DialogContentText>
               <DialogContentText>
                  {allowSameDayRebill
                     ? "You are finalizing these invoices. Finalize means sent and locked. This carries forward one or more clients' statements already issued today — their earlier statement will be absorbed into this new one instead of staying outstanding on its own. Please confirm."
                     : 'Finalizing means sent. These statements and their items will be locked. Drafts stay editable and write nothing to the ledger.'}
               </DialogContentText>
               {invoicesToCreate.some(row => row.includeCreditStatement) && <DialogContentText>Selected credit statements show no payment due and carry the credit forward. Unselected credit clients keep their pending activity.</DialogContentText>}
               <DialogContentText>{`Work through ${longDate(workThroughDate)}: work dated after this stays unbilled for the next statement.`}</DialogContentText>
               {flaggedSelected.length > 0 && (
                  <>
                     <DialogContentText sx={{ mt: 1, fontWeight: 600 }}>{checksQuestion(flaggedSelected.length, 'finalize')}</DialogContentText>
                     <FlaggedClientList flagged={flaggedSelected} />
                  </>
               )}
               {unavailableSelected.length > 0 && <UnavailableChecksAck count={unavailableSelected.length} verb='finalize' checked={ackUnavailable} onChange={setAckUnavailable} />}
            </DialogContent>
            <DialogActions>
               <Button variant='text' onClick={handleCloseDialog} disabled={isLoading}>
                  Cancel
               </Button>
               <Button variant='contained' onClick={submitInvoice} disabled={isLoading || (unavailableSelected.length > 0 && !ackUnavailable)}>
                  {`Finalize ${finalizeCount}`}
               </Button>
            </DialogActions>
         </Dialog>

         <ChecksConfirmDialog open={checksDialog} flagged={flaggedSelected} unavailable={unavailableSelected.length} verb='create the CSV' busy={isLoading} onConfirm={submitInvoice} onCancel={() => setChecksDialog(false)} />
      </>
   );
}
