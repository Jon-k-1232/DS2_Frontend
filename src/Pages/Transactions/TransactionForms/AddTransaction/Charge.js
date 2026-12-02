import useFinancialSubmit, { validateFinancialForm } from './FormSubComponents/useFinancialSubmit';
import { priceQuantity } from './FormSubComponents/TimeTrackingIncrements';
import React, { useState, useContext, useRef } from 'react';
import { Box, Alert } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import TransactionTotal from './FormSubComponents/TransactionTotal';
import InitialSelectionOptions from './FormSubComponents/InitialSelectionOptions';
import RetainerSelection from './FormSubComponents/RetainerSelection';
import { postTransaction } from '../../../../Services/ApiCalls/PostCalls';
import ChargeOptions from './FormSubComponents/ChargeOptions';
import { formObjectForTransactionPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import dayjs from 'dayjs';
import { context } from '../../../../App';
import BillableBlockedNotice, { announceTransactionsUpdated, blockedFromRejection, blockedFromResponse, responseListsUpdate } from '../../../../Components/BillingRules/BillableBlockedNotice';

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
   transactionType: 'Charge',
   selectedRetainer: null
};

export default function Charge({ customerData, setCustomerData }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [postStatus, setPostStatus] = useState(null);
   const { submitting, submit } = useFinancialSubmit(setPostStatus);
   const [selectedItems, setSelectedItems] = useState(initialState);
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
   const { unitCost, quantity } = selectedItems;

   const handleSubmit = () => {
      setRejected(null);
      return submit(async () => {
         const dataToPost = formObjectForTransactionPost(selectedItems, loggedInUser, 'Charge');
         let postedItem;
         try {
            postedItem = await postTransaction(dataToPost, accountID, userID);
         } catch (error) {
            setRejected(blockedFromRejection(error.response?.data));
            throw error;
         }

         setPostStatus(postedItem);
         if (postedItem.status !== 200) setRejected(blockedFromRejection(postedItem));

         if (postedItem.status === 200) {
            showBlocked(blockedFromResponse(postedItem, dataToPost));
            setSelectedItems(initialState);
            // Only the lists the response returned, applied to the CURRENT
            // workspace: an update that landed while the POST was pending survives.
            setCustomerData(responseListsUpdate(postedItem));
            // Same event Time sends, so the transactions grid reloads its current page.
            announceTransactionsUpdated();
         }
      }, validateFinancialForm(selectedItems, 'Charge'));
   };

   return (
      <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2 }}>
         <InitialSelectionOptions
            customerData={customerData}
            setCustomerData={data => setCustomerData(data)}
            selectedItems={selectedItems}
            setSelectedItems={data => setSelectedItems(data)}
            initialState={initialState}
         />

         <RetainerSelection selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

         <ChargeOptions customerData={customerData} selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

         <TransactionTotal amount={priceQuantity(quantity, unitCost)} billable={selectedItems.isTransactionBillable} />

         <Box>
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
            {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
            <FormActions primaryLabel='Save charge' primaryType='button' onPrimary={handleSubmit} busy={submitting} />
         </Box>
      </Box>
   );
}
