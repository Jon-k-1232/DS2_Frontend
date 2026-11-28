import RecurringWorkNotice from '../../../../Components/RecurringWorkNotice';
import ReclassifyWork from '../../../../Components/BillingEntities/ReclassifyWork';
import useFinancialSubmit, { validateFinancialForm } from '../AddTransaction/FormSubComponents/useFinancialSubmit';
import { priceQuantity } from '../AddTransaction/FormSubComponents/TimeTrackingIncrements';
import SentInvoiceNotice from '../../../../Components/SentInvoiceNotice';
import React, { useState, useContext, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { context } from '../../../../App';
import { TextField, Typography, Autocomplete, Box, Alert, Button } from '@mui/material';
import InitialSelectionOptions from '../AddTransaction/FormSubComponents/InitialSelectionOptions';
import ChargeOptions from '../AddTransaction/FormSubComponents/ChargeOptions';
import TimeOptions from '../AddTransaction/FormSubComponents/TimeOptions';
import RetainerSelection from '../AddTransaction/FormSubComponents/RetainerSelection';
import { putEditTransaction } from '../../../../Services/ApiCalls/PutCalls';
import { formObjectForTransactionPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { formatTotal } from '../../../../Services/SharedFunctions';
import BillableBlockedNotice, { announceTransactionsUpdated, blockedFromResponse, responseListsUpdate } from '../../../../Components/BillingRules/BillableBlockedNotice';

import dayjs from 'dayjs';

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

export default function EditTransaction({ customerData, setCustomerData, transactionData }) {
   const navigate = useNavigate();
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [selectedItems, setSelectedItems] = useState(initialState);
   const [postStatus, setPostStatus] = useState(null);
   const [costChangeReason, setCostChangeReason] = useState('');
   const { submitting, submit } = useFinancialSubmit(setPostStatus);
   const initializedRecord = useRef(null);
   // After a save that a billing rule kept unbilled: the saved line and a
   // fingerprint of the form as saved, so newer unsaved edits are never
   // silently dropped by "Bill anyway" (which acts on the saved version).
   const [blocked, setBlocked] = useState(null);
   const [savedKey, setSavedKey] = useState(null);
   const blockedSeq = useRef(0);
   // One in-flight guard for every write to this line: an ordinary Submit and
   // "Bill anyway" can never overlap (otherwise the final billable state would
   // depend on which PUT the server applied last).
   const writeLock = useRef(false);
   const [overriding, setOverriding] = useState(false);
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
   const formKey = (items, reason) => JSON.stringify({ ...formObjectForTransactionPost(items, loggedInUser), costChangeReason: reason || '' });
   const referencesReady = [
      customerData?.customersList?.activeCustomerData?.activeCustomers,
      customerData?.teamMembersList?.activeUserData?.activeUsers,
      customerData?.accountJobsList?.activeJobData?.activeJobs,
      customerData?.workDescriptionsList?.activeWorkDescriptionsData?.workDescriptions
   ].every(Array.isArray);

   const { quantity, unitCost, transactionType } = selectedItems;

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

   useEffect(() => {
      if (referencesReady && transactionData?.transaction_id && initializedRecord.current !== transactionData) {
         initializedRecord.current = transactionData;
         const nextItems = {
            ...selectedItems,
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
            selectedDate: dayjs(transaction_date),
            transactionType: transaction_type,
            selectedGeneralWorkDescription: (workDescriptions || []).find(workDescription => workDescription.general_work_description_id === general_work_description_id),
            selectedRetainer: (activeRetainers || []).find(retainer => retainer.retainer_id === retainer_id) || null
         };
         setSelectedItems(nextItems);
         // A refreshed record after a blocked save is the saved version.
         if (blocked && blocked.saved.transaction_id === transaction_id) setSavedKey(formKey(nextItems, costChangeReason));
      }
      // eslint-disable-next-line
   }, [transactionData, customerData, referencesReady]);

   const handleSubmit = () => {
      if (writeLock.current) return;
      return submit(async () => {
         writeLock.current = true;
         try {
            await saveEdit();
         } finally {
            writeLock.current = false;
         }
      }, validateFinancialForm({...selectedItems, minutes:selectedItems.minutes ?? Number(selectedItems.quantity)*60}, transactionType));
   };

   const saveEdit = async () => {
      if (Number(selectedItems.selectedTeamMember?.user_id) !== Number(logged_for_user_id) && !costChangeReason.trim()) {
         setPostStatus({status:400,message:'Enter a reason for changing the employee.'});
         return;
      }
      // Snapshot of exactly what is being submitted. The form stays editable
      // while the PUT is pending, so this, not the live form, is the saved
      // version once the response arrives.
      const submittedItems = selectedItems;
      const submittedReason = costChangeReason;
      const dataToPost = formObjectForTransactionPost(submittedItems, loggedInUser);
      dataToPost.costChangeReason = submittedReason;
      let postedItem;
      try { postedItem = await putEditTransaction(dataToPost, accountID, userID); }
      catch (error) { setPostStatus({ status:error.response?.status || 500, message:error.response?.data?.message || error.message || 'Unable to save work.' }); return; }

      setPostStatus(postedItem);

      const blockedSave = postedItem.status === 200 ? blockedFromResponse(postedItem, dataToPost) : null;
      if (blockedSave) {
         // Saved, but a billing rule kept it unbilled. Stay on the form, show
         // the persisted billable state and offer admins "Bill anyway".
         const savedBillable = typeof blockedSave.saved.is_transaction_billable === 'boolean' ? blockedSave.saved.is_transaction_billable : false;
         const savedItems = { ...submittedItems, isTransactionBillable: savedBillable };
         // Keep edits made while the save was pending. Only the billable flag
         // follows the server, and only if the user didn't change it meanwhile.
         setSelectedItems(current => (
            current.isTransactionBillable === submittedItems.isTransactionBillable
               ? { ...current, isTransactionBillable: savedBillable }
               : current
         ));
         setSavedKey(formKey(savedItems, submittedReason));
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
            setTimeout(() => {
               setPostStatus(null);
               navigate('/work/entries');
            }, 4000);
         } else {
            setTimeout(() => setPostStatus(null), 2000);
            navigate('/work/entries');
         }
      }
   };

   if (transactionData?.sent_locked) return <SentInvoiceNotice row={transactionData} />;
   if (transactionData?.recurring_plan_id) return <RecurringWorkNotice planId={transactionData.recurring_plan_id} />;

   if (!referencesReady || selectedItems.transactionID !== transaction_id) return <Alert severity='info'>Loading transaction choices…</Alert>;

   return (
      <>
         <Box style={{ width: 'fit-content' }}>
            <ReclassifyWork transactionId={transaction_id} jobs={activeJobs} onChanged={()=>navigate('/work/entries')} />
            {Number(selectedItems.selectedTeamMember?.user_id) !== Number(logged_for_user_id) && <TextField fullWidth required label='Reason for employee change' value={costChangeReason} onChange={e => setCostChangeReason(e.target.value)} helperText='Captures the selected employee’s cost rate for this unissued work.' />}
            <InitialSelectionOptions customerData={customerData} selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

            <Autocomplete
               size='small'
               sx={{ width: '100%', maxWidth: 350, marginTop: '10px' }}
               options={['Time', 'Charge']}
               getOptionLabel={option => option || ''}
               value={transactionType}
               isOptionEqualToValue={(option, value) => option === value || value === ''}
               onChange={(e, value) => setSelectedItems({ ...selectedItems, transactionType: value })}
               renderInput={params => <TextField {...params} label='Transaction Type' variant='standard' />}
            />

            <RetainerSelection selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

            {transactionType.toUpperCase() === 'CHARGE' && <ChargeOptions customerData={customerData} selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />}

            {transactionType.toUpperCase() === 'TIME' && <TimeOptions customerData={customerData} selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />}

            <Typography style={{ marginTop: '10px', fontSize: '18px' }} variant='body1'>
               Total: {formatTotal(priceQuantity(quantity, unitCost))}
            </Typography>

            <Box style={{ margin: '10px', textAlign: 'center' }}>
               <Button onClick={handleSubmit} disabled={submitting || overriding}>{submitting ? 'Submitting…' : 'Submit'}</Button>
               {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
               {postStatus?.warning && (
                  <Alert severity='info' sx={{ mt: 1 }}>
                     {postStatus.warning}
                  </Alert>
               )}
               <BillableBlockedNotice
                  key={blocked ? `${blocked.saved.transaction_id}:${blocked.seq}` : 'none'}
                  blocked={blocked}
                  guard={overrideGuard}
                  disabledReason={
                     !blocked ? null
                        : submitting ? 'Saving this line… Bill anyway is available once the save finishes.'
                        : savedKey !== null && formKey(selectedItems, costChangeReason) !== savedKey ? 'You have unsaved changes. Submit or undo them first: Bill anyway acts on the saved version of this line.'
                        : null
                  }
                  onBilled={response => {
                     setBlocked(null);
                     setSavedKey(null);
                     setSelectedItems(s => ({ ...s, isTransactionBillable: true }));
                     setPostStatus({ status: 200, message: 'Billed anyway. This line is now billable.' });
                     setCustomerData(responseListsUpdate(response));
                     announceTransactionsUpdated();
                  }}
               />
            </Box>
         </Box>
      </>
   );
}
