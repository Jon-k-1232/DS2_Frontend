import React, { useRef, useState } from 'react';
import { Stack, Alert } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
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
  // A ref closes the gap before React renders the disabled button.
  const flight = useRef(false);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async () => {
    if (flight.current) return;
    const dataToPost = formObjectForJobCategoryPost(selectedItems, loggedInUser);
    flight.current = true;
    setBusy(true);
    let postedItem;
    try {
      postedItem = await postNewJobCategory(dataToPost, accountID, userID);
    } catch (error) {
      setPostStatus({ status: error.response?.status || 500, message: error.response?.data?.message || 'Unable to save job category. Check the list before retrying.' });
      return;
    } finally {
      flight.current = false;
      setBusy(false);
    }

    setPostStatus(postedItem);
    if (postedItem.status === 200) resetState(postedItem);
  };

  const resetState = postedItem => {
    setCustomerData({ ...customerData, jobCategoriesList: postedItem.jobCategoriesList });
    setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 4000);
    setSelectedItems(initialState);
  };

  return (
    <>
      <Stack useFlexGap spacing={3} sx={{ pt: 1 }}>
        <NewJobCategorySelections
          customerData={customerData}
          selectedItems={selectedItems}
          setSelectedItems={data => setSelectedItems(data)}
        />

        {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
      </Stack>
      <FormActions primaryLabel='Save job category' primaryType='button' onPrimary={handleSubmit} busy={busy} />
    </>
  );
}
