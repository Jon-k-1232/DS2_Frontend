import { SectionSkeleton } from '../../../../Components/Design/AsyncState';
import useReviewReferences from '../../../../Components/Lookups/useReviewReferences';
import { useContext, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Snackbar, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { context } from '../../../../App';
import { formatDate, formatQuantity } from '../../../../Components/Design/gridFormatters';
import resolveEmployee, { normalizeName } from '../resolveEmployee';
import { ambiguousClientCandidates, isAmbiguousHold, resolveReviewClient, suggestedClientName } from '../resolveReviewClient';
import { locksFor } from '../reviewLocks';
import HoldReasonBadge from './HoldReasonBadge';
import AiSuggestionChip, { hasAiSuggestion } from './AiSuggestionChip';
import Time from '../../TransactionForms/AddTransaction/Time';
import { applyHeldEntry, reprocessHeldEntryWithOverrides } from '../../../../Services/ApiCalls/BillingReviewCalls';
import BillableBlockedNotice, { announceTransactionsUpdated, blockedFromResponse, responseListsUpdate, withResponseLists } from '../../../../Components/BillingRules/BillableBlockedNotice';
import DialogFormContext, { useFormActionsRegistry } from '../../../../Components/Dialogs/DialogFormContext';

const NA = '—';
const ALREADY_APPLIED = 'This held entry has already been applied and cannot be submitted again.';
const APPLY_PENDING = 'This held entry is being submitted. Wait for that request to finish.';

const NO_BUSINESS_MESSAGE = 'This entry has no billing business, so it cannot be priced or applied manually. Ask an admin to assign one under Business assignments, then refresh this list and open the entry again.';

const _formatDay = d => formatDate(d, { calendarDate: true });

const HOLD_EXPLANATIONS = {
   no_matching_customer: "AI couldn't find a client in your list matching the tracker's company name (or first + last name).",
   new_customer_needs_addition: 'AI thinks this is a new client that must be added before billing.',
   employee_not_matched: "The submitter's name didn't match any user in the system.",
   low_ai_confidence: "AI's category confidence was below the auto-insert threshold.",
   ambiguous_category: "AI couldn't pick a single work-description category from the note.",
   missing_required_field: 'A required field (client / job / category) was missing from the AI suggestion.',
   bedrock_error: 'Bedrock returned an error while processing this row.',
   ai_cost_cap_reached: 'The per-account Bedrock cost cap was hit before this row could be processed.',
   legacy_pre_ai: 'This row pre-dates the AI pipeline and was never processed.',
   ambiguous_customer_match: "The tracker's client name matched more than one plausible client.",
   missing_current_year_job: 'No job exists yet for the tax year this entry needs.',
   no_matching_job: "No allowed job matched this entry and DS2 could not safely pick one. Use a suggested job type in the Work review list, or choose the job below.",
   transaction_deleted: 'The work entry created from this row was deleted, so it is back here for review.',
   not_processed: 'Not processed yet. This tracker row has not been through processing.'
};

// auto-ingest-orchestrator.js's _safePayload strips PII before persisting
// ai_payload — candidates carry only { id, score } (no name), and hold detail
// keys are snake_case (requested_tax_year, not requestedYear). Parse once and
// reuse for every ai_payload-derived read on this entry.
const parseAiPayload = aiPayload => {
   try {
      return typeof aiPayload === 'string' ? JSON.parse(aiPayload) : aiPayload || null;
   } catch (_) {
      return null;
   }
};

const extractBedrockErrorMessage = aiPayload => {
   const payload = parseAiPayload(aiPayload);
   const customerReason = payload?.customer?.reason;
   if (typeof customerReason === 'string' && customerReason.startsWith('bedrock_error:')) {
      return customerReason.replace(/^bedrock_error:\s*/, '');
   }
   return null;
};

const camelToSnake = {
   customerID: 'customer_id',
   customerJobID: 'customer_job_id',
   selectedGeneralWorkDescriptionID: 'general_work_description_id',
   transactionDate: 'transaction_date',
   loggedForUserID: 'logged_for_user_id',
   minutes: 'duration_minutes',
   unitCost: 'unit_cost',
   totalTransaction: 'total_transaction',
   isTransactionBillable: 'is_transaction_billable',
   note: 'note',
   detailedJobDescription: 'detailed_work_description',
   transactionType: 'transaction_type',
   costChangeReason: 'costChangeReason'
};

const buildEditsPayload = camelObj => {
   const edits = {};
   for (const [camel, snake] of Object.entries(camelToSnake)) {
      if (camelObj[camel] != null && camelObj[camel] !== '') {
         edits[snake] = camelObj[camel];
      }
   }
   return edits;
};

export default function ReviewBillingDialog({ open, entry, onClose, onApplied, heldListVersion, heldListReadSeq, customerData:workspaceData, setCustomerData }) {
   const customerData=useReviewReferences(workspaceData,open?entry:null);
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = loggedInUser;
   const titleId = useId();
   // A Time form that renders FormActions joins this dialog's footer (see DialogFormContext).
   const { hasFormActions, registerFormActions, footerNode, footerRef } = useFormActionsRegistry();
   const dialogForm = useMemo(() => ({ onCancel: onClose, registerFormActions, footerNode }), [onClose, registerFormActions, footerNode]);
   // Banner shown when "Rerun AI processing" returns a hold or error so the
   // reviewer can see the new rejection without losing their form state.
   // Carries the dialog instance that ran the rerun: another entry's dialog never shows it.
   const [reprocessOutcome, setReprocessOutcome] = useState(null);
   // Manual submissions that a billing rule saved as not billable, oldest
   // first. Shown outside the dialog, which closes on success, one at a time
   // until each is dismissed.
   const [blockedApplies, setBlockedApplies] = useState([]);
   const blockedApply = blockedApplies[0];
   const blockedSeq = useRef(0);
   // List refreshes that failed after an apply succeeded, until each is
   // dismissed. Not failed saves, so they are shown outside the dialog, apart
   // from the form's own status.
   const [refreshErrors, setRefreshErrors] = useState([]);
   const refreshErrorSeq = useRef(0);
   const locks = locksFor(accountID);
   const [, setLockChanges] = useState(0);
   const mounted = useRef(false);
   // No version seen yet: the read that finished before this mount (the tab
   // shows a skeleton until then) counts as the first one.
   const heldListRef = useRef(null);
   const listChanged = heldListRef.current !== heldListVersion;
   // A list read releases only the inserts confirmed before it started; without
   // heldListReadSeq it is not known when the read started, so every lock stays.
   const readSeq = heldListReadSeq;
   const releasedByList = id => listChanged && readSeq != null && (locks.appliedSeq.get(id) ?? 0) < readSeq;
   useLayoutEffect(() => {
      if (listChanged) {
         heldListRef.current = heldListVersion;
         if (readSeq == null) return;
         [...locks.applied.keys()].forEach(id => {
            if ((locks.appliedSeq.get(id) ?? 0) < readSeq) {
               locks.applied.delete(id);
               locks.appliedSeq.delete(id);
            }
         });
      }
   }, [heldListVersion, listChanged, locks, readSeq]);

   const entryID = entry?.timesheet_entry_id;
   const instanceRef = useRef({ ended: true });
   if (!open) instanceRef.current.ended = true;
   else if (instanceRef.current.ended || instanceRef.current.entryID !== entryID || instanceRef.current.accountID !== accountID) {
      instanceRef.current.ended = true;
      instanceRef.current = { entryID, accountID, ended: false, stale: !releasedByList(entryID) && locks.applied.has(entryID) };
   }

   useLayoutEffect(() => {
      mounted.current = true;
      const onChange = (id, insertedBy) => {
         const current = instanceRef.current;
         if (current.ended || current.entryID !== id) return;
         // Keep this opening stale even after a successful list read clears the shared lock.
         if (insertedBy && insertedBy !== current) current.stale = true;
         setLockChanges(count => count + 1);
      };
      locks.listeners.add(onChange);
      return () => {
         mounted.current = false;
         locks.listeners.delete(onChange);
      };
   }, [locks]);

   const isApplied = id => instanceRef.current.applied || instanceRef.current.stale || locks.applied.has(id);
   const alreadyApplied = id => isApplied(id) || locks.inFlight.has(id);
   const lockMessage = id => isApplied(id) ? ALREADY_APPLIED : APPLY_PENDING;

   const startOperation = (id, instance, kind) => {
      const operation = { instance, kind };
      locks.inFlight.set(id, operation);
      locks.listeners.forEach(notify => notify(id));
      return operation;
   };
   const settleOperation = (id, operation, inserted) => {
      if (locks.inFlight.get(id) !== operation) return;
      if (inserted) {
         operation.instance.applied = true;
         locks.applied.set(id, operation.instance);
         locks.seq += 1;
         locks.appliedSeq.set(id, locks.seq);
      }
      locks.inFlight.delete(id);
      locks.listeners.forEach(notify => notify(id, inserted && operation.instance));
   };
   const releaseAfterRefresh = (id, submitted, list) => {
      // A read on an unmounted tab cannot replace the currently visible list.
      if (mounted.current && !list?.error && !list?.stale && locks.applied.get(id) === submitted) {
         locks.applied.delete(id);
         locks.appliedSeq.delete(id);
      }
   };

   const activeUsers = customerData?.teamMembersList?.activeUserData?.activeUsers;
   const employee = useMemo(() => resolveEmployee(entry, activeUsers ?? []), [entry, activeUsers]);

   const customers = customerData?.customersList?.activeCustomerData?.activeCustomers;
   const clientMatch = useMemo(() => resolveReviewClient(entry, customers || [], customerData.clientLookupIncomplete), [entry, customers, customerData.clientLookupIncomplete]);

   const passedTransactionData = useMemo(() => {
      if (!entry) return {};
      const workDescriptions = customerData?.workDescriptionsList?.activeWorkDescriptionsData?.workDescriptions || [];
      const norm = v => (typeof v === 'string' ? v.trim().toLowerCase() : '');

      const wordsOf = s => norm(s).split(/\s+/).filter(w => w.length >= 4);
      const bestWorkDescriptionByWords = source => {
         const srcWords = wordsOf(source);
         if (srcWords.length === 0) return null;
         const scored = workDescriptions
            .map(w => {
               const wdWords = wordsOf(w.general_work_description);
               const overlap = srcWords.filter(s => wdWords.includes(s)).length;
               return { w, overlap, wdWordCount: wdWords.length };
            })
            .filter(s => s.overlap > 0)
            .sort((a, b) => b.overlap - a.overlap || a.wdWordCount - b.wdWordCount);
         return scored[0]?.w || null;
      };

      let resolvedWorkDescId = entry.suggested_general_work_description_id || null;
      if (!resolvedWorkDescId && entry.category) {
         const cat = norm(entry.category);
         const exact = workDescriptions.find(w => norm(w.general_work_description) === cat);
         if (exact) resolvedWorkDescId = exact.general_work_description_id;
         else {
            const wordMatch = bestWorkDescriptionByWords(entry.category);
            if (wordMatch) resolvedWorkDescId = wordMatch.general_work_description_id;
         }
      }
      if (!resolvedWorkDescId && entry.ai_suggested_category) {
         const aiCat = norm(entry.ai_suggested_category);
         const exact = workDescriptions.find(w => norm(w.general_work_description) === aiCat);
         if (exact) resolvedWorkDescId = exact.general_work_description_id;
         else {
            const wordMatch = bestWorkDescriptionByWords(entry.ai_suggested_category);
            if (wordMatch) resolvedWorkDescId = wordMatch.general_work_description_id;
         }
      }
      if (!resolvedWorkDescId && entry.notes) {
         const wordMatch = bestWorkDescriptionByWords(entry.notes);
         if (wordMatch) resolvedWorkDescId = wordMatch.general_work_description_id;
      }

      return {
         category: entry.category || entry.ai_suggested_category || '',
         date: entry.date || '',
         duration: entry.duration || 0,
         // The entry's own business sets the form's billing increment. The apply
         // request does not carry a business, so the picker is always locked: an
         // entry without one cannot be applied (see NO_BUSINESS_MESSAGE).
         billing_entity_id: entry.billing_entity_id || null,
         entityLocked: true,
         notes: entry.notes || '',
         user_id: employee?.userId ?? null,
         timesheet_entry_id: entry.timesheet_entry_id,
         ai_suggestion: {
            suggested_general_work_description_id: resolvedWorkDescId,
            suggested_category: entry.ai_suggested_category || null,
            ai_confidence: entry.ai_confidence || null,
            ai_reason: entry.ai_reason || null,
            source: 'ai'
         },
         resolvedCustomer: clientMatch.customer
      };
   }, [entry, customerData, employee, clientMatch]);

   const summary = useMemo(() => {
      if (!entry) return '';
      return `${entry.timesheet_name || NA} · ${_formatDay(entry.date)} · ${entry.duration || 0} min`;
   }, [entry]);

   const comparison = useMemo(() => {
      if (!entry) return { rows: [], unmatchedRequired: [] };
      const workDescriptions = customerData?.workDescriptionsList?.activeWorkDescriptionsData?.workDescriptions || [];
      const norm = v => (typeof v === 'string' ? v.trim().toLowerCase() : '');

      const wordsOfWD = s => norm(s).split(/\s+/).filter(w => w.length >= 4);
      const bestWDByWords = source => {
         const srcWords = wordsOfWD(source);
         if (srcWords.length === 0) return null;
         const scored = workDescriptions
            .map(w => {
               const wdWords = wordsOfWD(w.general_work_description);
               const overlap = srcWords.filter(s => wdWords.includes(s)).length;
               return { w, overlap, wdWordCount: wdWords.length };
            })
            .filter(s => s.overlap > 0)
            .sort((a, b) => b.overlap - a.overlap || a.wdWordCount - b.wdWordCount);
         return scored[0]?.w || null;
      };

      const resolveWorkDesc = () => {
         if (entry.suggested_general_work_description_id) {
            const hit = workDescriptions.find(w => w.general_work_description_id === entry.suggested_general_work_description_id);
            if (hit) return { value: hit.general_work_description, source: 'ai' };
         }
         if (entry.category) {
            const cat = norm(entry.category);
            const exact = workDescriptions.find(w => norm(w.general_work_description) === cat);
            if (exact) return { value: exact.general_work_description, source: 'tracker' };
            const wordMatch = bestWDByWords(entry.category);
            if (wordMatch) return { value: wordMatch.general_work_description, source: 'tracker' };
         }
         if (entry.ai_suggested_category) {
            const hit = workDescriptions.find(w => norm(w.general_work_description) === norm(entry.ai_suggested_category));
            if (hit) return { value: hit.general_work_description, source: 'ai' };
            const wordMatch = bestWDByWords(entry.ai_suggested_category);
            if (wordMatch) return { value: wordMatch.general_work_description, source: 'ai' };
         }
         if (entry.notes) {
            const wordMatch = bestWDByWords(entry.notes);
            if (wordMatch) return { value: wordMatch.general_work_description, source: 'notes' };
         }
         return { value: null, source: 'none', trackerText: entry.category, aiText: entry.ai_suggested_category };
      };

      const matchedCustomer = clientMatch.customer;
      // Flagged by the hold, or the name resolves to 2+ clients; never "not in your active client list".
      const ambiguousCandidates = ambiguousClientCandidates(entry, customers || [], clientMatch);
      const ambiguousClient = isAmbiguousHold(entry) || clientMatch.candidates?.length > 1;
      const workDescR = resolveWorkDesc();
      const minutes = Number(entry.duration || 0);
      const hours = minutes ? formatQuantity(minutes / 60) : null;

      const resolveJob = () => {
         if (!matchedCustomer || !entry.category) return { value: null, source: 'none' };
         const allJobs = customerData?.accountJobsList?.activeJobData?.activeJobs || [];
         const customerOpenJobs = allJobs.filter(
            j => Number(j.customer_id) === Number(matchedCustomer.customer_id) && !j.is_job_complete
         );
         const catWords = norm(entry.category).split(/\s+/).filter(w => w.length >= 4);
         if (catWords.length === 0) return { value: null, source: 'none' };
         const scored = customerOpenJobs
            .map(j => {
               const jdWords = norm(j.job_description).split(/\s+/).filter(w => w.length >= 4);
               const overlap = catWords.filter(c => jdWords.includes(c)).length;
               return { j, overlap, age: new Date(j.created_at).getTime() || 0 };
            })
            .filter(s => s.overlap > 0)
            .sort((a, b) => b.overlap - a.overlap || b.age - a.age);
         return scored[0] ? { value: scored[0].j.job_description, source: 'tracker' } : { value: null, source: 'none' };
      };
      const jobR = resolveJob();

      const trackerCustomerLabel =
         entry.company_name ||
         (entry.first_name && entry.last_name ? `${entry.first_name} ${entry.last_name}` : null) ||
         entry.first_name ||
         entry.last_name ||
         null;
      // Exact name matching leaves a name shared by several users unresolved; the warning says which case it is.
      const trackerName = normalizeName(entry.employee_name);
      const namesakes = new Set(
         (customerData?.teamMembersList?.activeUserData?.activeUsers || [])
            .filter(u => trackerName && u.user_id != null && u.user_id !== '' && normalizeName(u.display_name) === trackerName)
            .map(u => String(u.user_id))
      ).size;
      // A saved user match that is not among the active users says nothing about the tracker name.
      const staleMatchId = employee?.source === 'none' && employee.userId != null ? employee.userId : null;
      const rows = [
         {
            field: 'Client',
            required: true,
            tracker: trackerCustomerLabel || NA,
            applied: matchedCustomer?.display_name,
            source: clientMatch.source,
            unmatchedNote:
               clientMatch.source !== 'none'
                  ? null
                  : ambiguousClient
                  ? `Several clients share this name. Choose one.${ambiguousCandidates.length ? ` ${ambiguousCandidates
                       .map(c => (c.id == null ? c.name : `${c.name || 'Client'} (ID ${c.id})`))
                       .join('; ')}` : ''}`
                  : trackerCustomerLabel && workspaceData?.customersList?.activeCustomerData && !customerData.referencesLoading && !customerData.referencesError
                  ? `"${trackerCustomerLabel}" is not in your active client list — add it or pick another.`
                  : null
         },
         {
            field: 'Work description',
            required: true,
            tracker: entry.category || NA,
            applied: workDescR.value,
            source: workDescR.source,
            unmatchedNote:
               workDescR.source === 'none'
                  ? `${
                       workDescR.trackerText || workDescR.aiText
                          ? `"${workDescR.trackerText || workDescR.aiText}"`
                          : 'No category text'
                    } has no word-overlap match in your general work descriptions list — semantic synonyms (e.g. "Computer Maintenance" → "IT") need Bedrock; pick one manually or add it under Settings → Work descriptions.`
                  : null
         },
         {
            field: 'Job',
            required: true,
            tracker: entry.category || NA,
            applied: jobR.value,
            source: jobR.source,
            unmatchedNote:
               jobR.source === 'none' && matchedCustomer?.display_name
                  ? `No open job for ${matchedCustomer?.display_name} matches the tracker category. Pick one below or choose "Add job" in the job list.`
                  : null
         },
         {
            field: 'Date',
            required: true,
            tracker: _formatDay(entry.date),
            applied: entry.date ? _formatDay(entry.date) : null,
            source: entry.date ? 'tracker' : 'none'
         },
         {
            field: 'Duration',
            required: true,
            tracker: hours ? `${hours} h` : NA,
            applied: hours ? `${hours} h` : null,
            source: minutes ? 'tracker' : 'none'
         },
         {
            field: 'Employee',
            required: true,
            tracker: entry.employee_name || NA,
            applied: employee?.displayName,
            // The AI never picks the employee: a saved match (matched_user_id) or a name match both come from the tracker.
            source: employee?.source === 'ai' ? 'tracker' : employee?.source || 'none',
            unmatchedNote: !employee || employee.source === 'none'
               ? staleMatchId !== null
                  ? `The matched user (ID ${staleMatchId}) is not available as an active user. Choose the employee below.`
                  : namesakes > 1
                  ? `"${entry.employee_name}" matches more than one active user. Choose the employee below.`
                  : entry.employee_name
                  ? `"${entry.employee_name}" does not match an active user. Choose the employee below.`
                  : 'No matched employee. Choose the employee below.'
               : null
         }
      ];

      const unmatchedRequired = rows.filter(r => r.required && r.source === 'none').map(r => r.field);
      return { rows, unmatchedRequired };
   }, [entry, customerData, customers, workspaceData?.customersList?.activeCustomerData, employee, clientMatch]);

   const passedPostCall = async (dataToPost, accountID, userID) => {
      const edits = buildEditsPayload(dataToPost);
      const submitted = instanceRef.current;
      const entryID = entry.timesheet_entry_id;
      if (alreadyApplied(entryID)) return { status: 409, message: lockMessage(entryID) };
      const operation = startOperation(entryID, submitted, 'apply');
      try {
         const applied = await applyHeldEntry(accountID, userID, entryID, edits, token);
         settleOperation(entryID, operation, true);
         const blocked = blockedFromResponse(applied, dataToPost);
         try {
            if (typeof onApplied === 'function') {
               const list = await onApplied();
               // A failed or superseded read may have left the stale row in place.
               // Only this submission's lock: a later one may hold the entry by now.
               releaseAfterRefresh(entryID, submitted, list);
            }
         } catch (err) {
            // The line is saved: this must not be reported as a failed apply.
            refreshErrorSeq.current += 1;
            const failure = { summary, message: err?.message || 'Request failed.', seq: refreshErrorSeq.current };
            setRefreshErrors(errors => [...errors, failure]);
         }
         // Offered only once the refresh has settled, so an override cannot
         // finish first and then be overwritten by this save's older lists.
         // Set even if the refresh fails: the line is already saved.
         if (blocked) {
            blockedSeq.current += 1;
            const notice = { blocked, summary, seq: blockedSeq.current };
            setBlockedApplies(current => [...current, notice]);
         }
         // Close only the dialog that submitted, never one opened since.
         setTimeout(() => {
            if (mounted.current && !submitted.ended) onClose();
         }, 0);
         return {
            status: 200,
            message: 'Held entry applied.',
            // Only the lists the apply response actually carried. Never echo
            // this dialog's own lists: they predate the request (an update that
            // landed meanwhile would be lost) and the jobs list is scoped to
            // the reviewed client only (useReviewReferences).
            ...withResponseLists({}, applied),
            billableBlockedBy: applied?.billableBlockedBy,
            changed: applied?.changed
         };
      } catch (err) {
         settleOperation(entryID, operation, false);
         return {
            status: err?.status || 500,
            message: err?.message || 'Failed to apply held entry.',
            billableBlockedBy: err?.billableBlockedBy
         };
      }
   };

   // "Rerun AI processing" — feed the reviewer's manual edits as overrides into
   // the orchestrator. If the AI gates auto-insert, the row inserts and the
   // dialog closes. If the AI rejects again (new hold reason) or errors, the
   // outcome is shown in a banner and the form state is preserved.
   const onRerunAi = async items => {
      const entryID = entry.timesheet_entry_id;
      const submitted = instanceRef.current;
      const showOutcome = (severity, text) => {
         if (mounted.current && !submitted.ended) setReprocessOutcome({ severity, text, instance: submitted });
      };
      if (alreadyApplied(entryID)) {
         showOutcome('info', lockMessage(entryID));
         return;
      }
      const overrides = {};
      if (items?.selectedCustomer?.customer_id) overrides.customer_id = items.selectedCustomer.customer_id;
      if (items?.selectedJob?.customer_job_id) overrides.customer_job_id = items.selectedJob.customer_job_id;
      if (items?.selectedGeneralWorkDescription?.general_work_description_id) {
         overrides.general_work_description_id = items.selectedGeneralWorkDescription.general_work_description_id;
      }
      if (items?.costChangeReason) overrides.costChangeReason = items.costChangeReason;
      if (items?.selectedTeamMember?.user_id) overrides.logged_for_user_id = items.selectedTeamMember.user_id;
      if (items?.selectedDate) overrides.transaction_date = items.selectedDate.format ? items.selectedDate.format('YYYY-MM-DD') : items.selectedDate;
      if (items?.minutes != null && items.minutes !== '') overrides.duration_minutes = Number(items.minutes);

      // The same lock as a manual submission: while the rerun is in flight a
      // manual save is refused, since both can create the entry.
      const operation = startOperation(entryID, submitted, 'rerun');
      setReprocessOutcome(null);
      try {
         const result = await reprocessHeldEntryWithOverrides(accountID, userID, entryID, overrides, token);
         const inserted = result.decision === 'auto_insert';
         settleOperation(entryID, operation, inserted);
         if (inserted) {
            // The entry is created: a failed refresh is not a failed rerun.
            try {
               if (typeof onApplied === 'function') {
                  const list = await onApplied();
                  releaseAfterRefresh(entryID, submitted, list);
               }
            } catch (err) {
               refreshErrorSeq.current += 1;
               const failure = { summary, message: err?.message || 'Request failed.', seq: refreshErrorSeq.current };
               setRefreshErrors(errors => [...errors, failure]);
            }
            setTimeout(() => {
               if (mounted.current && !submitted.ended) onClose();
            }, 0);
         } else if (result.decision === 'hold') {
            showOutcome('warning', `AI still rejected this row: ${HOLD_EXPLANATIONS[result.reason] || result.reason || 'unknown reason'}`);
         } else {
            showOutcome('error', result.errorMessage || result.suggestionError || `AI returned an unexpected outcome: ${result.decision}`);
         }
      } catch (err) {
         settleOperation(entryID, operation, false);
         showOutcome('error', err?.message || 'Failed to rerun AI processing.');
      }
   };

   if (!entry) return null;

   // The submitting dialog keeps its form (and the save's status) until it
   // closes; any later opening of the same locked entry gets no form.
   const lock = !releasedByList(entryID) && locks.applied.get(entryID);
   const flight = locks.inFlight.get(entryID);
   const locked = instanceRef.current.stale || (Boolean(lock) && lock !== instanceRef.current) || (Boolean(flight) && flight.instance !== instanceRef.current);
   // This entry's own rerun in flight, never another entry's.
   const reprocessing = flight?.kind === 'rerun' && flight.instance === instanceRef.current;
   const outcome = reprocessOutcome?.instance === instanceRef.current ? reprocessOutcome : null;

   return (
      <>
      {refreshErrors.length > 0 && !open && (
         <Snackbar open anchorOrigin={{ vertical: 'top', horizontal: 'center' }}>
            <Stack spacing={1} sx={{ maxWidth: 600, maxHeight: '40vh', overflowY: 'auto' }}>
               {refreshErrors.map(failure => (
                  <Alert key={failure.seq} severity='error' variant='filled' onClose={() => setRefreshErrors(errors => errors.filter(e => e.seq !== failure.seq))}>
                     Held entry applied: {failure.summary}. The list could not be refreshed. {failure.message}
                  </Alert>
               ))}
            </Stack>
         </Snackbar>
      )}
      {blockedApply && !open && (
         <Snackbar open anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
            <Paper elevation={6} sx={{ p: 1.5, maxWidth: 600 }}>
               <Typography variant='subtitle2'>Held entry applied: {blockedApply.summary}</Typography>
               {blockedApply.billed ? (
                  <Alert severity='success' sx={{ mt: 1 }}>Billed anyway. This line is now billable.</Alert>
               ) : (
                  <BillableBlockedNotice
                     key={blockedApply.seq}
                     blocked={blockedApply.blocked}
                     onBilled={response => {
                        // Kept here: the notice unmounts while another entry is
                        // reviewed and must not offer a second override.
                        const { seq } = blockedApply;
                        setBlockedApplies(current => current.map(n => (n.seq === seq ? { ...n, billed: true } : n)));
                        setCustomerData(responseListsUpdate(response));
                        announceTransactionsUpdated();
                     }}
                  />
               )}
               <Box sx={{ textAlign: 'right', mt: 0.5 }}>
                  <Button size='small' onClick={() => setBlockedApplies(current => current.filter(n => n.seq !== blockedApply.seq))}>Dismiss</Button>
               </Box>
            </Paper>
         </Snackbar>
      )}
      <Dialog open={open} onClose={onClose} maxWidth='md' fullWidth aria-labelledby={titleId}>
         <DialogTitle id={titleId}>Review held entry</DialogTitle>
         <DialogFormContext.Provider value={dialogForm}>
         <DialogContent sx={{ '&&': { pt: 2 } }}>
            <Stack spacing={2}>
               {/* Header strip: badges + filename · date · duration */}
               <Stack direction='row' spacing={1} alignItems='center' flexWrap='wrap'>
                  <HoldReasonBadge reason={entry.hold_reason} />
                  <AiSuggestionChip entry={entry} />
                  <Typography variant='caption' color='text.secondary' sx={{ ml: 0.5 }}>{summary}</Typography>
               </Stack>

               {/* Single consolidated status banner */}
               {(() => {
                  const hasMissing = comparison.unmatchedRequired.length > 0;
                  const explanation = HOLD_EXPLANATIONS[entry.hold_reason] || `Held: ${entry.hold_reason || 'unknown reason'}`;
                  const bedrockMsg = entry.hold_reason === 'bedrock_error' ? (extractBedrockErrorMessage(entry.ai_payload) || entry.ai_reason) : null;
                  // The client name is the AI's guess only when the AI left a suggestion; otherwise it is the tracker's own text.
                  const aiPresent = hasAiSuggestion(entry);
                  const trackerClientName = entry.company_name || [entry.first_name, entry.last_name].filter(Boolean).join(' ') || null;
                  const aiClientGuess = aiPresent ? suggestedClientName(entry) : null;

                  // ai_payload isn't selected by the current /billing-review/pending
                  // query, so entry.ai_payload is undefined for every entry today —
                  // parseAiPayload(undefined) returns null and everything below
                  // degrades to just the plain explanation line above. Once the
                  // backend adds it to that query, this activates with no frontend
                  // change needed.
                  const aiPayload = parseAiPayload(entry.ai_payload);
                  const allCustomers = customerData?.customersList?.activeCustomerData?.activeCustomers || [];
                  const candidateNames =
                     entry.hold_reason === 'ambiguous_customer_match' && Array.isArray(aiPayload?.customer?.candidates)
                        ? aiPayload.customer.candidates
                             .map(c => allCustomers.find(cust => cust.customer_id === c.id)?.display_name)
                             .filter(Boolean)
                        : [];
                  const requestedTaxYear = entry.hold_reason === 'missing_current_year_job' ? aiPayload?.hold?.requested_tax_year : null;
                  return (
                     <Alert severity={hasMissing ? 'error' : 'warning'} icon={false} sx={{ '& .MuiAlert-message': { width: '100%' } }}>
                        <Typography variant='body2'>{explanation}</Typography>
                        {hasMissing && (
                           <Typography variant='body2' sx={{ mt: 0.5 }}>
                              <strong>Manual fix required:</strong> {comparison.unmatchedRequired.join(', ')} must be picked in the form below.
                           </Typography>
                        )}
                        <Stack direction='row' spacing={2} flexWrap='wrap' sx={{ mt: 1 }}>
                           {aiPresent && entry.ai_confidence != null && (
                              <Typography variant='caption'><strong>AI confidence:</strong> {Number(entry.ai_confidence).toFixed(2)}</Typography>
                           )}
                           {aiClientGuess ? (
                              <Typography variant='caption'><strong>AI client guess:</strong> {aiClientGuess}</Typography>
                           ) : trackerClientName && (
                              <Typography variant='caption'><strong>Client from tracker:</strong> {trackerClientName}</Typography>
                           )}
                           {entry.entity && (
                              <Typography variant='caption' color='text.secondary'>
                                 <strong>Logged for business:</strong> {entry.entity} <em>(employer, not the client)</em>
                              </Typography>
                           )}
                        </Stack>
                        {!bedrockMsg && entry.ai_reason && (
                           <Typography variant='caption' component='div' sx={{ mt: 0.5 }}>
                              <strong>{aiPresent ? 'AI reasoning:' : 'Processing detail:'}</strong> {entry.ai_reason}
                           </Typography>
                        )}
                        {bedrockMsg && (
                           <Typography variant='caption' component='div' sx={{ fontFamily: 'monospace', mt: 0.5 }}>
                              Bedrock error: {bedrockMsg}
                           </Typography>
                        )}
                        {candidateNames.length > 0 && (
                           <Typography variant='caption' component='div' sx={{ mt: 0.5 }}>
                              <strong>Possible clients:</strong> {candidateNames.join(', ')}
                           </Typography>
                        )}
                        {requestedTaxYear && (
                           <Typography variant='caption' component='div' sx={{ mt: 0.5 }}>
                              <strong>Requested tax year:</strong> {requestedTaxYear}
                           </Typography>
                        )}
                     </Alert>
                  );
               })()}

               {/* Side-by-side comparison — tracker note is the last row */}
               <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
                  <Box sx={{ px: 1.5, py: 0.75, backgroundColor: 'action.hover' }}>
                     <Typography variant='body2' sx={{ fontWeight: 600 }}>
                        Tracker (original) vs what will be applied
                     </Typography>
                  </Box>
                  <Table size='small'>
                     <TableHead>
                        <TableRow>
                           <TableCell sx={{ width: '18%', fontWeight: 600 }}>Field</TableCell>
                           <TableCell sx={{ width: '36%', fontWeight: 600 }}>From the tracker</TableCell>
                           <TableCell sx={{ width: '46%', fontWeight: 600 }}>Will be applied</TableCell>
                        </TableRow>
                     </TableHead>
                     <TableBody>
                        {comparison.rows.map(row => {
                           const unmatched = row.required && row.source === 'none';
                           const sourceChip =
                              // Each row's badge follows where that field's value came from; 'ai' only arises from an AI field.
                              row.source === 'ai' && hasAiSuggestion(entry) ? <Chip size='small' label='AI' color='success' variant='outlined' sx={{ ml: 1, height: 20 }} /> :
                              row.source === 'tracker' || row.source === 'ai' ?<Chip size='small' label='from tracker' color='primary' variant='outlined' sx={{ ml: 1, height: 20 }} /> :
                              row.source === 'notes' ? <Chip size='small' label='from notes' color='info' variant='outlined' sx={{ ml: 1, height: 20 }} /> :
                              <Chip size='small' label='manual required' color='error' variant='outlined' sx={{ ml: 1, height: 20 }} />;
                           return (
                              <TableRow key={row.field} sx={{ backgroundColor: unmatched ? 'rgba(244, 67, 54, 0.08)' : undefined }}>
                                 <TableCell sx={{ fontWeight: 500 }}>
                                    {row.field}
                                    {row.required && <Typography component='span' color='error' sx={{ ml: 0.5 }}>*</Typography>}
                                 </TableCell>
                                 <TableCell sx={{ color: 'text.secondary', fontStyle: 'italic' }}>{row.tracker}</TableCell>
                                 <TableCell>
                                    <Stack direction='row' spacing={0} alignItems='center' flexWrap='wrap'>
                                       <Typography
                                          variant='body2'
                                          component='span'
                                          sx={{ fontWeight: unmatched ? 600 : undefined, color: unmatched ? 'error.main' : undefined }}
                                       >
                                          {row.applied || NA}
                                       </Typography>
                                       {sourceChip}
                                    </Stack>
                                    {row.unmatchedNote && (
                                       <Typography variant='caption' component='div' color='error.main' sx={{ mt: 0.25 }}>
                                          {row.unmatchedNote}
                                       </Typography>
                                    )}
                                 </TableCell>
                              </TableRow>
                           );
                        })}
                        <TableRow>
                           <TableCell sx={{ fontWeight: 500, verticalAlign: 'top' }}>Note</TableCell>
                           <TableCell colSpan={2} sx={{ whiteSpace: 'pre-line', color: 'text.secondary', fontStyle: entry.notes ? 'normal' : 'italic' }}>
                              {entry.notes || '(no note on this tracker line)'}
                              <Typography variant='caption' component='div' color='text.secondary' sx={{ mt: 0.5, fontStyle: 'italic' }}>
                                 Edit "Work completed on job" in the form below to change what appears on the bill.
                              </Typography>
                           </TableCell>
                        </TableRow>
                     </TableBody>
                  </Table>
               </Box>

               {/* Outcome banner from "Rerun AI processing" — shown only when AI rejects again or errors. */}
               {outcome && (
                  <Alert severity={outcome.severity} onClose={() => setReprocessOutcome(null)}>
                     {outcome.text}
                  </Alert>
               )}

               {/* Form — pre-filled. Job dropdown's last item ("Add New Job") creates a new job inline.
                   Two action buttons: Manual submission bypasses AI; Rerun AI processing re-runs the
                   orchestrator with the reviewer's overrides as trusted inputs. */}
               {customerData.referencesError && <Alert severity='warning'>{customerData.referencesError} Choose the client and job in the form to retry.</Alert>}
               {locked ? <Alert severity='info'>{lockMessage(entry.timesheet_entry_id)}</Alert> :customerData.referencesLoading ? <SectionSkeleton label='Loading suggested client and jobs' /> : <Time
                  key={entry.timesheet_entry_id}
                  customerData={customerData}
                  setCustomerData={setCustomerData}
                  passedTransactionData={passedTransactionData}
                  passedPostCall={passedPostCall}
                  submitLabel='Manual submission'
                  blockedReason={entry.billing_entity_id ? null : NO_BUSINESS_MESSAGE}
                  secondaryButton={{
                     label: reprocessing ? 'Rerunning AI…' : 'Rerun AI processing',
                     onClick: onRerunAi,
                     disabled: reprocessing,
                     busy: reprocessing,
                     variant: 'outlined'
                  }}
                  helperText='Manual submission bypasses AI review and saves it directly as a work entry. Rerun AI processing re-runs the AI orchestrator with your manual edits as trusted hints.'
               />}
            </Stack>
         </DialogContent>
         </DialogFormContext.Provider>
         {hasFormActions ? (
            // A registered FormActions renders its row in here.
            <DialogActions ref={footerRef} sx={{ px: 3, pb: 2 }} />
         ) : (
            <DialogActions sx={{ px: 3, pb: 2 }}>
               <Button variant='text' onClick={onClose}>Cancel</Button>
            </DialogActions>
         )}
      </Dialog>
      </>
   );
}
