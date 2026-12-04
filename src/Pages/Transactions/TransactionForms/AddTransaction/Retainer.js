import { formatMoney } from '../../../../Components/Design/gridFormatters';
import useFinancialSubmit, { validateFinancialForm } from './FormSubComponents/useFinancialSubmit';
import React, { useState, useContext } from 'react';
import { Grid, Box, Typography, Alert, Stack, Autocomplete, TextField } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import InitialSelectionOptions from './FormSubComponents/InitialSelectionOptions';
import { postNewRetainer } from '../../../../Services/ApiCalls/PostCalls';
import PaymentOptions from './FormSubComponents/PaymentOptions';
import { formObjectForRetainerPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import dayjs from 'dayjs';
import { context } from '../../../../App';

const initialState = {
   entityId: null,
   selectedCustomer: null,
   detailedJobDescription: '',
   selectedDate: dayjs(),
   isTransactionBillable: true,
   unitCost: '',
   quantity: 1,
   formOfPayment: null,
   paymentReferenceNumber: '',
   typeOfHold: null,
   note: '',
   displayName: ''
};

export default function Retainer({ customerData, setCustomerData, onSaved }) {
   const { loggedInUser } = useContext(context);
   const { accountID, userID } = loggedInUser;

   const [postStatus, setPostStatus] = useState(null);
   const { submitting, submit } = useFinancialSubmit(setPostStatus);
   const [selectedItems, setSelectedItems] = useState(initialState);
   const { unitCost, quantity } = selectedItems;

   const handleSubmit = () => submit(async () => {
      const dataToPost = formObjectForRetainerPost(selectedItems, loggedInUser);
      const postedItem = await postNewRetainer(dataToPost, accountID, userID);

      setPostStatus(postedItem);

      if (postedItem.status === 200) {
         setSelectedItems(initialState);
         setCustomerData({ ...customerData, accountRetainersList: postedItem.accountRetainersList });
         onSaved?.(postedItem.message || 'Retainer saved.');
      }
   }, validateFinancialForm(selectedItems, 'Retainer'));

   return (
      <>
         <Box sx={{ display: 'grid', gap: 3 }}>
            <InitialSelectionOptions customerData={customerData} selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} page='Retainer' showTeamMember={false} initialState={initialState} />

            <PaymentOptions selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} page='NewRetainer' />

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
               <Typography>Total: {formatMoney(quantity * (Math.abs(Number(unitCost)) || 0))}</Typography>
            </Stack>

            <Box>
               {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
               <FormActions primaryLabel='Save retainer' primaryType='button' onPrimary={handleSubmit} busy={submitting} />
            </Box>
         </Box>
      </>
   );
}
