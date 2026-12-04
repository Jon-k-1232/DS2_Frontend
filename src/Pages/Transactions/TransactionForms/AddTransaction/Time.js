import useFinancialSubmit, { validateFinancialForm } from './FormSubComponents/useFinancialSubmit';
import { priceTimeQuantity, withBilledHours } from './FormSubComponents/TimeTrackingIncrements';
import useBillingIncrement, { billingIncrementError } from './FormSubComponents/useBillingIncrement';
import React, { useState, useEffect, useContext, useMemo, useRef } from 'react';
import { Grid, Button, Typography, Alert, Box, TextField } from '@mui/material';
import dayjs from 'dayjs';
import InitialSelectionOptions from './FormSubComponents/InitialSelectionOptions';
import TimeOptions from './FormSubComponents/TimeOptions';
import TransactionTotal from './FormSubComponents/TransactionTotal';
import { formObjectForTransactionPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { postTransaction } from '../../../../Services/ApiCalls/PostCalls';
import { context } from '../../../../App';
import InformationDialog from '../../../../Components/Dialogs/InformationDialog';
import RetainerSelection from './FormSubComponents/RetainerSelection';
import BillableBlockedNotice, { announceTransactionsUpdated, blockedFromRejection, blockedFromResponse, responseListsUpdate } from '../../../../Components/BillingRules/BillableBlockedNotice';
import FormActions from '../../../../Components/Design/FormActions';

// Import your shared populateState function
import { populateState } from './FormSubComponents/SharedTransactionsFunctions';

const initialState = {
   selectedCustomer: null,
   selectedJob: null,
   selectedTeamMember: null,
   selectedGeneralWorkDescription: null,
   detailedJobDescription: '',
   selectedDate: dayjs(),
   isTransactionBillable: true,
   isInAdditionToMonthlyCharge: false,
   unitCost: 0,
   quantity: 1,
   transactionType: 'Time',
   selectedRetainer: null,
   minutes: '',
   costChangeReason: '',
   timesheetEntryID: null
};
// A blank form dated today: initialState's date is when this module loaded, which goes stale in a long session.
const emptyForm = () => ({ ...initialState, selectedDate: dayjs() });

export default function Time({
   customerData,
   setCustomerData,
   passedTransactionData = {},
   passedPostCall = postTransaction,
   onSuccess,
   submitLabel = 'Save time entry',
   secondaryButton = null,
   helperText = null,
   // Why the primary submit is not available at all, shown above the buttons.
   blockedReason = null
}) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [postStatus, setPostStatus] = useState(null);
   const { submitting, submit } = useFinancialSubmit(setPostStatus);
   const [selectedItems, setSelectedItems] = useState(emptyForm);
   // The last saved line that a billing rule kept unbilled (Bill anyway acts on it).
   const [blocked, setBlocked] = useState(null);
   // The transaction_id the notice currently shows, updated synchronously so a
   // late override completion can be matched against it.
   const blockedId = useRef(null);
   const showBlocked = next => {
      blockedId.current = next?.saved?.transaction_id ?? null;
      setBlocked(next);
   };
   // The rules named by a rejected save. Separate from `blocked`, so an earlier
   // saved line keeps its "Bill anyway".
   const [rejected, setRejected] = useState(null);

   // Destructure selectedItems
   const { unitCost, quantity } = selectedItems;
   const billing = useBillingIncrement(selectedItems.entityId);

   const suggestionDetails = useMemo(() => {
      const aiSuggestion = passedTransactionData?.ai_suggestion || {};
      const workDescriptions = customerData?.workDescriptionsList?.activeWorkDescriptionsData?.workDescriptions || [];
      const matchedWorkDescription = workDescriptions.find(work => work.general_work_description_id === aiSuggestion?.suggested_general_work_description_id);

      return {
         customer: '',
         category: '',
         generalWorkDescription: matchedWorkDescription?.general_work_description || aiSuggestion?.suggested_category || '',
         notes: '',
         confidence: aiSuggestion?.ai_confidence || null,
         reason: '',
         source: aiSuggestion?.source || 'ai'
      };
   }, [passedTransactionData?.ai_suggestion, customerData?.workDescriptionsList?.activeWorkDescriptionsData?.workDescriptions]);

   useEffect(() => {
      // Only run once on mount
      const newState = populateState(passedTransactionData, customerData, emptyForm());
      setSelectedItems(newState);
      // eslint-disable-next-line
   }, []);

   const employeeChanged = passedTransactionData.timesheet_entry_id && passedTransactionData.user_id && selectedItems.selectedTeamMember && Number(passedTransactionData.user_id) !== Number(selectedItems.selectedTeamMember.user_id);
   const employeeReasonError = employeeChanged && !selectedItems.costChangeReason?.trim() ? 'Enter a reason for changing the employee.' : null;

   const handleSubmit = () => {
      setRejected(null);
      return submit(async () => {
         // Billed hours come from the selected business's record, checked below.
         const dataToPost = formObjectForTransactionPost(withBilledHours(selectedItems, billing.increment), loggedInUser);
         let postedItem;
         try {
            postedItem = await passedPostCall(dataToPost, accountID, userID);
         } catch (error) {
            setRejected(blockedFromRejection(error.response?.data));
            throw error;
         }
         setPostStatus(postedItem);
         if (postedItem.status !== 200) setRejected(blockedFromRejection(postedItem));

         if (postedItem.status === 200) {
            showBlocked(blockedFromResponse(postedItem, dataToPost));
            setSelectedItems(emptyForm());
            // Only the lists the response returned, applied to the CURRENT
            // workspace: an update that landed while the POST was pending survives.
            setCustomerData(responseListsUpdate(postedItem));
            // Broadcast a lightweight event so any listeners (e.g., TransactionsGrid) can refetch current page
            announceTransactionsUpdated();
            if (onSuccess) {
               onSuccess();
            }
         }
      }, employeeReasonError || validateFinancialForm(selectedItems, 'Time') || billingIncrementError(billing, selectedItems.entityId));
   };

   return (
      <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2 }}>
         <InformationDialog dialogText={dialogText} dialogTitle='Time entry help' toolTipText='Info' buttonLocation={{ position: 'absolute', top: '1em', right: '1em', cursor: 'pointer' }} />

         {/* Removed AI reason/confidence informational alert per requirements */}

         <InitialSelectionOptions
            customerData={customerData}
            setCustomerData={data => setCustomerData(data)}
            selectedItems={selectedItems}
            setSelectedItems={data => setSelectedItems(data)}
            initialState={initialState}
         />

         <RetainerSelection selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

         <TimeOptions
            customerData={customerData}
            selectedItems={selectedItems}
            setSelectedItems={data => setSelectedItems(data)}
            billing={billing}
            fieldSuggestions={{ generalWorkDescription: suggestionDetails.generalWorkDescription, confidence: suggestionDetails.confidence }}
         />

         {employeeChanged && (
            <Grid container spacing={2}>
               <Grid item xs={12}>
                  <TextField fullWidth required variant='outlined' size='small' label='Reason for employee change' value={selectedItems.costChangeReason || ''} onChange={e => setSelectedItems(prev => ({...prev, costChangeReason:e.target.value}))} helperText='Captures the selected employee’s cost rate for this work.' />
               </Grid>
            </Grid>
         )}

         <TransactionTotal amount={priceTimeQuantity(quantity, unitCost)} billable={selectedItems.isTransactionBillable} />

         <Box>
            {blockedReason && <Alert severity='error' sx={{ mb: 1 }}>{blockedReason}</Alert>}
            {helperText && (
               <Typography variant='caption' color='text.secondary' sx={{ display: 'block', mt: 0.75 }}>
                  {helperText}
               </Typography>
            )}
            <BillableBlockedNotice blocked={rejected} />
            <BillableBlockedNotice
               key={blocked?.saved?.transaction_id || 'none'}
               blocked={blocked}
               disabledReason={submitting ? 'Saving a new line… Bill anyway is available once the save finishes.' : null}
               onBilled={(response, transactionId) => {
                  // An earlier line's override finished after a newer line
                  // replaced it: ignore it entirely (notice, status, workspace
                  // and grid refresh all belong to the newer line).
                  if (transactionId !== blockedId.current) return;
                  showBlocked(null);
                  setPostStatus({ status: 200, message: 'Billed anyway. This line is now billable.' });
                  setCustomerData(responseListsUpdate(response));
                  announceTransactionsUpdated();
               }}
            />
            {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'} sx={{ mt: 1 }}>{postStatus.message}</Alert>}
            <FormActions
               primaryLabel={submitLabel}
               primaryType='button'
               onPrimary={handleSubmit}
               primaryDisabled={Boolean(blockedReason)}
               busy={submitting}
               extra={secondaryButton && (
                  <Button
                     onClick={() => employeeReasonError ? setPostStatus({status:400,message:employeeReasonError}) : secondaryButton.onClick?.(selectedItems)}
                     variant={secondaryButton.variant || 'outlined'}
                     disabled={secondaryButton.disabled}
                  >
                     {secondaryButton.label}
                  </Button>
               )}
            />
         </Box>
      </Box>
   );
}

const dialogText = [
   `To input time, select a client, job, and team member first. The dollar amount and time are calculated based on the team member's billing rate.`,
   'Work completed on the job will not appear on the bill. This is used to provide additional context of what the job entailed in one sentence length.'
];
