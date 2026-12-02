import { Grid, Checkbox, FormControlLabel } from '@mui/material';

export default function AddressTypeSelections({ selectedItems, setSelectedItems }) {
  const { isCustomerPhysicalAddress, isCustomerBillingAddress, isCustomerMailingAddress } = selectedItems;

  return (
    <Grid container spacing={2}>
      <Grid item xs={12} sm={6}>
        <FormControlLabel
          control={
            <Checkbox
              checked={isCustomerPhysicalAddress}
              onChange={e => setSelectedItems(otherItems => ({ ...otherItems, isCustomerPhysicalAddress: e.target.checked }))}
            />
          }
          label='Physical address'
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <FormControlLabel
          control={
            <Checkbox
              checked={isCustomerBillingAddress}
              onChange={e => setSelectedItems(otherItems => ({ ...otherItems, isCustomerBillingAddress: e.target.checked }))}
            />
          }
          label='Billing address'
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <FormControlLabel
          control={
            <Checkbox
              checked={isCustomerMailingAddress}
              onChange={e => setSelectedItems(otherItems => ({ ...otherItems, isCustomerMailingAddress: e.target.checked }))}
            />
          }
          label='Mailing address'
        />
      </Grid>
    </Grid>
  );
}
