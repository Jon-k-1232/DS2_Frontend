import React, { useState, useContext, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import cancelBack from '../../../Customer/CustomerForms/cancelBack';
import { Box, Alert } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';
import { DetailRows } from '../../../../Components/Design/DetailSection';
import { formatDate, recordDate } from '../../../../Components/Design/gridFormatters';
import ActorName from '../../../../Components/Workspace/ActorName';
import WorkDescriptionOptions from '../WorkDescriptionSubComponents/WorkDescriptionOptions';
import { postEditWorkDescriptions } from '../../../../Services/ApiCalls/PutCalls';
import { context } from '../../../../App';

const initialState = {
  estimatedTime: '',
  generalWorkDescription: '',
  isGeneralWorkDescriptionActive: true
};

export default function EditWorkDescription({ customerData, setCustomerData, workDescriptionData }) {
  const navigate = useNavigate();
  const { loggedInUser } = useContext(context);
  const { accountID, userID } = loggedInUser;

  const [postStatus, setPostStatus] = useState(null);
  const [selectedItems, setSelectedItems] = useState(initialState);
  // A ref closes the gap before React renders the disabled button.
  const flight = useRef(false);
  const [busy, setBusy] = useState(false);

  const {
    account_id,
    created_at,
    created_by_user_id,
    estimated_time,
    general_work_description,
    general_work_description_id,
    is_general_work_description_active
  } = workDescriptionData || {};

  const creatorName = workDescriptionData?.created_by_user_name
    || customerData?.teamMembersList?.activeUserData?.activeUsers?.find(user => user.user_id === created_by_user_id)?.display_name;

  useEffect(() => {
    if (workDescriptionData && Object.keys(workDescriptionData).length) {
      setSelectedItems({
        ...selectedItems,
        accountID: account_id,
        generalWorkDescriptionID: general_work_description_id,
        generalWorkDescription: general_work_description,
        estimatedTime: estimated_time,
        isGeneralWorkDescriptionActive: is_general_work_description_active,
        createdAt: created_at,
        createdByUserID: created_by_user_id
      });
    }
    // eslint-disable-next-line
  }, [workDescriptionData]);

  const handleSubmit = async () => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    let postedItem;
    try {
      postedItem = await postEditWorkDescriptions(selectedItems, accountID, userID);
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
      setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 2000);
      navigate('/settings/work-descriptions');
      setSelectedItems(initialState);
    }
  };

  return (
    <>
      <Box sx={{ maxWidth: 720 }}>
        <SummaryCard label='Work description record'>
          <DetailRows rows={[
            ['Created on:', created_at ? formatDate(created_at) : 'N/A', recordDate(created_at)],
            ['Created by:', <ActorName id={created_by_user_id} name={creatorName} />],
            ['General Work Description ID:', general_work_description_id || 'N/A']
          ]} />
        </SummaryCard>

        <SummaryCard label='Edit work description'>
          <WorkDescriptionOptions selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />
          {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'} sx={{ mt: 2 }}>{postStatus.message}</Alert>}
          <FormActions onCancel={() => cancelBack(navigate, '/settings/work-descriptions')} primaryLabel='Save work description' primaryType='button' onPrimary={handleSubmit} busy={busy} />
        </SummaryCard>
      </Box>
    </>
  );
}
