import { Grid, FormControlLabel, Checkbox } from '@mui/material';

export default function CustomerSettings({ selectedItems, setSelectedItems }) {
  const { isCustomerActive, isCustomerBillable, isCustomerRecurring } = selectedItems;

  return (
    <Grid container spacing={2}>
      <Grid item xs={12} sm={6}>
        <FormControlLabel
          control={
            <Checkbox
              checked={isCustomerActive || false}
              onChange={e => setSelectedItems(otherItems => ({ ...otherItems, isCustomerActive: e.target.checked }))}
            />
          }
          label='Client active'
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <FormControlLabel
          control={
            <Checkbox
              checked={isCustomerBillable || false}
              onChange={e => setSelectedItems(otherItems => ({ ...otherItems, isCustomerBillable: e.target.checked }))}
            />
          }
          label='Client billable'
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <FormControlLabel
          control={
            <Checkbox
              checked={isCustomerRecurring || false}
              onChange={e => setSelectedItems(otherItems => ({ ...otherItems, isCustomerRecurring: e.target.checked }))}
            />
          }
          label='Recurring billing'
        />
      </Grid>
    </Grid>
  );
}
