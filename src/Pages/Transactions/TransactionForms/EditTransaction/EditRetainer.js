import { shownAmount, isPositiveAmount, isNonnegativeAmount, nonnegativeAmountMessage, positiveAmountMessage } from '../../../../utils/moneyInput';
import { formatMoney } from '../../../../Components/Design/gridFormatters';
import SentInvoiceNotice from '../../../../Components/SentInvoiceNotice';
import React, { useState, useContext, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import cancelBack from '../../../Customer/CustomerForms/cancelBack';
import { Grid, Box, Typography, Alert, Stack, Autocomplete, TextField } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import InitialSelectionOptions from '../AddTransaction/FormSubComponents/InitialSelectionOptions';
import { postEditRetainer } from '../../../../Services/ApiCalls/PutCalls';
import PaymentOptions from '../AddTransaction/FormSubComponents/PaymentOptions';
import { formObjectForRetainerPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import dayjs from 'dayjs';
import { context } from '../../../../App';

const initialState = {
   selectedCustomer: null,
   detailedJobDescription: '',
   selectedDate: dayjs(),
   isTransactionBillable: true,
   unitCost: 0,
   currentAmount: 0,
   quantity: 1,
   formOfPayment: null,
   paymentReferenceNumber: '',
   typeOfHold: null,
   note: '',
   displayName: ''
};

export default function EditRetainer({ customerData, setCustomerData, retainerData }) {
   const navigate = useNavigate();
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [saving, setSaving] = useState(false);
   const [postStatus, setPostStatus] = useState(null);
   const [selectedItems, setSelectedItems] = useState(initialState);
   const { quantity } = selectedItems;
   const activeCustomers = customerData?.customersList?.activeCustomerData?.activeCustomers || [];

   const {
      account_id,
      created_at,
      current_amount,
      customer_id,
      form_of_payment,
      is_retainer_active,
      note,
      parent_retainer_id,
      payment_reference_number,
      retainer_id,
      starting_amount,
      type_of_hold,
      display_name
   } = retainerData || {};

   useEffect(() => {
      if (retainerData && Object.keys(retainerData).length) {
         setSelectedItems({
            ...selectedItems,
            entityId:retainerData.billing_entity_id,
            entityLocked:true,
            accountID: account_id,
            retainerID: retainer_id,
            parentRetainerID: parent_retainer_id,
            selectedCustomer: activeCustomers.find(customer => customer.customer_id === customer_id),
            selectedDate: dayjs(created_at),
            isTransactionBillable: is_retainer_active,
            // Saved retainers are negative credits; the form deals only in positive amounts.
            unitCost: shownAmount(starting_amount),
            currentAmount: shownAmount(current_amount),
            quantity: 1,
            formOfPayment: form_of_payment,
            paymentReferenceNumber: payment_reference_number,
            typeOfHold: type_of_hold,
            note,
            displayName: display_name
         });
      }
      // eslint-disable-next-line
   }, [retainerData]);

   const handleSubmit = async () => {
      // Either field may be cleared while typing, but a blank or non-numeric amount must never reach the API.
      // The starting amount must be at least $0.01, as on the create form. An explicit 0 remaining
      // (a used-up retainer) is a real amount and is allowed.
      if (!isPositiveAmount(selectedItems.unitCost)) {
         setPostStatus({ status: 400, message: positiveAmountMessage });
         return;
      }
      if (!isNonnegativeAmount(selectedItems.currentAmount)) {
         setPostStatus({ status: 400, message: nonnegativeAmountMessage });
         return;
      }
      const dataToPost = formObjectForRetainerPost(selectedItems, loggedInUser);
      setSaving(true);
      let postedItem;
      try {
         postedItem = await postEditRetainer(dataToPost, accountID, userID);
      } finally {
         setSaving(false);
      }

      setPostStatus(postedItem);

      if (postedItem.status === 200) {
         setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 2000);
         setSelectedItems(initialState);
         setCustomerData({ ...customerData, accountRetainersList: postedItem.accountRetainersList });
         navigate('/payments/retainers');
      }
   };

   if (retainerData?.sent_locked) return <SentInvoiceNotice row={retainerData} />;

   return (
      <>
         <Box sx={{ display: 'grid', gap: 3 }}>
            <InitialSelectionOptions customerData={customerData} selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} page='Retainer' showTeamMember={false} initialState={initialState} />

            <Grid container spacing={2}>
               <Grid item xs={12} sm={6}>
                  <TextField
                     fullWidth
                     variant='outlined'
                     size='small'
                     type='string'
                     label='Label of retainer or payment'
                     value={selectedItems.displayName}
                     onChange={e => setSelectedItems({ ...selectedItems, displayName: e.target.value })}
                  />
               </Grid>
               <Grid item xs={12}>
                  <PaymentOptions selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} page='editRetainer' />
               </Grid>
               <Grid item xs={12} sm={6}>
                  <Autocomplete
                     fullWidth
                     required
                     size='small'
                     value={selectedItems.typeOfHold}
                     onChange={(e, value) => setSelectedItems({ ...selectedItems, typeOfHold: value })}
                     getOptionLabel={option => (option ? option.toString() : undefined)}
                     options={['Retainer', 'Prepayment']}
                     renderInput={params => <TextField {...params} fullWidth size='small' label='Type of hold' variant='outlined' />}
                  />
               </Grid>
               <Grid item xs={12}>
                  <TextField fullWidth variant='outlined' size='small' type='string' label='Note' value={selectedItems.note} onChange={e => setSelectedItems({ ...selectedItems, note: e.target.value })} />
               </Grid>
            </Grid>

            <Stack spacing={2}>
               <Typography>Total: {formatMoney(quantity * (Math.abs(Number(selectedItems.currentAmount)) || 0))}</Typography>
            </Stack>

            <Box>
               {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
               <FormActions busy={saving} onCancel={() => cancelBack(navigate, '/payments/retainers')} primaryLabel='Save retainer' primaryType='button' onPrimary={handleSubmit} />
            </Box>
         </Box>
      </>
   );
}
