import { useState } from 'react';
import { Stack, Alert } from '@mui/material';
import FormActions from '../../../../Components/Design/FormActions';
import { editCardFieldsSx } from '../../../WorkDescriptions/WorkDescriptionForms/EditWorkDescription/EditWorkDescription';
import TeamMemberName from './FormSubComponents/TeamMemberNameForm';
import AccessSelections from './FormSubComponents/AccessSelections';
import RateSelections from './FormSubComponents/RateSelections';
import { postNewTeamMember } from '../../../../Services/ApiCalls/PostCalls';
import { useContext } from 'react';
import { context } from '../../../../App';

const initialState = {
  userFirstName: '',
  userLastName: '',
  userDisplayName: '',
  userEmail: '',
  costRate: 0,
  billingRate: 0,
  role: '',
  accessLevel: null
};

export default function AddUser({ customerData, setCustomerData }) {
  const { accountID, userID } = useContext(context).loggedInUser;

  const [postStatus, setPostStatus] = useState(null);
  const [selectedItems, setSelectedItems] = useState(initialState);

  const handleSubmit = async () => {
    const postedItem = await postNewTeamMember(selectedItems, accountID, userID);

    setPostStatus(postedItem);
    if (postedItem.status === 200) {
      setCustomerData({ ...customerData, teamMembersList: postedItem.teamMembersList });
      setSelectedItems(initialState);
      setTimeout(() => setPostStatus(null), 2000);
    }
  };

  return (
    <>
      {/* The fields are small outlined inputs; editCardFieldsSx keeps their fixed widths inside a narrow dialog. */}
      <Stack spacing={3} sx={{ pt: 1, ...editCardFieldsSx }}>
        <TeamMemberName selectedItems={selectedItems} setSelectedItems={e => setSelectedItems(e)} />
        <RateSelections selectedItems={selectedItems} setSelectedItems={e => setSelectedItems(e)} />
        <AccessSelections selectedItems={selectedItems} setSelectedItems={e => setSelectedItems(e)} />

        {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'}>{postStatus.message}</Alert>}
      </Stack>
      <FormActions primaryLabel='Save user' primaryType='button' onPrimary={handleSubmit} />
    </>
  );
}
