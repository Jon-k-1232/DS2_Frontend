import React, { useState, useContext, useEffect } from 'react';
import { Box, Button, Alert } from '@mui/material';
import ConfirmDialog from '../../../../Components/Dialogs/ConfirmDialog';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';
import { DetailRows } from '../../../../Components/Design/DetailSection';
import { formatDate, formatMoney, recordDate } from '../../../../Components/Design/gridFormatters';
import { deleteUser } from '../../../../Services/ApiCalls/DeleteCalls';
import { context } from '../../../../App';
import { useNavigate } from 'react-router-dom';
import useFinancialSubmit from '../../../Transactions/TransactionForms/AddTransaction/FormSubComponents/useFinancialSubmit';

const initialState = {
  userDisplayName: '',
  userEmail: '',
  // Blank, not zero: a rate that is not loaded must not show as $0.00.
  costRate: '',
  billingRate: '',
  role: '',
  accessLevel: '',
  isUserActive: true
};

export default function DeleteUser({ customerData, setCustomerData, userData }) {
  const navigate = useNavigate();
  const { loggedInUser } = useContext(context);
  const { accountID } = loggedInUser;

  const [selectedUser, setSelectedUser] = useState(initialState);
  const [postStatus, setPostStatus] = useState(null);
  const {submitting,submit}=useFinancialSubmit(setPostStatus);
  const [isConfirmationOpen, setIsConfirmationOpen] = useState(false);

  useEffect(() => {
    if (userData && Object.keys(userData).length) {
      setSelectedUser({
        accountID: userData.account_id,
        userID: userData.user_id,
        createdAt: userData.created_at,
        isUserActive: userData.is_user_active,
        userDisplayName: userData.display_name,
        userEmail: userData.email,
        costRate: userData.cost_rate,
        billingRate: userData.billing_rate,
        role: userData.job_title,
        accessLevel: userData.access_level
      });
    }
    // eslint-disable-next-line
  }, [userData]);

  const handleSubmit = () => setIsConfirmationOpen(true);

  // The dialog stays open (busy) until the request settles.
  const handleConfirmation = () => submit(async () => {
    try {
      const postedItem = await deleteUser(selectedUser.userID, accountID);
      setPostStatus(postedItem);

      if (postedItem.status === 200) {
        setCustomerData({ ...customerData, teamMembersList: postedItem.teamMembersList });
        setTimeout(() => setPostStatus(null), 2000);
        navigate('/settings/users');
        setSelectedUser(initialState);
      }
    } finally {
      setIsConfirmationOpen(false);
    }
  });

  const handleCancel = () => {
    setIsConfirmationOpen(false);
  };

  return (
    <>
      <Box sx={{ maxWidth: 720 }}>
        <SummaryCard label='User details'>
          <DetailRows rows={[
            ['Created At:', selectedUser.createdAt ? formatDate(selectedUser.createdAt) : 'N/A', recordDate(selectedUser.createdAt)],
            ['User ID:', selectedUser.userID || 'N/A'],
            ['Is User Active:', selectedUser.isUserActive !== null ? String(selectedUser.isUserActive) : 'N/A'],
            ['User Display Name:', selectedUser.userDisplayName || 'N/A'],
            ['User Email:', selectedUser.userEmail || 'N/A'],
            ['Cost Rate:', String(selectedUser.costRate ?? '').trim() ? formatMoney(selectedUser.costRate) : 'N/A'],
            ['Billing Rate:', String(selectedUser.billingRate ?? '').trim() ? formatMoney(selectedUser.billingRate) : 'N/A'],
            ['Role:', selectedUser.role || 'N/A'],
            ['Access Level:', selectedUser.accessLevel || 'N/A']
          ]} />
        </SummaryCard>
        {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'} sx={{ mt: 2 }}>{postStatus.message}</Alert>}
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
          <Button variant='outlined' color='error' disabled={submitting} onClick={handleSubmit}>Delete user</Button>
        </Box>

        {isConfirmationOpen && (
          <ConfirmDialog
            title='Delete user'
            description={
              <>
                <Box component='span' sx={{ display: 'block', color: 'error.main', fontWeight: 'bold', mb: 1 }}>
                  Caution: If the user has entered any data, it is recommended to deactivate the user rather than delete them.
                </Box>
                {`Delete ${selectedUser.userDisplayName || 'this user'}?`}
              </>
            }
            confirmLabel='Delete user'
            busy={submitting}
            onCancel={handleCancel}
            onConfirm={handleConfirmation}
          />
        )}
      </Box>
    </>
  );
}
