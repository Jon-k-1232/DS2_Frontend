import { useEffect } from 'react';
import EntityPicker from '../../../../../Components/BillingEntities/EntityPicker';
import { Grid, TextField, FormControl, FormLabel, RadioGroup, FormControlLabel, Radio, Autocomplete } from '@mui/material';
import { DatePicker, LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';

const frequencies = ['Monthly', 'Quarterly', 'Semiannual', 'Annual'];

// startDate is what the server prefers (recurringCustomerObjects.resolveStartDate): keep it
// in step with the picker as a plain calendar date, so an edited start date is saved and
// never shifted a day by UTC serialization. A cleared or half-typed date sends no startDate
// (never the literal "Invalid Date").
export const startDatePatch = newValue => {
  const picked = newValue ? dayjs(newValue) : null;
  return { selectedStartDate: picked, startDate: picked && picked.isValid() ? picked.format('YYYY-MM-DD') : null };
};

// The server keeps frequency case-insensitively ('monthly' from the Recurring plans page), so a saved value
// is matched to its option ignoring case; the saved value itself is left untouched until the user picks another.
export const matchFrequency = saved => {
  const text = String(saved ?? '').trim().toLowerCase();
  return frequencies.find(option => option.toLowerCase() === text) || null;
};

const standardBillDays = ['1', '15'];

export default function RecurringCustomerForm({ selectedItems, setSelectedItems, showBusinessPicker = true }) {
  const { recurringAmount, billingCycle, subscriptionFrequency, selectedStartDate } = selectedItems;
  const matchedFrequency = matchFrequency(subscriptionFrequency);
  // A saved frequency this form has no option for is still shown, never blanked.
  const frequencyOptions = subscriptionFrequency && !matchedFrequency ? [...frequencies, subscriptionFrequency] : frequencies;
  // A saved bill day other than 1 or 15 (the Recurring plans page allows 1-31) stays selectable as the current value.
  const savedBillDay = billingCycle === null || billingCycle === undefined ? '' : String(billingCycle);
  const extraBillDay = savedBillDay !== '' && !standardBillDays.includes(savedBillDay) ? savedBillDay : null;

  // New clients start on Monthly like an edited client; only on the first render, so clearing the field stays possible.
  useEffect(() => {
    setSelectedItems(otherItems => (otherItems.subscriptionFrequency ? otherItems : { ...otherItems, subscriptionFrequency: 'Monthly' }));
  }, [setSelectedItems]);

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <Grid container spacing={2}>
        {showBusinessPicker && (
          <Grid item xs={12} sm={6}>
            <EntityPicker value={selectedItems.entityId} onChange={entityId=>setSelectedItems(v=>({...v,entityId}))} />
          </Grid>
        )}
        <Grid item xs={12} sm={6}>
          <DatePicker
            required
            label='Select Start Date'
            value={selectedStartDate || dayjs()}
            onChange={newValue => setSelectedItems(otherItems => ({ ...otherItems, ...startDatePatch(newValue) }))}
            slotProps={{ textField: { variant: 'outlined', size: 'small', fullWidth: true } }}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <Autocomplete
            fullWidth
            required
            size='small'
            value={matchedFrequency || subscriptionFrequency || null}
            onChange={(event, newValue) => {
              setSelectedItems(otherItems => ({
                ...otherItems,
                subscriptionFrequency: newValue
              }));
            }}
            options={frequencyOptions}
            renderInput={params => <TextField {...params} fullWidth label={'Subscription Frequency'} variant='outlined' size='small' />}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <FormControl>
            <FormLabel id='recurring-bill-day-label'>Bill on</FormLabel>
            <RadioGroup
              aria-labelledby='recurring-bill-day-label'
              style={{ display: 'flex', flexDirection: 'row' }}
              value={savedBillDay}
              onChange={e => setSelectedItems(otherItems => ({ ...otherItems, billingCycle: e.target.value }))}
            >
              <FormControlLabel value='1' control={<Radio size='small' />} label='First of the Month' />
              <FormControlLabel value='15' control={<Radio size='small' />} label='Fifteenth of the Month' />
              {extraBillDay && <FormControlLabel value={extraBillDay} control={<Radio size='small' />} label={`Day ${extraBillDay} (current)`} />}
            </RadioGroup>
          </FormControl>
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            fullWidth
            variant='outlined'
            size='small'
            type={'number'}
            label='Recurring Amount'
            value={recurringAmount}
            onChange={e =>
              setSelectedItems(otherItems => ({
                ...otherItems,
                recurringAmount: Number(e.target.value)
              }))
            }
          />
        </Grid>
      </Grid>
    </LocalizationProvider>
  );
}
