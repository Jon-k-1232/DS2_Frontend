import { creditAmountFieldProps } from '../../../../../utils/moneyInput';
import React from 'react';
import { Grid, TextField } from '@mui/material';

export default function WriteOffOptions({ selectedItems, setSelectedItems }) {
  const { unitCost, writeoffReason } = selectedItems;

  return (
    <Grid container spacing={2}>
      <Grid item xs={12}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          type='string'
          label='Reason for write-off'
          value={writeoffReason}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, writeoffReason: e.target.value }))}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          type='number'
          label='Write-off amount'
          value={unitCost}
          {...creditAmountFieldProps(unitCost)}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, unitCost: e.target.value }))}
        />
      </Grid>
    </Grid>
  );
}
