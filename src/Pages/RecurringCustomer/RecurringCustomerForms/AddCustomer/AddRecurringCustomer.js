import EntityPicker from '../../../../Components/BillingEntities/EntityPicker';
import React, { useState } from 'react';
import { Alert, Grid } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import { formObjectForNewRecurringCustomerPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { postNewRecurringCustomer } from '../../../../Services/ApiCalls/PostCalls';
import { useContext } from 'react';
import { context } from '../../../../App';
import RecurringOptions from './FormSubComponents/RecurringOptions';

const initialState = {
  selectedCustomer: null,
  selectedBillingDay: null,
  selectedFrequency: null,
  recurringAmount: '',
  selectedStartDate: ''
};

export default function AddRecurringCustomer({ customerData, setCustomerData }) {
  const { loggedInUser } = useContext(context);
  const { accountID, userID } = useContext(context).loggedInUser;

  const [postStatus, setPostStatus] = useState(null);
  const [selectedItems, setSelectedItems] = useState(initialState);

  const handleSubmit = async () => {
    if (!selectedItems.entityId) { setPostStatus({status:400,message:'Choose a billing business.'}); return; }
    const dataToPost = formObjectForNewRecurringCustomerPost(selectedItems, loggedInUser);
    const postedItem = await postNewRecurringCustomer(dataToPost, accountID, userID);

    setPostStatus(postedItem);
    if (postedItem.status === 200) {
      setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 2000);
      setCustomerData({ ...customerData, recurringCustomersList: postedItem.recurringCustomersList });
      setSelectedItems(initialState);
    }
  };

  return (
    <>
      <Grid container spacing={2}>
        <Grid item xs={12} sm={6}>
          <EntityPicker value={selectedItems.entityId} customerId={selectedItems.selectedCustomer?.customer_id} onChange={entityId=>setSelectedItems(prev=>({...prev,entityId}))} />
        </Grid>
        <Grid item xs={12}>
          <RecurringOptions customerData={customerData} selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />
        </Grid>
      </Grid>
      {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
      <FormActions primaryLabel='Save recurring client' primaryType='button' onPrimary={handleSubmit} />
    </>
  );
}
