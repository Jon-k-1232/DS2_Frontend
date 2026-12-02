import { useState, useContext, useEffect, useRef } from 'react';
import { Stack, Alert, Checkbox, FormControlLabel } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import { useNavigate } from 'react-router-dom';
import cancelBack from '../../../Customer/CustomerForms/cancelBack';
import TeamMemberName from '../AddNewUser/FormSubComponents/TeamMemberNameForm';
import AccessSelections from '.././AddNewUser/FormSubComponents/AccessSelections';
import RateSelections from '../AddNewUser/FormSubComponents/RateSelections';
import { putEditTeamMember } from '../../../../Services/ApiCalls/PutCalls';
import { context } from '../../../../App';
import { SummaryCard } from '../../../../Components/Design/SummaryCard';

const initialState = {
  userDisplayName: '',
  userEmail: '',
  costRate: 0,
  billingRate: 0,
  role: '',
  accessLevel: '',
  isUserActive: true
};

export default function EditUser({ customerData, setCustomerData, userData }) {
  const navigate = useNavigate();
  const { accountID, userID } = useContext(context).loggedInUser;

  const [saving, setSaving] = useState(false);
  const [postStatus, setPostStatus] = useState(null);
  const [selectedItems, setSelectedItems] = useState(initialState);

  const { access_level, account_id, billing_rate, cost_rate, created_at, display_name, email, is_user_active, job_title, user_id } =
    userData || {};

  // The form follows the user it was given: another user's data replaces it, but a refresh of the same user's
  // data never overwrites what is being typed.
  const syncedUserID = useRef(null);

  useEffect(() => {
    if (userData && Object.keys(userData).length && syncedUserID.current !== user_id) {
      syncedUserID.current = user_id;
      setSelectedItems(previous => ({
        ...previous,
        accountID: account_id,
        userID: user_id,
        createdAt: created_at,
        isUserActive: is_user_active,
        userDisplayName: display_name,
        userEmail: email,
        costRate: cost_rate,
        billingRate: billing_rate,
        role: job_title,
        accessLevel: access_level
      }));
    }
  }, [userData, user_id, account_id, created_at, is_user_active, display_name, email, cost_rate, billing_rate, job_title, access_level]);

  const handleSubmit = async () => {
    setSaving(true);
    let postedItem;
    try {
      postedItem = await putEditTeamMember(selectedItems, accountID, userID);
    } finally {
      setSaving(false);
    }

    setPostStatus(postedItem);
    if (postedItem.status === 200) {
      setCustomerData({ ...customerData, teamMembersList: postedItem.teamMembersList });
      setTimeout(() => setPostStatus(current => current === postedItem ? null : current), 2000);
      setSelectedItems(initialState);
      navigate('/settings/users');
    }
  };

  return (
    <>
      <SummaryCard label='Edit user' sx={{ maxWidth: 720 }}>
        <Stack useFlexGap spacing={3}>
          <TeamMemberName selectedItems={selectedItems} setSelectedItems={e => setSelectedItems(e)} page='editUser' />
          <RateSelections selectedItems={selectedItems} setSelectedItems={e => setSelectedItems(e)} />
          <AccessSelections selectedItems={selectedItems} setSelectedItems={e => setSelectedItems(e)} />
          <FormControlLabel
            control={
              <Checkbox
                checked={selectedItems.isUserActive}
                onChange={e => setSelectedItems(otherItems => ({ ...otherItems, isUserActive: e.target.checked }))}
              />
            }
            label='Active'
          />

        </Stack>
        {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
        <FormActions busy={saving} onCancel={() => cancelBack(navigate, '/settings/users')} primaryLabel='Save user' primaryType='button' onPrimary={handleSubmit} />
      </SummaryCard>
    </>
  );
}
