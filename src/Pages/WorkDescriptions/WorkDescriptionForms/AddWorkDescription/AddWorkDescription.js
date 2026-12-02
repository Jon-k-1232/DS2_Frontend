import React, { useState, useContext } from 'react';
import { Box, Alert } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import { editCardFieldsSx } from '../EditWorkDescription/EditWorkDescription';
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

  const handleSubmit = async () => {
    const postedItem = await postWorkDescription(selectedItems, accountID, userID);

    setPostStatus(postedItem);
    if (postedItem.status === 200) {
      setCustomerData({ ...customerData, workDescriptionsList: postedItem.workDescriptionsList });
      setSelectedItems(initialState);
      setTimeout(() => setPostStatus(null), 2000);
    }
  };

  return (
    <>
      {/* The fields are small outlined inputs; editCardFieldsSx keeps their fixed widths inside a narrow dialog. */}
      <Box sx={{ display: 'grid', gap: 3, ...editCardFieldsSx }}>
        <WorkDescriptionOptions selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

        {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
      </Box>
      <FormActions primaryLabel='Save work description' primaryType='button' onPrimary={handleSubmit} />
    </>
  );
}
