import React, { useState, useContext, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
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

const input = '& .MuiInput-root.MuiInputBase-root';
const label = '& .MuiInputLabel-standard.MuiInputLabel-root';
const datePicker = '& .myDatePicker.myDatePicker';
const ring = color => theme => `0 0 0 1px ${theme.palette[color].main}`;

// `sx` for the edit cards. The fields in this area are small outlined inputs already; this keeps their fixed
// widths inside narrow cards and dialogs. The `.MuiInput-root` and `.myDatePicker` rules still draw an outline
// for the underlined Transactions fields shown in EditTransaction and EditWriteOff, which also use this `sx`.
export const editCardFieldsSx = {
  // The shared fields have a fixed 350px width, wider than a card on a narrow phone. Full-width fields
  // already follow their container.
  '& .MuiFormControl-root:not(.MuiFormControl-fullWidth), & .MuiAutocomplete-root': { maxWidth: 'min(100%, 350px)' },
  // Lets a row or column nested in a flex row shrink below the width of its fields.
  '& .MuiStack-root > .MuiBox-root, & .MuiStack-root > .MuiStack-root': { minWidth: 0 },
  [input]: { minHeight: 40, boxSizing: 'border-box', paddingLeft: '12px', paddingRight: '12px', borderStyle: 'solid', borderWidth: '1px', borderColor: 'grey.400', borderRadius: 1 },
  // Removes the underline.
  [`${input}:before, ${input}:after`]: { content: 'none' },
  [`${input}:hover`]: { borderColor: 'text.primary' },
  [`${input}.Mui-focused`]: { borderColor: 'primary.main', boxShadow: ring('primary') },
  [`${input}.Mui-error`]: { borderColor: 'error.main' },
  [`${input}.Mui-error.Mui-focused`]: { boxShadow: ring('error') },
  [`${input}.Mui-disabled`]: { borderColor: 'action.disabledBackground' },
  '& label + .MuiInput-root.MuiInputBase-root': { marginTop: '8px' },
  // Room for the clear and open buttons.
  '& .MuiAutocomplete-root .MuiAutocomplete-inputRoot.MuiInput-root.MuiInputBase-root': { paddingRight: '64px' },
  '& .MuiAutocomplete-root .MuiInput-root .MuiAutocomplete-endAdornment': { right: '8px' },
  '& .MuiInput-root .MuiSelect-icon': { right: '8px' },
  '& .MuiInput-root + .MuiFormHelperText-root': { marginLeft: '14px', marginRight: '14px' },
  [label]: { transform: 'translate(12px, 17px) scale(1)', maxWidth: 'calc(100% - 24px)', zIndex: 1, pointerEvents: 'none' },
  [`${label}.MuiInputLabel-shrink`]: { transform: 'translate(10px, -1px) scale(0.75)', maxWidth: 'calc(133% - 32px)', padding: '0 4px', backgroundColor: 'background.paper', pointerEvents: 'auto' },
  // Fields that are already outlined but full size.
  '& .MuiOutlinedInput-root:not(.MuiInputBase-sizeSmall):not(.MuiInputBase-multiline) > .MuiOutlinedInput-input': { paddingTop: '8.5px', paddingBottom: '8.5px' },
  '& .MuiInputLabel-outlined.MuiInputLabel-root:not(.MuiInputLabel-shrink)': { transform: 'translate(14px, 9px) scale(1)' },
  // The shared date picker's stylesheet leaves it underlined.
  [`${datePicker} fieldset.MuiOutlinedInput-notchedOutline`]: { borderStyle: 'solid', borderWidth: '1px', borderColor: 'grey.400', borderRadius: 1 },
  [`${datePicker} .Mui-focused fieldset.MuiOutlinedInput-notchedOutline`]: { borderWidth: '2px', borderColor: 'primary.main', borderRadius: 1 },
  [`${datePicker} .Mui-error fieldset.MuiOutlinedInput-notchedOutline`]: { borderColor: 'error.main' }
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
      setTimeout(() => setPostStatus(null), 2000);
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

        <SummaryCard label='Edit work description' sx={editCardFieldsSx}>
          {/* The shared fields sit in a grid whose column must be able to shrink below their width. */}
          <Box sx={{ '& > .MuiBox-root': { gridTemplateColumns: 'minmax(0, 1fr)' } }}>
            <WorkDescriptionOptions selectedItems={selectedItems} setSelectedItems={data => setSelectedItems(data)} />

            {postStatus && <Alert severity={postStatus.status === 200 ? 'success' : 'error'} sx={{ mt: 2 }}>{postStatus.message}</Alert>}
          </Box>
          <FormActions primaryLabel='Save work description' primaryType='button' onPrimary={handleSubmit} busy={busy} />
        </SummaryCard>
      </Box>
    </>
  );
}
