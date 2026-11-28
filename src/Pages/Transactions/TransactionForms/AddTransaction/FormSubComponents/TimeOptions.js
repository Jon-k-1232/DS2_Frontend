// TimeOptions.jsx

import { useEffect, useState } from 'react';
import { Box, TextField, Checkbox, FormControlLabel, Radio, RadioGroup, FormControl, Typography, Autocomplete } from '@mui/material';
import dayjs from 'dayjs';
import { handleTimeCalculation, useRecurringBillability } from './SharedTransactionsFunctions';

export default function TimeOptions({ customerData, selectedItems, setSelectedItems }) {
   const [, setMinutes] = useState('');
   const [hoursInput, setHoursInput] = useState('');
   const [startTime, setStartTime] = useState(dayjs().format());
   const [endTime, setEndTime] = useState(dayjs().format());

   const { workDescriptionsList: { activeWorkDescriptionsData: { workDescriptions = [] } = {} } = {} } = customerData || {};

   const { selectedTeamMember, isTransactionBillable, detailedJobDescription, isInAdditionToMonthlyCharge, selectedGeneralWorkDescription } = selectedItems;
   const covered = useRecurringBillability(customerData, selectedItems, setSelectedItems);

   const updateSelectedItems = (key, value) => {
      setSelectedItems(prev => ({ ...prev, [key]: value }));
   };

   useEffect(() => {
      // 2) If we already have minutes, set local state & run calculation.
      // selectedTeamMember must be a dependency: switching team members after
      // entering hours used to keep the OLD member's billing rate on the
      // transaction. The member guard (instead of inside handleTimeCalculation)
      // avoids its select-a-team-member alert firing on member clear.
      if (selectedItems.minutes && selectedTeamMember) {
         setMinutes(selectedItems.minutes);
         setHoursInput((Number(selectedItems.minutes) / 60).toFixed(2));
         handleTimeCalculation(selectedItems.minutes, selectedTeamMember, startTime, endTime, updateSelectedItems);
      }
      // eslint-disable-next-line
   }, [selectedItems.minutes, selectedTeamMember, startTime, endTime]);

   useEffect(() => {
      if (selectedItems.transactionID && !selectedItems.minutes) setHoursInput(String(selectedItems.quantity ?? ''));
   }, [selectedItems.transactionID, selectedItems.quantity, selectedItems.minutes]);

   useEffect(() => {
      // After a save the form resets minutes to its initial '' (typing never
      // does: a cleared or zero entry sets null). Clear the typed hours too, so
      // the next entry does not show the last line's hours while it bills none.
      if (selectedItems.minutes === '' && !selectedItems.transactionID) setHoursInput('');
   }, [selectedItems.minutes, selectedItems.transactionID]);

   return (
      <Box sx={{ display: 'grid', gap: 2 }}>
         <Autocomplete
            required
            size='small'
            sx={{ width: '100%', maxWidth: 350, marginTop: '10px' }}
            value={selectedGeneralWorkDescription}
            onChange={(e, value) => updateSelectedItems('selectedGeneralWorkDescription', value)}
            getOptionLabel={option => (option ? option.general_work_description : '') || ''}
            options={workDescriptions}
            renderInput={params => <TextField {...params} label='General Work Description' variant='standard' />}
         />

         {/* Removed Suggested notes input per requirements; keep detailed description as-is */}
         <TextField
            sx={{ width: '100%', maxWidth: 350, marginTop: '10px' }}
            variant='standard'
            label='Work Completed On Job'
            value={detailedJobDescription}
            onChange={e => updateSelectedItems('detailedJobDescription', e.target.value)}
         />

         <TextField
            variant='standard'
            sx={{ width: '100%', maxWidth: 350 }}
            type='number'
            label='Time (hours)'
            helperText='Decimal hours from your tracker (e.g. 0.25 = 15 min, 1.05 = 1h 3m). Rounded up to the next 0.1 hour (6-minute increments).'
            inputProps={{ step: '0.1', min: '0' }}
            value={hoursInput}
            disabled={!selectedTeamMember}
            onChange={e => {
               const hoursStr = e.target.value;
               setHoursInput(hoursStr);
               const hoursNum = Number(hoursStr);
               const minutesValue = Number.isFinite(hoursNum) ? Math.round(hoursNum * 60) : '';
               setStartTime(dayjs().format());
               setEndTime(dayjs().format());
               setMinutes(minutesValue);
               handleTimeCalculation(minutesValue, selectedTeamMember, dayjs().format(), dayjs().format(), updateSelectedItems);
            }}
         />

         <FormControlLabel control={<Checkbox checked={isTransactionBillable} onChange={e => updateSelectedItems('isTransactionBillable', e.target.checked)} />} label='Billable' />

         {covered && (
            <FormControl style={{ width: '100%', maxWidth: '350px' }} component='fieldset'>
               <Typography variant='body1'>Is this in addition to the client's recurring base fee?</Typography>
               <RadioGroup
                  row
                  name='isInAdditionToMonthlyCharge'
                  value={isInAdditionToMonthlyCharge ? 'true' : 'false'}
                  onChange={e => updateSelectedItems('isInAdditionToMonthlyCharge', e.target.value === 'true')}
               >
                  <FormControlLabel value={true} control={<Radio />} label='Yes' />
                  <FormControlLabel value={false} control={<Radio />} label='No' />
               </RadioGroup>
            </FormControl>
         )}
      </Box>
   );
}
