import workDescriptionOptions from '../../../../../Components/Lookups/workDescriptionOptions';
// TimeOptions.jsx

import { useEffect, useState } from 'react';
import { Grid, TextField, Checkbox, FormControlLabel, Radio, RadioGroup, FormControl, FormLabel, Autocomplete, MenuItem } from '@mui/material';
import dayjs from 'dayjs';
import { handleTimeCalculation, useRecurringBillability } from './SharedTransactionsFunctions';
import { billingHoursStep, billingIncrement, billingMinuteChoices, hoursToMinutes, incrementHours, minutesToHoursText } from './TimeTrackingIncrements';
import useBillingIncrement from './useBillingIncrement';
import LoadError from '../../../../../Components/LoadError';

// The hours box for a given duration. Text that already means these minutes
// (to four decimals of an hour: typed text, a spinner step or a quick choice)
// is kept, since rewriting it would pull the spinner back. Otherwise, e.g. for
// minutes prefilled from a tracker, the box shows the hours to at most four
// decimals (10 minutes as 0.1667, 15.1 as 0.2517, not 0.25); the form bills
// the minutes themselves, not the shown text.
const hoursText = (current, minutes) => {
   const meansMinutes = current !== '' && Number(Number(current).toFixed(4)) === Number((Number(minutes) / 60).toFixed(4));
   return meansMinutes ? current : minutesToHoursText(minutes);
};

// `billing` is the parent form's useBillingIncrement result, so the preview and
// the submit check read the same business record. Without it, it is read here.
// `savedActualMinutes` is a saved line's actual duration, when it has one.
export default function TimeOptions({ customerData, selectedItems, setSelectedItems, billing, savedActualMinutes, fieldErrors = {} }) {
   const [, setMinutes] = useState('');
   // Reported by handleTimeCalculation; shown inline as the time inputs' helper text.
   const [timeError, setTimeError] = useState('');
   const [hoursInput, setHoursInput] = useState('');
   const [startTime, setStartTime] = useState(dayjs().format());
   const [endTime, setEndTime] = useState(dayjs().format());

   const workDescriptions = customerData?.workDescriptionsList?.activeWorkDescriptionsData?.workDescriptions;

   const { selectedTeamMember, isTransactionBillable, detailedJobDescription, isInAdditionToMonthlyCharge, selectedGeneralWorkDescription } = selectedItems;
   const covered = useRecurringBillability(customerData, selectedItems, setSelectedItems);
   const ownBilling = useBillingIncrement(billing ? null : selectedItems.entityId);
   const { increment, error: incrementError, retry: retryIncrement } = billing || ownBilling;
   // The preview rounds to six minutes until the business's record is read; the
   // parent form does not save new or changed time before then.
   const previewIncrement = billingIncrement(increment);
   const incrementPending = Boolean(selectedItems.entityId) && !increment && !incrementError;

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
         setHoursInput(current => hoursText(current, selectedItems.minutes));
         handleTimeCalculation(selectedItems.minutes, selectedTeamMember, startTime, endTime, updateSelectedItems, increment, setTimeError);
      }
      // A saved line has no entered minutes until the user changes its time, so
      // a different increment never reprices it on its own.
      // eslint-disable-next-line
   }, [selectedItems.minutes, selectedTeamMember, startTime, endTime, increment]);

   useEffect(() => {
      // Only a saved line whose time was never touched (minutes undefined) shows
      // its saved duration; a cleared or zero entry (null) is left as typed. A
      // line with actual minutes shows those, not its billed hours: 12 minutes
      // billed as 0.25 h opens at 0.20, so entering 0.25 is a change.
      if (selectedItems.transactionID && selectedItems.minutes === undefined) {
         setHoursInput(Number.isFinite(savedActualMinutes) ? minutesToHoursText(savedActualMinutes) : String(selectedItems.quantity ?? ''));
      }
   }, [selectedItems.transactionID, selectedItems.quantity, selectedItems.minutes, savedActualMinutes]);

   useEffect(() => {
      // After a save the form resets minutes to its initial '' (typing never
      // does: a cleared or zero entry sets null). Clear the typed hours too, so
      // the next entry does not show the last line's hours while it bills none.
      if (selectedItems.minutes === '' && !selectedItems.transactionID) setHoursInput('');
   }, [selectedItems.minutes, selectedItems.transactionID]);

   const enterDuration = (hoursStr, minutesValue) => {
      setHoursInput(hoursStr);
      setStartTime(dayjs().format());
      setEndTime(dayjs().format());
      setMinutes(minutesValue);
      handleTimeCalculation(minutesValue, selectedTeamMember, dayjs().format(), dayjs().format(), updateSelectedItems, increment, setTimeError);
   };
   const minuteChoices = billingMinuteChoices(previewIncrement);
   // A saved line whose time was never touched has no entered minutes: its quick
   // choice is derived from the duration the hours box shows. Display only; the
   // saved value changes when the user edits. Actual minutes match exactly; a
   // line without them matches the choice that bills its saved hours, since
   // 0.1667 h converts back to 10.002 minutes, not the 10-minute choice.
   const untouchedSaved = selectedItems.transactionID && selectedItems.minutes === undefined;
   let chosenMinutes = '';
   if (untouchedSaved && !Number.isFinite(savedActualMinutes)) {
      const savedHours = Number(selectedItems.quantity);
      const match = selectedItems.quantity === '' || selectedItems.quantity == null ? undefined : minuteChoices.find(choice => incrementHours(choice, previewIncrement) === savedHours);
      if (match !== undefined) chosenMinutes = match;
   } else {
      const shownMinutes = untouchedSaved ? savedActualMinutes : selectedItems.minutes;
      if (minuteChoices.includes(Number(shownMinutes))) chosenMinutes = Number(shownMinutes);
   }
   const teamMemberHint = selectedTeamMember ? timeError : 'Select a team member first';

   return (
      <Grid container spacing={2}>
         <Grid item xs={12} sm={6}>
            <Autocomplete
               fullWidth
               required
               size='small'
               value={selectedGeneralWorkDescription}
               onChange={(e, value) => updateSelectedItems('selectedGeneralWorkDescription', value)}
               getOptionLabel={option => (option ? option.general_work_description : '') || ''}
               options={workDescriptionOptions(workDescriptions, selectedGeneralWorkDescription?.general_work_description_id)}
               isOptionEqualToValue={(a, b) => String(a.general_work_description_id) === String(b.general_work_description_id)}
               renderOption={(props, option) => <li {...props} key={option.general_work_description_id}>{option.general_work_description}</li>}
               renderInput={params => <TextField {...params} fullWidth size='small' label='General work description' variant='outlined' required error={Boolean(fieldErrors.description)} helperText={fieldErrors.description} />}
            />
         </Grid>
         <Grid item xs={12}>
            <TextField
               fullWidth
               variant='outlined'
               size='small'
               label='Work completed on job'
               value={detailedJobDescription}
               onChange={e => updateSelectedItems('detailedJobDescription', e.target.value)}
            />
         </Grid>
         {incrementError && (
            <Grid item xs={12}>
               <LoadError message={`This business's billing increment could not be loaded, so new or changed time cannot be saved yet. ${incrementError}`} onRetry={retryIncrement} />
            </Grid>
         )}
         <Grid item xs={12} sm={6}>
            <TextField
               fullWidth
               variant='outlined'
               size='small'
               type='number'
               label='Time (hours)'
               error={Boolean(selectedTeamMember && timeError) || Boolean(fieldErrors.time)}
               helperText={teamMemberHint || `Decimal hours from your tracker (e.g. 0.25 = 15 min, 1.05 = 1h 3m). ${incrementPending ? "Loading this business's billing increment…" : `Rounded up to the next ${incrementHours(previewIncrement, previewIncrement)} hour (${previewIncrement}-minute increments).`}`}
               inputProps={{ step: String(billingHoursStep(previewIncrement)), min: '0' }}
               value={hoursInput}
               disabled={!selectedTeamMember}
               onChange={e => {
                  const hoursStr = e.target.value;
                  const hoursNum = Number(hoursStr);
                  // Fractions of a minute are kept: rounding first would bill 0.09 h
                  // (5.4 min) at a five-minute business as 5 minutes, not 10.
                  enterDuration(hoursStr, Number.isFinite(hoursNum) ? hoursToMinutes(hoursNum) : '');
               }}
            />
         </Grid>
         <Grid item xs={12} sm={6}>
            <TextField
               fullWidth
               select
               variant='outlined'
               size='small'
               label='Minutes (quick choice)'
               error={Boolean(selectedTeamMember && timeError)}
               helperText={teamMemberHint || undefined}
               value={chosenMinutes}
               disabled={!selectedTeamMember || incrementPending}
               onChange={e => {
                  const minutesValue = Number(e.target.value);
                  // Full hours, not the four-decimal billed ones: 0.0833 sits below
                  // the 5-minute step, so one spinner step up gave 5 minutes again.
                  enterDuration(String(minutesValue / 60), minutesValue);
               }}
            >
               {minuteChoices.map(choice => <MenuItem key={choice} value={choice}>{`${choice} min (${incrementHours(choice, previewIncrement)} h)`}</MenuItem>)}
            </TextField>
         </Grid>
         <Grid item xs={12} sm={6}>
            <FormControlLabel control={<Checkbox checked={isTransactionBillable} onChange={e => updateSelectedItems('isTransactionBillable', e.target.checked)} />} label='Billable' />
         </Grid>
         {covered && (
            <Grid item xs={12} sm={6}>
               <FormControl component='fieldset'>
                  <FormLabel id='in-addition-to-monthly-label' sx={{ color: 'text.primary' }}>Is this in addition to the client's recurring base fee?</FormLabel>
                  <RadioGroup
                     row
                     aria-labelledby='in-addition-to-monthly-label'
                     name='isInAdditionToMonthlyCharge'
                     value={isInAdditionToMonthlyCharge ? 'true' : 'false'}
                     onChange={e => updateSelectedItems('isInAdditionToMonthlyCharge', e.target.value === 'true')}
                  >
                     <FormControlLabel value={true} control={<Radio />} label='Yes' />
                     <FormControlLabel value={false} control={<Radio />} label='No' />
                  </RadioGroup>
               </FormControl>
            </Grid>
         )}
      </Grid>
   );
}
