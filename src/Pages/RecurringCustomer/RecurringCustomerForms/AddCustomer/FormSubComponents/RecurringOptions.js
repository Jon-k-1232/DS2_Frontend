import CustomerPicker from '../../../../../Components/Lookups/CustomerPicker';
import React from 'react';
import { Grid, TextField, Autocomplete } from '@mui/material';
import { DatePicker, LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import dayjs from 'dayjs';
import { startDatePatch } from '../../../../Customer/CustomerForms/AddCustomer/FormSubComponents/RecurringCustomerForm';

const frequencies = ['Monthly', 'Quarterly', 'Semiannual', 'Annual'];
const billingDays = ['1', '15'];

export default function RecurringOptions({ customerData, selectedItems, setSelectedItems }) {
  const { selectedCustomer, selectedBillingDay, selectedFrequency, recurringAmount, selectedStartDate } = selectedItems;

  const handleAutocompleteChange = field => (event, value) => {
    setSelectedItems(prevItems => ({ ...prevItems, [field]: value }));
  };

  const handleInputChange = field => event => {
    setSelectedItems(prevItems => ({ ...prevItems, [field]: event.target.value }));
  };

  const renderAutocomplete = (value, onChange, options, label) => (
    <Autocomplete
      fullWidth
      required
      size='small'
      value={value}
      onChange={onChange}
      getOptionLabel={option => option.display_name || option || ''}
      isOptionEqualToValue={(option, value) => option.user_id === value.user_id}
      options={options || []}
      renderInput={params => <TextField {...params} fullWidth label={label} variant='outlined' size='small' />}
    />
  );

  return (
    <LocalizationProvider dateAdapter={AdapterDayjs}>
      <Grid container spacing={2}>
        <Grid item xs={12} sm={6}>
          <CustomerPicker fullWidth size='small' customerData={customerData} label='Select client' value={selectedCustomer} onChange={value=>handleAutocompleteChange('selectedCustomer')(null,value)}/>
        </Grid>
        <Grid item xs={12} sm={6}>
          {renderAutocomplete(selectedBillingDay, handleAutocompleteChange('selectedBillingDay'), billingDays, 'Select billing day')}
        </Grid>
        <Grid item xs={12} sm={6}>
          {renderAutocomplete(selectedFrequency, handleAutocompleteChange('selectedFrequency'), frequencies, 'Select billing frequency')}
        </Grid>
        <Grid item xs={12} sm={6}>
          <TextField
            fullWidth
            variant='outlined'
            size='small'
            type='number'
            label='Recurring amount'
            value={recurringAmount}
            onChange={handleInputChange('recurringAmount')}
          />
        </Grid>
        <Grid item xs={12} sm={6}>
          <DatePicker
            required
            label='Select start date'
            value={selectedStartDate || dayjs()}
            onChange={newValue => setSelectedItems(prevItems => ({ ...prevItems, ...startDatePatch(newValue) }))}
            slotProps={{ textField: { variant: 'outlined', size: 'small', fullWidth: true } }}
          />
        </Grid>
      </Grid>
    </LocalizationProvider>
  );
}
