import EntityPicker from '../../../../../Components/BillingEntities/EntityPicker';
import { Stack, TextField, FormControl, RadioGroup, FormControlLabel, Radio, Autocomplete } from '@mui/material';
import { DateTimePicker, LocalizationProvider } from '@mui/x-date-pickers';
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

export default function RecurringCustomerForm({ selectedItems, setSelectedItems, showBusinessPicker = true }) {
  const { recurringAmount, billingCycle, subscriptionFrequency, selectedStartDate } = selectedItems;

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <Stack spacing={2}>
        {showBusinessPicker && <EntityPicker value={selectedItems.entityId} onChange={entityId=>setSelectedItems(v=>({...v,entityId}))} />}
        <DateTimePicker
          sx={{ width: 350 }}
          className='recurringDate'
          required
          label='Select Start Date'
          value={selectedStartDate || dayjs()}
          onChange={newValue => setSelectedItems(otherItems => ({ ...otherItems, ...startDatePatch(newValue) }))}
          renderInput={params => <TextField {...params} />}
        />

        <Autocomplete
          required
          size='small'
          sx={{ width: 350 }}
          value={subscriptionFrequency || null}
          onChange={(event, newValue) => {
            setSelectedItems(otherItems => ({
              ...otherItems,
              subscriptionFrequency: newValue
            }));
          }}
          options={frequencies}
          renderInput={params => <TextField {...params} label={'Subscription Frequency'} variant='standard' />}
        />

        <FormControl>
          <RadioGroup
            style={{ display: 'flex', flexDirection: 'row' }}
            value={billingCycle}
            onChange={e => setSelectedItems(otherItems => ({ ...otherItems, billingCycle: e.target.value }))}
          >
            <FormControlLabel value='1' control={<Radio size='small' />} label='First of the Month' />
            <FormControlLabel value='15' control={<Radio size='small' />} label='Fifteenth of the Month' />
          </RadioGroup>
        </FormControl>

        <TextField
          sx={{ width: 350, marginLeft: '10px' }}
          variant='standard'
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
      </Stack>
    </LocalizationProvider>
  );
}
