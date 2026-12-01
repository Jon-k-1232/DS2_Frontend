import ActorName from '../../../../Components/Workspace/ActorName';
import React, { useState, useContext, useEffect } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Alert
} from '@mui/material';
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

  const handleConfirmation = async () => {
    setIsConfirmationOpen(false);
    const postedJob = await deleteWorkDescription(general_work_description_id, accountID, userID);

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

        <Box style={{ margin: '10px', textAlign: 'center' }}>
          <Button onClick={handleSubmit}>Delete Work Description</Button>
          {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
        </Box>

        <Dialog open={isConfirmationOpen} onClose={handleCancel}>
          <DialogTitle>Confirmation</DialogTitle>
          <DialogContent>Are you sure you want to delete this work description?</DialogContent>
          <DialogActions>
            <Button onClick={handleCancel}>Cancel</Button>
            <Button onClick={handleConfirmation} color='error'>
              Delete
            </Button>
          </DialogActions>
        </Dialog>
      </Box>
    </>
  );
}
