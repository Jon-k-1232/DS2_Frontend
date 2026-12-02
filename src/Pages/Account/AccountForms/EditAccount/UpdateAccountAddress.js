import { useState, useEffect, useRef } from 'react';
import { Grid, Stack, Alert, TextField } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import { putUpdateAccountAddress } from '../../../../Services/ApiCalls/PutCalls';
import { fetchAccountInformation } from '../../../../Services/ApiCalls/FetchCalls';
import { formObjectForAccountAddressUpdate } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import AddressTypeSelections from '../../../Customer/CustomerForms/AddCustomer/FormSubComponents/AddressTypeSelections';
import StateField from '../../../Customer/CustomerForms/AddCustomer/FormSubComponents/StateField';
import { useContext } from 'react';
import { context } from '../../../../App';

const initialState = {
   accountInfoID: null,
   customerStreet: '',
   customerCity: '',
   customerState: '',
   customerZip: '',
   customerPhone: '',
   customerEmail: '',
   isThisAddressActive: true,
   isCustomerAddressActive: true,
   isCustomerPhysicalAddress: true,
   isCustomerBillingAddress: true,
   isCustomerMailingAddress: true
};

export default function UpdateAccountAddress() {
   const { loggedInUser } = useContext(context);
   const { accountID, userID, token } = useContext(context).loggedInUser;

   const [postStatus, setPostStatus] = useState(null);
   const [selectedItems, setSelectedItems] = useState(initialState);
   const [submitting, setSubmitting] = useState(false);
   const savedAddress = useRef(initialState);
   const statusTimer = useRef(null);

   useEffect(() => () => clearTimeout(statusTimer.current), []);

   // account_information rows are matched by account_info_id AND account_id on
   // update (account-service.js updateAccountInformation) — without the
   // existing row's id the update matches nothing and silently no-ops, so the
   // current address is loaded (and prefilled) before the form can submit.
   useEffect(() => {
      if (!accountID || !userID) return;
      let cancelled = false;
      const loadCurrentAddress = async () => {
         const response = await fetchAccountInformation(accountID, userID, token);
         const accountData = response?.account?.accountData;
         if (cancelled || !accountData) return;
         const saved = {
            ...initialState,
            accountInfoID: accountData.account_info_id,
            customerStreet: accountData.account_street || '',
            customerCity: accountData.account_city || '',
            customerState: accountData.account_state || '',
            customerZip: accountData.account_zip || '',
            customerPhone: accountData.account_phone || '',
            customerEmail: accountData.account_email || '',
            isThisAddressActive: accountData.is_this_address_active ?? true,
            isCustomerPhysicalAddress: accountData.is_account_physical_address ?? true,
            isCustomerBillingAddress: accountData.is_account_billing_address ?? true,
            isCustomerMailingAddress: accountData.is_account_mailing_address ?? true
         };
         savedAddress.current = saved;
         setSelectedItems(saved);
      };
      loadCurrentAddress();
      return () => {
         cancelled = true;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [accountID, userID, token]);

   const handleSubmit = async () => {
      if (submitting) return;
      if (!selectedItems.accountInfoID) {
         setPostStatus({ status: 400, message: 'Current account address is still loading — please try again in a moment.' });
         return;
      }
      setSubmitting(true);
      // A new save owns the status line: the previous confirmation's timer must
      // not clear whatever this save reports.
      clearTimeout(statusTimer.current);
      try {
         const dataToPost = formObjectForAccountAddressUpdate({ ...selectedItems, accountID }, loggedInUser);
         const postedItem = await putUpdateAccountAddress(dataToPost, accountID, userID);

         setPostStatus(postedItem);
         // The saved values stay in the inputs; only the confirmation is timed.
         if (postedItem.status === 200) {
            savedAddress.current = selectedItems;
            statusTimer.current = setTimeout(() => setPostStatus(null), 4000);
         }
      } catch (error) {
         const message = error?.response?.data?.message || error?.message || 'Unable to save the address.';
         setPostStatus({ status: error?.response?.status || 500, message });
      } finally {
         setSubmitting(false);
      }
   };

   const addressField = (key, label, type, inputProps) => (
      <TextField
         size='small'
         fullWidth
         variant='outlined'
         type={type}
         inputProps={inputProps}
         label={label}
         value={selectedItems[key]}
         onChange={e => setSelectedItems(otherItems => ({ ...otherItems, [key]: e.target.value }))}
      />
   );

   return (
      <>
         <Stack useFlexGap spacing={3}>
            <Grid container spacing={2}>
               <Grid item xs={12} sm={6}>
                  {addressField('customerStreet', 'Street address')}
               </Grid>
               <Grid item xs={12} sm={6}>
                  {addressField('customerCity', 'City')}
               </Grid>
               <Grid item xs={12} sm={6}>
                  <StateField
                     fullWidth
                     size='small'
                     variant='outlined'
                     value={selectedItems.customerState}
                     onChange={next => setSelectedItems(otherItems => ({ ...otherItems, customerState: next }))}
                  />
               </Grid>
               <Grid item xs={12} sm={6}>
                  {addressField('customerZip', 'Zip', 'text', { inputMode: 'numeric', maxLength: 10 })}
               </Grid>
               <Grid item xs={12} sm={6}>
                  {addressField('customerPhone', 'Phone', 'tel')}
               </Grid>
               <Grid item xs={12} sm={6}>
                  {addressField('customerEmail', 'Email', 'email')}
               </Grid>
            </Grid>
            <Stack>
               <AddressTypeSelections selectedItems={selectedItems} setSelectedItems={setSelectedItems} />
            </Stack>
            {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
         </Stack>
         <FormActions onCancel={() => { setSelectedItems(savedAddress.current); setPostStatus(null); }} primaryLabel='Save address' primaryType='button' onPrimary={handleSubmit} busy={submitting} />
      </>
   );
}
