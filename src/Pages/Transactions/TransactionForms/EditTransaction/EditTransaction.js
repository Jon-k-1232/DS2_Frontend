import RecurringWorkNotice from '../../../../Components/RecurringWorkNotice';
import ReclassifyWork from '../../../../Components/BillingEntities/ReclassifyWork';
import useFinancialSubmit, { validateFinancialForm } from '../AddTransaction/FormSubComponents/useFinancialSubmit';
import { hoursToMinutes, priceTransaction, withBilledHours } from '../AddTransaction/FormSubComponents/TimeTrackingIncrements';
import useBillingIncrement, { billingIncrementError } from '../AddTransaction/FormSubComponents/useBillingIncrement';
import SentInvoiceNotice from '../../../../Components/SentInvoiceNotice';
import WorkEntryDetails from '../DeleteTransaction/WorkEntryDetails';
import React, { useState, useContext, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import cancelBack from '../../../Customer/CustomerForms/cancelBack';
import { context } from '../../../../App';
import { Grid, TextField, Autocomplete, Box, Alert } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import InitialSelectionOptions from '../AddTransaction/FormSubComponents/InitialSelectionOptions';
import ChargeOptions from '../AddTransaction/FormSubComponents/ChargeOptions';
import TimeOptions from '../AddTransaction/FormSubComponents/TimeOptions';
import RetainerSelection from '../AddTransaction/FormSubComponents/RetainerSelection';
import { putEditTransaction } from '../../../../Services/ApiCalls/PutCalls';
import { formObjectForTransactionPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import TransactionTotal from '../AddTransaction/FormSubComponents/TransactionTotal';
import BillableBlockedNotice, { announceTransactionsUpdated, blockedFromRejection, blockedFromResponse, responseListsUpdate } from '../../../../Components/BillingRules/BillableBlockedNotice';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';

import dayjs from 'dayjs';
import { savedDay } from '../../../../Components/Design/gridFormatters';

const initialState = {
   transactionID: null,
   selectedDate: dayjs(),
   selectedCustomer: null,
   selectedGeneralWorkDescription: null,
   selectedJob: null,
   selectedTeamMember: null,
   detailedJobDescription: '',
   isTransactionBillable: null,
   isInAdditionToMonthlyCharge: null,
   unitCost: '',
   quantity: 1,
   transactionType: '',
   selectedRetainer: null
};

// The saved pricing (`saved`) is kept apart from the draft:
// { transactionType, quantity, unitCost, total, minutes, employeeId }, where
// `minutes` is the saved line's actual duration (see savedMinutes) and
// `employeeId` the employee whose rate the saved pricing carries.
const isTimeType = type => String(type || '').toUpperCase() === 'TIME';

const hasValue = value => value !== undefined && value !== null && value !== '';

// A saved line's actual minutes, stored apart from its billed hours (7 minutes
// bill as 0.1667 h at five minutes). A historical row without them falls back
// to the hours its box shows.
const savedMinutes = record => (hasValue(record?.actual_duration_minutes) ? Number(record.actual_duration_minutes) : hoursToMinutes(record?.quantity));

const isSavedEmployee = (items, saved) => Number(items.selectedTeamMember?.user_id) === Number(saved?.employeeId);

// A draft duration put back to the saved one is no duration change: the saved
// hours and rate return and no duration is sent. Only for the saved employee:
// with another employee the saved rate and total are not theirs. A saved time
// line whose duration was never touched (minutes undefined) but whose employee
// changed keeps its saved hours at the selected employee's billing rate. Back
// on the latest saved employee it is priced at the saved rate (and total): the
// draft may still hold the previous employee's rate after a rule-blocked
// employee switch.
const withSavedDuration = (items, saved) => {
   if (!saved || !isTimeType(items.transactionType) || !isTimeType(saved.transactionType)) return items;
   const sameEmployee = isSavedEmployee(items, saved);
   if (items.minutes === undefined) {
      if (sameEmployee) return hasValue(saved.unitCost) ? { ...items, unitCost: saved.unitCost } : items;
      const rate = items.selectedTeamMember?.billing_rate;
      return hasValue(rate) ? { ...items, unitCost: rate } : items;
   }
   if (!hasValue(items.minutes) || Number(items.minutes) !== saved.minutes || !sameEmployee) return items;
   return { ...items, quantity: saved.quantity, unitCost: saved.unitCost, minutes: null };
};

// The saved total (possibly adjusted by hand) stands while type, quantity and
// rate do, and the time line's duration is unchanged or put back (`items` is
// after withSavedDuration) for the saved employee. A changed duration is priced
// from its billed hours even when they round to the saved ones (7 to 8 minutes
// at five minutes).
const keepsSavedTotal = (items, saved) =>
   Boolean(saved) &&
   hasValue(saved.total) &&
   !(isTimeType(items.transactionType) && hasValue(items.minutes)) &&
   !(isTimeType(items.transactionType) && !isSavedEmployee(items, saved)) &&
   isTimeType(items.transactionType) === isTimeType(saved.transactionType) &&
   Number(items.quantity) === Number(saved.quantity) &&
   Number(items.unitCost) === Number(saved.unitCost);

export default function EditTransaction({ customerData, setCustomerData, transactionData }) {
   const navigate = useNavigate();
   const redirectTimer = useRef(null);
   useEffect(() => () => clearTimeout(redirectTimer.current), []);
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [selectedItems, setSelectedItems] = useState(initialState);
   const [postStatus, setPostStatus] = useState(null);
   // The draft reason and the employee it was entered for.
   const [reasonDraft, setReasonDraft] = useState({ employeeId: null, text: '' });
   // The reason saved with the latest saved employee, kept apart from the draft
   // reason (which is cleared for each new reassignment).
   const [savedReason, setSavedReason] = useState('');
   const [savedPricing, setSavedPricing] = useState(null);
   const { submitting, submit } = useFinancialSubmit(setPostStatus);
   const initializedRecord = useRef(null);
   // After a save that a billing rule kept unbilled: the saved line and a
   // fingerprint of the form as saved, so newer unsaved edits are never
   // silently dropped by "Bill anyway" (which acts on the saved version).
   const [blocked, setBlocked] = useState(null);
   const [savedKey, setSavedKey] = useState(null);
   const blockedSeq = useRef(0);
   // The rules named by a save that returned no persisted line (e.g. rejected).
   // `blocked` and its saved version are left as they were.
   const [rejected, setRejected] = useState(null);
   // One in-flight guard for every write to this line: an ordinary Submit and
   // "Bill anyway" can never overlap (otherwise the final billable state would
   // depend on which PUT the server applied last).
   const writeLock = useRef(false);
   const [overriding, setOverriding] = useState(false);
   // Counts changes to the Billable value, so a save response can tell that it
   // was edited after submission even if it ends up back where it started.
   const billableRevision = useRef(0);
   useEffect(() => {
      billableRevision.current += 1;
   }, [selectedItems.isTransactionBillable]);
   const overrideGuard = {
      acquire: () => {
         if (writeLock.current) return false;
         writeLock.current = true;
         setOverriding(true);
         return true;
      },
      release: () => {
         writeLock.current = false;
         setOverriding(false);
      }
   };
   // The update request for these form values against this saved pricing.
   const updatePayload = (items, saved) => {
      const effective = withSavedDuration(items, saved);
      const payload = formObjectForTransactionPost(effective, loggedInUser);
      if (keepsSavedTotal(effective, saved)) payload.totalTransaction = Number(saved.total).toFixed(2);
      return payload;
   };
   const formKey = (items, reason, saved) => JSON.stringify({ ...updatePayload(items, saved), costChangeReason: reason || '' });
   const referencesReady = [
      customerData?.customersList?.activeCustomerData?.activeCustomers,
      customerData?.teamMembersList?.activeUserData?.activeUsers,
      customerData?.accountJobsList?.activeJobData?.activeJobs,
      customerData?.workDescriptionsList?.activeWorkDescriptionsData?.workDescriptions
   ].every(Array.isArray);

   const { transactionType } = selectedItems;
   const isTime = isTimeType(transactionType);
   const billing = useBillingIncrement(isTime ? selectedItems.entityId : null);
   const effectiveItems = withSavedDuration(selectedItems, savedPricing);
   // Only a duration changed here is repriced; other edits keep the saved
   // hours. A saved line with no business keeps the six-minute default, since
   // its business cannot be chosen on this form.
   const repricesTime = isTime && Number(effectiveItems.minutes) > 0;
   const incrementError = repricesTime && selectedItems.entityId ? billingIncrementError(billing, selectedItems.entityId) : null;
   // Time moved to another employee is priced at that employee's rate, so one
   // without a rate is refused (the saved employee's rate would otherwise be
   // sent under the new ID). Zero is a rate.
   const missingRateError = isTime && selectedItems.selectedTeamMember && !isSavedEmployee(selectedItems, savedPricing) && !hasValue(selectedItems.selectedTeamMember.billing_rate)
      ? 'The selected employee has no billing rate. Set their rate before moving this time to them.'
      : null;

   const {
      customersList: { activeCustomerData: { activeCustomers } = [] } = [],
      teamMembersList: { activeUserData: { activeUsers } = [] } = [],
      accountJobsList: { activeJobData: { activeJobs } = [] } = [],
      workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions } = [] } = [],
      accountRetainersList: { activeRetainerData: { activeRetainers } = [] } = []
   } = { ...customerData };

   const {
      transaction_id,
      customer_id,
      customer_job_id,
      detailed_work_description,
      is_excess_to_subscription,
      is_transaction_billable,
      logged_for_user_id,
      unit_cost,
      transaction_date,
      transaction_type,
      general_work_description_id,
      retainer_id
   } = transactionData || {};
   // Judged against the latest saved employee: after a rule-blocked save that
   // moved the line from A to B, switching back to A is a reassignment too.
   const employeeChanged = Number(selectedItems.selectedTeamMember?.user_id) !== Number(savedPricing?.employeeId ?? logged_for_user_id);
   // A reason belongs to the employee it was entered for: every change of the
   // selected employee needs a fresh one, so neither the text saved with the
   // A-to-B move nor one typed for C carries over to a move back to A.
   const selectedEmployeeId = selectedItems.selectedTeamMember?.user_id ?? null;
   const costChangeReason = reasonDraft.employeeId !== null && Number(reasonDraft.employeeId) === Number(selectedEmployeeId) ? reasonDraft.text : '';
   useEffect(() => {
      setReasonDraft(draft => (draft.employeeId !== null && Number(draft.employeeId) === Number(selectedEmployeeId) ? draft : { employeeId: null, text: '' }));
   }, [selectedEmployeeId]);
   // With the latest saved employee selected, the reason is the saved one.
   const currentReason = employeeChanged ? costChangeReason : savedReason;

   useEffect(() => {
      if (referencesReady && transactionData?.transaction_id && initializedRecord.current !== transactionData) {
         initializedRecord.current = transactionData;
         // A loaded record has no entered duration yet.
         const { minutes: _typed, ...previousItems } = selectedItems;
         const nextSaved = {
            transactionType: transaction_type,
            quantity: Number(transactionData.quantity),
            unitCost: unit_cost,
            total: transactionData.total_transaction,
            // Not the billed hours: choosing 10 minutes for a 7-minute line
            // billed as 0.1667 h is a correction, not a revert.
            minutes: savedMinutes(transactionData),
            employeeId: logged_for_user_id
         };
         const nextItems = {
            ...previousItems,
            entityId:transactionData.billing_entity_id,
            entityLocked:true,
            transactionID: transaction_id,
            quantity: Number(transactionData.quantity),
            selectedCustomer: (activeCustomers || []).find(customer => customer.customer_id === customer_id),
            selectedJob: (activeJobs || []).find(job => job.customer_job_id === customer_job_id),
            selectedTeamMember: (activeUsers || []).find(user => user.user_id === logged_for_user_id),
            isTransactionBillable: is_transaction_billable,
            detailedJobDescription: detailed_work_description,
            isInAdditionToMonthlyCharge: is_excess_to_subscription,
            unitCost: unit_cost,
            selectedDate: savedDay(transaction_date),
            transactionType: transaction_type,
            selectedGeneralWorkDescription: (workDescriptions || []).find(workDescription => workDescription.general_work_description_id === general_work_description_id),
            selectedRetainer: (activeRetainers || []).find(retainer => retainer.retainer_id === retainer_id) || null
         };
         setSelectedItems(nextItems);
         setSavedPricing(nextSaved);
         // A refreshed record after a blocked save is the saved version.
         if (blocked && blocked.saved.transaction_id === transaction_id) setSavedKey(formKey(nextItems, savedReason, nextSaved));
      }
      // eslint-disable-next-line
   }, [transactionData, customerData, referencesReady]);

   const handleSubmit = () => {
      if (writeLock.current) return;
      clearTimeout(redirectTimer.current);
      setRejected(null);
      return submit(async () => {
         writeLock.current = true;
         try {
            await saveEdit();
         } finally {
            writeLock.current = false;
         }
      // An untouched duration validates as the saved hours; a cleared one (null) is refused.
      }, validateFinancialForm({...effectiveItems, minutes:selectedItems.minutes === undefined ? Number(selectedItems.quantity)*60 : selectedItems.minutes}, transactionType) || missingRateError || incrementError);
   };

   const saveEdit = async () => {
      if (employeeChanged && !costChangeReason.trim()) {
         setPostStatus({status:400,message:'Enter a reason for changing the employee.'});
         return;
      }
      // Snapshot of exactly what is being submitted. The form stays editable
      // while the PUT is pending, so this, not the live form, is the saved
      // version once the response arrives.
      const submittedItems = repricesTime ? withBilledHours(effectiveItems, billing.increment) : effectiveItems;
      const draftUnitCost = selectedItems.unitCost;
      const submittedReason = currentReason;
      const submittedBillableRevision = billableRevision.current;
      const dataToPost = updatePayload(submittedItems, savedPricing);
      dataToPost.costChangeReason = submittedReason;
      let postedItem;
      try { postedItem = await putEditTransaction(dataToPost, accountID, userID); }
      catch (error) {
         setRejected(blockedFromRejection(error.response?.data));
         setPostStatus({ status:error.response?.status || 500, message:error.response?.data?.message || error.message || 'Unable to save work.' });
         return;
      }

      setPostStatus(postedItem);
      if (postedItem.status !== 200) setRejected(blockedFromRejection(postedItem));
      const billableUntouched = billableRevision.current === submittedBillableRevision;

      const blockedSave = postedItem.status === 200 ? blockedFromResponse(postedItem, dataToPost) : null;
      // The submitted line is now the saved one; reverting (and employee
      // changes) are judged against it. Columns from a returned row win; with
      // no row the accepted submission is the saved version.
      const savedRow = blockedSave?.saved || {};
      const savedRate = savedRow.unit_cost ?? submittedItems.unitCost;
      const savedQuantity = Number(savedRow.quantity ?? submittedItems.quantity);
      const nextSaved = {
         transactionType: submittedItems.transactionType,
         quantity: savedQuantity,
         unitCost: savedRate,
         total: savedRow.total_transaction ?? dataToPost.totalTransaction,
         minutes: hasValue(savedRow.actual_duration_minutes)
            ? Number(savedRow.actual_duration_minutes)
            : dataToPost.minutes ?? (savedQuantity === savedPricing?.quantity ? savedPricing.minutes : hoursToMinutes(savedQuantity)),
         employeeId: submittedItems.selectedTeamMember?.user_id
      };
      if (blockedSave && !blockedSave.saved) {
         // A rule is named but no line came back: stay so the reason can be read.
         // The save succeeded as not billable, so the checkbox follows, unless
         // the user changed it while the save was pending. Other draft edits
         // made meanwhile are kept.
         if (billableUntouched) setSelectedItems(current => ({ ...current, isTransactionBillable: false }));
         // The save still moved the line (e.g. A to B): a later switch back to
         // A is a reassignment that needs a fresh reason.
         setSavedPricing(nextSaved);
         setSavedReason(submittedReason);
         setRejected(blockedSave);
         setBlocked(null);
         setCustomerData(responseListsUpdate(postedItem));
         announceTransactionsUpdated();
         return;
      }
      if (blockedSave) {
         // Saved, but a billing rule kept it unbilled. Stay on the form, show
         // the persisted billable state and offer admins "Bill anyway".
         const savedBillable = typeof blockedSave.saved.is_transaction_billable === 'boolean' ? blockedSave.saved.is_transaction_billable : false;
         const savedItems = { ...submittedItems, isTransactionBillable: savedBillable, unitCost: savedRate };
         // Keep edits made while the save was pending. The billable flag and the
         // rate follow the server only where the user didn't change them
         // meanwhile: an employee switch with untouched hours saved the new
         // employee's rate while the draft still held the old one. The rate is
         // that employee's, so it is never applied to another one chosen since.
         // The billable flag is judged by revision, so a toggle made and undone
         // while the save was pending still counts as a change.
         setSelectedItems(current => {
            let next = current;
            if (billableUntouched) next = { ...next, isTransactionBillable: savedBillable };
            const sameEmployee = Number(current.selectedTeamMember?.user_id) === Number(submittedItems.selectedTeamMember?.user_id);
            if (sameEmployee && current.unitCost === draftUnitCost) next = { ...next, unitCost: savedRate };
            return next;
         });
         setSavedPricing(nextSaved);
         setSavedReason(submittedReason);
         setSavedKey(formKey(savedItems, submittedReason, nextSaved));
         blockedSeq.current += 1;
         setBlocked({ ...blockedSave, seq: blockedSeq.current, payload: { ...dataToPost, isTransactionBillable: savedBillable } });
         setCustomerData(responseListsUpdate(postedItem));
         announceTransactionsUpdated();
         return;
      }
      if (postedItem.status === 200) setBlocked(null);

      if (postedItem.status === 200) {
         setSelectedItems(initialState);
         setCustomerData({ ...customerData, transactionsList: postedItem.transactionsList, accountRetainersList: postedItem.accountRetainersList, accountJobsList: postedItem.accountJobsList });
         // A retainer-sync warning (e.g. no matching retainer payment to keep
         // in sync) needs to actually be readable — the immediate navigate
         // below used to yank the user to the list view in the same tick,
         // before they could ever see it.
         if (postedItem.warning) {
            redirectTimer.current = setTimeout(() => {
               navigate('/work/entries');
            }, 4000);
         } else {
            setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 2000);
            navigate('/work/entries');
         }
      }
   };

   // A sent or recurring line cannot be edited, but its record stays readable below the notice.
   let lockNotice = null;
   if (transactionData?.sent_locked) lockNotice = <SentInvoiceNotice row={transactionData} />;
   else if (transactionData?.recurring_plan_id) lockNotice = <RecurringWorkNotice planId={transactionData.recurring_plan_id} />;
   if (lockNotice) {
      return (
         <Box sx={{ maxWidth: 720 }}>
            {lockNotice}
            <WorkEntryDetails
               transactionDate={transaction_date}
               customerName={(activeCustomers || []).find(customer => customer.customer_id === customer_id)?.display_name || transactionData.customer_name}
               jobDescription={(activeJobs || []).find(job => job.customer_job_id === customer_job_id)?.job_description}
               detailedJobDescription={detailed_work_description}
               teamMemberName={(activeUsers || []).find(user => user.user_id === logged_for_user_id)?.display_name}
               isInAdditionToMonthlyCharge={is_excess_to_subscription}
               isTransactionBillable={is_transaction_billable}
               transactionType={transaction_type}
               quantity={transactionData.quantity ?? 1}
               unitCost={unit_cost}
               totalTransaction={transactionData.total_transaction}
            />
         </Box>
      );
   }

   if (!referencesReady || selectedItems.transactionID !== transaction_id) return <Alert severity='info'>Loading transaction choices…</Alert>;

   return (
      <>
         <SummaryCard label='Edit work entry' sx={{ maxWidth: 720 }}>
            <Box sx={{ display: 'grid', gap: 2 }}>
               <ReclassifyWork transactionId={transaction_id} jobs={activeJobs} onChanged={()=>navigate('/work/entries')} />
               {employeeChanged && selectedEmployeeId !== null && (
                  <Grid container spacing={2}>
                     <Grid item xs={12}>
                        <TextField variant='outlined' fullWidth required size='small' sx={{ my: 1 }} label='Reason for employee change' value={costChangeReason} onChange={e => setReasonDraft({ employeeId: selectedEmployeeId, text: e.target.value })} helperText='Captures the selected employee’s cost rate for this unissued work.' />
                     </Grid>
                  </Grid>
               )}
               <InitialSelectionOptions customerData={customerData} selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

               <Grid container spacing={2}>
                  <Grid item xs={12} sm={6}>
                     <Autocomplete
                        fullWidth
                        size='small'
                        options={['Time', 'Charge']}
                        getOptionLabel={option => option || ''}
                        value={transactionType}
                        isOptionEqualToValue={(option, value) => option === value || value === ''}
                        onChange={(e, value) => setSelectedItems({ ...selectedItems, transactionType: value })}
                        renderInput={params => <TextField {...params} fullWidth size='small' label='Transaction Type' variant='outlined' />}
                     />
                  </Grid>
                  <RetainerSelection inGrid selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />
               </Grid>

               {transactionType.toUpperCase() === 'CHARGE' && <ChargeOptions customerData={customerData} selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />}

               {transactionType.toUpperCase() === 'TIME' && <TimeOptions customerData={customerData} selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} billing={billing} savedActualMinutes={hasValue(transactionData?.actual_duration_minutes) ? Number(transactionData.actual_duration_minutes) : undefined} />}

               <TransactionTotal
                  style={{ marginTop: '10px', fontSize: '18px' }}
                  amount={keepsSavedTotal(effectiveItems, savedPricing) ? Number(savedPricing.total) : priceTransaction(transactionType, effectiveItems.quantity, effectiveItems.unitCost)}
                  billable={selectedItems.isTransactionBillable}
               />

               <Box style={{ margin: '10px' }}>
                  {postStatus?.warning && (
                     <Alert severity='info' sx={{ mt: 1 }}>
                        {postStatus.warning}
                     </Alert>
                  )}
                  <BillableBlockedNotice blocked={rejected} />
                  <BillableBlockedNotice
                     key={blocked ? `${blocked.saved.transaction_id}:${blocked.seq}` : 'none'}
                     blocked={blocked}
                     guard={overrideGuard}
                     disabledReason={
                        !blocked ? null
                           : submitting ? 'Saving this line… Bill anyway is available once the save finishes.'
                           : savedKey !== null && formKey(selectedItems, currentReason, savedPricing) !== savedKey ? 'You have unsaved changes. Save or undo them first: Bill anyway acts on the saved version of this line.'
                           : null
                     }
                     onBilled={response => {
                        setBlocked(null);
                        setRejected(null);
                        setSavedKey(null);
                        setSelectedItems(s => ({ ...s, isTransactionBillable: true }));
                        setPostStatus({ status: 200, message: 'Billed anyway. This line is now billable.' });
                        setCustomerData(responseListsUpdate(response));
                        announceTransactionsUpdated();
                     }}
                  />
                  {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
                  <FormActions onCancel={() => cancelBack(navigate, '/work/entries')} primaryLabel={isTime ? 'Save time entry' : 'Save charge'} primaryType='button' onPrimary={handleSubmit} primaryDisabled={overriding} busy={submitting} />
               </Box>
            </Box>
         </SummaryCard>
      </>
   );
}
