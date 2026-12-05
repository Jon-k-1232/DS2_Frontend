import AdminAdjustment from '../../../../Components/AdminAdjustment';
import useFinancialSubmit, { validateFinancialForm } from './FormSubComponents/useFinancialSubmit';
import React, { useState, useContext } from 'react';
import { Grid, Box, Typography, Alert } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import InitialSelectionOptions from './FormSubComponents/InitialSelectionOptions';
import { postNewWriteOff } from '../../../../Services/ApiCalls/PostCalls';
import WriteOffOptions from './FormSubComponents/WriteOffOptions';
import { formObjectForWriteOffPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import dayjs from 'dayjs';
import { context } from '../../../../App';
import usePreferredPaymentEntity from './FormSubComponents/usePreferredPaymentEntity';
import InformationDialog from '../../../../Components/Dialogs/InformationDialog';
import { formatMoney } from '../../../../Components/Design/gridFormatters';
import InvoiceDropWithInvoiceAmounts from '../../../../Components/InitialSelectionOptions/InitialSelectionForms/InvoiceDropWithInvoiceAmounts';
import JobDropWithCurrentCycleJobAmount from '../../../../Components/InitialSelectionOptions/InitialSelectionForms/JobDropWithCurrentCycleJobAmount';

const initialState = {
   selectedCustomer: null,
   selectedInvoice: null,
   selectedJob: null,
   writeoffReason: '',
   selectedDate: dayjs(),
   unitCost: '',
   quantity: 1
};

// `defaultEntityId` is the business selected in the page's picker, if any. The business is that one, else the
// account default, and the only business where the chosen client has an open statement wins over both.
function WriteOffForm({ customerData, setCustomerData, onSaved, defaultEntityId }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [postStatus, setPostStatus] = useState(null);
   const { submitting, submit } = useFinancialSubmit(setPostStatus);
   const [selectedItems, setSelectedItems] = useState(initialState);

   const { unitCost, quantity } = selectedItems;
   const customerId = selectedItems.selectedCustomer?.customer_id;
   const business = usePreferredPaymentEntity(customerId);

   const handleSubmit = () => submit(async () => {
      const dataToPost = formObjectForWriteOffPost(selectedItems, loggedInUser);
      const postedItem = await postNewWriteOff(dataToPost, accountID, userID);

      setPostStatus(postedItem);

      if (postedItem.status === 200) {
         setSelectedItems(initialState);
         setCustomerData({ ...customerData, writeOffsList: postedItem.writeOffsList, invoicesList: postedItem.invoicesList });
         onSaved?.(postedItem.message || 'Write-off saved.');
      }
   }, validateFinancialForm(selectedItems, 'WriteOff'));

   return (
      <>
         <Box sx={{ display: 'grid', gap: 3 }}>
            <InformationDialog dialogText={helpText} dialogTitle='Write-off help' toolTipText={'Info'} buttonLocation={{ position: 'absolute', top: '1em', right: '1em', cursor: 'pointer' }} />

            <InitialSelectionOptions
               customerData={customerData}
               setCustomerData={data => setCustomerData(data)}
               selectedItems={selectedItems}
               setSelectedItems={data => setSelectedItems(data)}
               initialState={initialState}
               page='WriteOff'
               showTeamMember={false}
               preferredEntityId={business.preferredId || defaultEntityId}
               awaitingPreferredEntity={Boolean(customerId) && (business.pending || Boolean(business.error))}
            >
               <Grid item xs={12} sm={6}>
                  <InvoiceDropWithInvoiceAmounts
                     variant='outlined'
                     customerData={customerData}
                     selectedItems={selectedItems}
                     setSelectedItems={data => setSelectedItems(data)}
                     dropDownPlaceholderText={'Select prior invoice'}
                     helperText={'For previously invoiced amounts, select an invoice with an outstanding invoice.'}
                  />
               </Grid>
               <Grid item xs={12} sm={6}>
                  <JobDropWithCurrentCycleJobAmount
                     variant='outlined'
                     customerData={customerData}
                     selectedItems={selectedItems}
                     setSelectedItems={data => setSelectedItems(data)}
                     dropDownPlaceholderText={'Select current cycle job'}
                     helperText={'For not yet invoiced amounts, select a job with an outstanding invoice.'}
                  />
               </Grid>
            </InitialSelectionOptions>

            <WriteOffOptions selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

            <Typography>Total: {formatMoney(quantity * Math.abs(unitCost))}</Typography>

            <Box>
               {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
               <FormActions primaryLabel='Save write-off' primaryType='button' onPrimary={handleSubmit} busy={submitting} />
            </Box>
         </Box>
      </>
   );
}

const helpText = [
   'Only admins may create, edit or remove write-offs and adjustments.',
   'For a finalized invoice, use Credit memo or Void and rebill from invoice detail. Unissued work may be edited from the Work entries register.',
   'You can either write off a portion or the entire amount of a job as long as the job has an outstanding amount for the current billing cycle.',
   'Definition of a write-off: The inability to collect payment from a client for a job that has been completed.',
   'When writing off a prior amount (an invoice) you need to include the invoice number in the reason field.',
   'An invoice write-off will always show on the bill and be visible to the client.',
   `'Reasons' will be visible to the client on the bill.`
];

export default function WriteOff(props){return <AdminAdjustment><WriteOffForm {...props}/></AdminAdjustment>;}
