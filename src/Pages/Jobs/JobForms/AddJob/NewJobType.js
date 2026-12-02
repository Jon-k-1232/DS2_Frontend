import React, { useState } from 'react';
import { Stack, Alert } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import { editCardFieldsSx } from '../../../WorkDescriptions/WorkDescriptionForms/EditWorkDescription/EditWorkDescription';
import { formObjectForJobTypePost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { postNewJobType } from '../../../../Services/ApiCalls/PostCalls';
import { useContext } from 'react';
import { context } from '../../../../App';
import NewJobDescriptionSelections from './FormSubComponents/NewJobDescriptionSelections';

const initialState = {
  jobDescription: '',
  customerJobCategory: null,
  bookRate: '',
  estimatedStraightTime: ''
};

export default function NewJobType({ customerData, setCustomerData }) {
  const { loggedInUser } = useContext(context);
  const { accountID, userID } = useContext(context).loggedInUser;

  const [postStatus, setPostStatus] = useState(null);
  const [selectedItems, setSelectedItems] = useState(initialState);

  const handleSubmit = async () => {
    let dataToPost;
    try {
      dataToPost = formObjectForJobTypePost(selectedItems, loggedInUser);
    } catch (error) {
      setPostStatus({ status: 400, message: error.message });
      return;
    }
    let postedItem;
    try {
      postedItem = await postNewJobType(dataToPost, accountID, userID);
    } catch (error) {
      setPostStatus({ status: error.response?.status || 500, message: error.response?.data?.message || 'Unable to save job type. Check the list before retrying.' });
      return;
    }

    setPostStatus(postedItem);
    if (postedItem.status === 200) resetState(postedItem);
  };

  const resetState = postedItem => {
    setCustomerData({ ...customerData, jobTypesList: postedItem.jobTypesList });
    setTimeout(() => setPostStatus(null), 4000);
    setSelectedItems(initialState);
  };

  return (
    <>
      {/* The fields are small outlined inputs; editCardFieldsSx keeps their fixed widths inside a narrow dialog. */}
      <Stack spacing={3} sx={{ pt: 1, ...editCardFieldsSx }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2, md: 8 }}>
          <NewJobDescriptionSelections
            customerData={customerData}
            selectedItems={selectedItems}
            setSelectedItems={data => setSelectedItems(data)}
          />
        </Stack>

        {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
      </Stack>
      <FormActions primaryLabel='Save job type' primaryType='button' onPrimary={handleSubmit} />
    </>
  );
}
