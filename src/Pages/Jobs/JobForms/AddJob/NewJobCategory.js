import React, { useState } from 'react';
import { Stack, Alert } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import { editCardFieldsSx } from '../../../WorkDescriptions/WorkDescriptionForms/EditWorkDescription/EditWorkDescription';
import { formObjectForJobCategoryPost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { postNewJobCategory } from '../../../../Services/ApiCalls/PostCalls';
import { useContext } from 'react';
import { context } from '../../../../App';
import NewJobCategorySelections from './FormSubComponents/NewJobCategory';

const initialState = {
  selectedNewJobCategory: ''
};

export default function NewJobCategory({ customerData, setCustomerData }) {
  const { loggedInUser } = useContext(context);
  const { accountID, userID } = useContext(context).loggedInUser;

  const [postStatus, setPostStatus] = useState(null);
  const [selectedItems, setSelectedItems] = useState(initialState);

  const handleSubmit = async () => {
    const dataToPost = formObjectForJobCategoryPost(selectedItems, loggedInUser);
    let postedItem;
    try {
      postedItem = await postNewJobCategory(dataToPost, accountID, userID);
    } catch (error) {
      setPostStatus({ status: error.response?.status || 500, message: error.response?.data?.message || 'Unable to save job category. Check the list before retrying.' });
      return;
    }

    setPostStatus(postedItem);
    if (postedItem.status === 200) resetState(postedItem);
  };

  const resetState = postedItem => {
    setCustomerData({ ...customerData, jobCategoriesList: postedItem.jobCategoriesList });
    setTimeout(() => setPostStatus(null), 4000);
    setSelectedItems(initialState);
  };

  return (
    <>
      {/* The fields are small outlined inputs; editCardFieldsSx keeps their fixed widths inside a narrow dialog. */}
      <Stack spacing={3} sx={{ pt: 1, ...editCardFieldsSx }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={{ xs: 1, sm: 2, md: 8 }}>
          <NewJobCategorySelections
            customerData={customerData}
            selectedItems={selectedItems}
            setSelectedItems={data => setSelectedItems(data)}
          />
        </Stack>

        {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
      </Stack>
      <FormActions primaryLabel='Save job category' primaryType='button' onPrimary={handleSubmit} />
    </>
  );
}
