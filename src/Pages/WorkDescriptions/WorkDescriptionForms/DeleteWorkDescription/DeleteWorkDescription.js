import ActorName from '../../../../Components/Workspace/ActorName';
import React, { useState, useContext, useEffect, useRef } from 'react';
import { Box, Button, Alert } from '@mui/material';
import ConfirmDialog from '../../../../Components/Dialogs/ConfirmDialog';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';
import { DetailRows } from '../../../../Components/Design/DetailSection';
import { formatDate, recordDate } from '../../../../Components/Design/gridFormatters';
import { deleteWorkDescription } from '../../../../Services/ApiCalls/DeleteCalls';
import { context } from '../../../../App';
import { useNavigate } from 'react-router-dom';

const initialState = {
  generalWorkDescriptionID: '',
  generalWorkDescription: '',
  estimatedTime: '',
  isGeneralWorkDescriptionActive: true,
  createdAt: '',
  createdByUserID: ''
};

export default function DeleteWorkDescription({ customerData, setCustomerData, workDescriptionData }) {
  const navigate = useNavigate();
  const { loggedInUser } = useContext(context);
  const { accountID, userID } = loggedInUser;

  const [selectedItems, setSelectedItems] = useState(initialState);
  const [postStatus, setPostStatus] = useState(null);
  const [isConfirmationOpen, setIsConfirmationOpen] = useState(false);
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

  const handleSubmit = () => {
    setIsConfirmationOpen(true);
  };

  // The dialog stays open (busy) until the request settles.
  const handleConfirmation = async () => {
    if (flight.current) return;
    flight.current = true;
    setBusy(true);
    let postedJob;
    try {
      postedJob = await deleteWorkDescription(general_work_description_id, accountID, userID);
    } catch (error) {
      setPostStatus({ status: error.response?.status || 500, message: error.response?.data?.message || 'Unable to delete work description. Check the list before retrying.' });
      return;
    } finally {
      flight.current = false;
      setBusy(false);
      setIsConfirmationOpen(false);
    }

    setPostStatus(postedJob);
    if (postedJob.status === 200) {
      setCustomerData({ ...customerData, workDescriptionsList: postedJob.workDescriptionsList });
      setTimeout(() => setPostStatus(null), 2000);
      navigate('/settings/work-descriptions');
      setSelectedItems(initialState);
    }
  };

  const handleCancel = () => {
    setIsConfirmationOpen(false);
  };

  return (
    <>
      <Box sx={{ maxWidth: 720 }}>
        <SummaryCard label='Work description details'>
          <DetailRows rows={[
            ['Created on:', selectedItems.createdAt ? formatDate(selectedItems.createdAt) : 'N/A', recordDate(selectedItems.createdAt)],
            ['Created by:', <ActorName id={selectedItems.createdByUserID} name={workDescriptionData?.created_by_user_name || customerData?.teamMembersList?.activeUserData?.activeUsers?.find(u=>u.user_id===selectedItems.createdByUserID)?.display_name}/>],
            ['Active:', selectedItems.isGeneralWorkDescriptionActive !== null ? String(selectedItems.isGeneralWorkDescriptionActive) : 'N/A'],
            ['Estimated time:', selectedItems.estimatedTime || 'N/A'],
            ['General Work Description ID:', selectedItems.generalWorkDescriptionID || 'N/A'],
            ['General Work Description:', selectedItems.generalWorkDescription || 'N/A']
          ]} />
        </SummaryCard>

        {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'} sx={{ mt: 2 }}>{postStatus.message}</Alert>}
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
          <Button variant='outlined' color='error' disabled={busy} onClick={handleSubmit}>Delete work description</Button>
        </Box>

        {isConfirmationOpen && (
          <ConfirmDialog
            title='Delete work description'
            description={`Delete the work description “${selectedItems.generalWorkDescription || 'this work description'}”?`}
            confirmLabel='Delete work description'
            busy={busy}
            onCancel={handleCancel}
            onConfirm={handleConfirmation}
          />
        )}
      </Box>
    </>
  );
}
