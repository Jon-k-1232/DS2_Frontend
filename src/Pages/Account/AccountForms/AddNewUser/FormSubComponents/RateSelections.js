import { Grid, TextField } from '@mui/material';

export default function RateSelections({ selectedItems, setSelectedItems }) {
  const { costRate, billingRate } = selectedItems;

  return (
    <Grid container spacing={2}>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          type='number'
          label='Cost Rate'
          value={costRate}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, costRate: e.target.value }))}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          type='number'
          label='Billing Rate'
          value={billingRate}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, billingRate: e.target.value }))}
        />
      </Grid>
    </Grid>
  );
}
