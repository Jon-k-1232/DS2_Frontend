import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import cancelBack from '../../../Customer/CustomerForms/cancelBack';
import { Stack, Alert, FormControlLabel, Checkbox } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import { postEditJobCategory } from '../../../../Services/ApiCalls/PutCalls';
import { useContext } from 'react';
import { context } from '../../../../App';
import NewJobCategorySelections from '../AddJob/FormSubComponents/NewJobCategory';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';

const initialState = {
  selectedNewJobCategory: '',
  isJobCategoryActive: true
};

export default function EditJobCategory({ customerData, setCustomerData, jobCategoryData }) {
  const navigate = useNavigate();
  const { accountID, userID } = useContext(context).loggedInUser;

  const [saving, setSaving] = useState(false);
  const [postStatus, setPostStatus] = useState(null);
  const [selectedItems, setSelectedItems] = useState(initialState);

  const { account_id, created_at, created_by_user_id, customer_job_category, customer_job_category_id, is_job_category_active } =
    jobCategoryData || {};

  useEffect(() => {
    if (jobCategoryData && Object.keys(jobCategoryData).length) {
      setSelectedItems({
        ...selectedItems,
        selectedNewJobCategory: customer_job_category,
        accountID: account_id,
        customerJobCategoryID: customer_job_category_id,
        createdAt: created_at,
        isJobCategoryActive: is_job_category_active,
        createdByUserID: created_by_user_id
      });
    }
    // eslint-disable-next-line
  }, [jobCategoryData]);

  const handleSubmit = async () => {
    let postedItem;
    setSaving(true);
    try {
      postedItem = await postEditJobCategory(selectedItems, accountID, userID);
    } catch (error) {
      setPostStatus({ status: error.response?.status || 500, message: error.response?.data?.message || 'Unable to save job category. Check the list before retrying.' });
      return;
    } finally {
      setSaving(false);
    }

    setPostStatus(postedItem);
    if (postedItem.status === 200) {
      setCustomerData({ ...customerData, jobCategoriesList: postedItem.jobCategoriesList });
      setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 2000);
      navigate('/settings/job-categories');
      setSelectedItems(initialState);
    }
  };

  return (
    <>
      <SummaryCard label='Edit job category' sx={{ maxWidth: 720 }}>
        <Stack spacing={3}>
          <Stack useFlexGap spacing={2}>
            <NewJobCategorySelections
              customerData={customerData}
              selectedItems={selectedItems}
              setSelectedItems={data => setSelectedItems(data)}
            />
            <FormControlLabel
              control={
                <Checkbox
                  checked={selectedItems.isJobCategoryActive}
                  onChange={e => setSelectedItems(otherItems => ({ ...otherItems, isJobCategoryActive: e.target.checked }))}
                />
              }
              label='Active'
            />
          </Stack>

        </Stack>
        {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
        <FormActions busy={saving} onCancel={() => cancelBack(navigate, '/settings/job-categories')} primaryLabel='Save job category' primaryType='button' onPrimary={handleSubmit} />
      </SummaryCard>
    </>
  );
}

// account_id,
// created_at,
// created_by_user_id,
// customer_job_category,
// customer_job_category_id,
// is_job_category_active
