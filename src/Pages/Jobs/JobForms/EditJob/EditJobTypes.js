import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import cancelBack from '../../../Customer/CustomerForms/cancelBack';
import { Alert, Box } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import { formObjectForJobTypePost } from '../../../../Services/SharedPostObjects/SharedPostObjects';
import { postEditJobType } from '../../../../Services/ApiCalls/PutCalls';
import { useContext } from 'react';
import { context } from '../../../../App';
import NewJobDescriptionSelections from '../AddJob/FormSubComponents/NewJobDescriptionSelections';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';

const initialState = {
  jobDescription: '',
  customerJobCategory: null,
  bookRate: '',
  estimatedStraightTime: ''
};

// The job type's saved category. One that was deactivated is rebuilt from the job type, never dropped, so saving
// the type without touching the category keeps it (the form labels it "(inactive)", and matches it by id again
// if the category list arrives after the record).
export const savedCategory = (jobTypeData, categories) => {
  const { customer_job_category_id, customer_job_category } = jobTypeData || {};
  const found = (categories || []).find(category => category.customer_job_category_id === customer_job_category_id);
  if (found || customer_job_category_id === undefined || customer_job_category_id === null) return found;
  return { customer_job_category_id, customer_job_category: customer_job_category || `Category #${customer_job_category_id}`, inactive: true };
};

export default function EditJobTypes({ customerData, setCustomerData, jobTypeData }) {
  const navigate = useNavigate();
  const { loggedInUser } = useContext(context);
  const { accountID, userID } = useContext(context).loggedInUser;

  const [saving, setSaving] = useState(false);
  const [postStatus, setPostStatus] = useState(null);
  const [selectedItems, setSelectedItems] = useState(initialState);

  const { jobCategoriesList: { activeJobCategoriesData: { activeJobCategories } = [] } = [] } = { ...customerData };

  const {
    account_id,
    book_rate,
    created_at,
    created_by_user_id,
    estimated_straight_time,
    is_job_type_active,
    job_description,
    job_type_id
  } = jobTypeData || {};

  useEffect(() => {
    if (jobTypeData && Object.keys(jobTypeData).length) {
      setSelectedItems({
        ...selectedItems,
        jobDescription: job_description,
        customerJobCategory: savedCategory(jobTypeData, activeJobCategories),
        bookRate: book_rate,
        estimatedStraightTime: estimated_straight_time,
        accountID: account_id,
        jobTypeID: job_type_id,
        createdAt: created_at,
        isJobTypeActive: is_job_type_active,
        createdByUserID: created_by_user_id
      });
    }
    // eslint-disable-next-line
  }, [jobTypeData]);

  const handleSubmit = async () => {
    let dataToPost;
    try {
      dataToPost = formObjectForJobTypePost(selectedItems, loggedInUser);
    } catch (error) {
      setPostStatus({ status: 400, message: error.message });
      return;
    }
    let postedItem;
    setSaving(true);
    try {
      postedItem = await postEditJobType(dataToPost, accountID, userID);
    } catch (error) {
      setPostStatus({ status: error.response?.status || 500, message: error.response?.data?.message || 'Unable to save job type. Check the list before retrying.' });
      return;
    } finally {
      setSaving(false);
    }

    setPostStatus(postedItem);
    if (postedItem.status === 200) {
      setCustomerData({ ...customerData, jobTypesList: postedItem.jobTypesList });
      setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 2000);
      navigate('/settings/job-types');
      setSelectedItems(initialState);
    }
  };

  return (
    <>
      <SummaryCard label='Edit job type' sx={{ maxWidth: 720 }}>
        <Box>
          <NewJobDescriptionSelections
            customerData={customerData}
            selectedItems={selectedItems}
            setSelectedItems={data => setSelectedItems(data)}
          />

        </Box>
        {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'} sx={{ mt: 2 }}>{postStatus.message}</Alert>}
        <FormActions busy={saving} onCancel={() => cancelBack(navigate, '/settings/job-types')} primaryLabel='Save job type' primaryType='button' onPrimary={handleSubmit} />
      </SummaryCard>
    </>
  );
}
