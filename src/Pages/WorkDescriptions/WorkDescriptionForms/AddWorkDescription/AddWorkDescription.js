import React, { useState, useContext, useRef } from 'react';
import { Box, Alert } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import WorkDescriptionOptions from '../WorkDescriptionSubComponents/WorkDescriptionOptions';
import { postWorkDescription } from '../../../../Services/ApiCalls/PostCalls';
import { context } from '../../../../App';

const initialState = {
  estimatedTime: '',
  generalWorkDescription: '',
  isGeneralWorkDescriptionActive: true
};

export default function AddWorkDescription({ customerData, setCustomerData }) {
  const { loggedInUser } = useContext(context);
  const { accountID, userID } = loggedInUser;

  const [postStatus, setPostStatus] = useState(null);
  const [selectedItems, setSelectedItems] = useState(initialState);
  // A ref closes the gap before React renders the disabled button.
  const flight = useRef(false);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async () => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    let postedItem;
    try {
      postedItem = await postWorkDescription(selectedItems, accountID, userID);
    } catch (error) {
      setPostStatus({ status: error.response?.status || 500, message: error.response?.data?.message || 'Unable to save work description. Check the list before retrying.' });
      return;
    } finally {
      flight.current = false;
      setBusy(false);
    }

    setPostStatus(postedItem);
    if (postedItem.status === 200) {
      setCustomerData({ ...customerData, workDescriptionsList: postedItem.workDescriptionsList });
      setSelectedItems(initialState);
      setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 2000);
    }
  };

  return (
    <>
      <Box sx={{ display: 'grid', gap: 3 }}>
        <WorkDescriptionOptions selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

      </Box>
      {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
      <FormActions primaryLabel='Save work description' primaryType='button' onPrimary={handleSubmit} busy={busy} />
    </>
  );
}
