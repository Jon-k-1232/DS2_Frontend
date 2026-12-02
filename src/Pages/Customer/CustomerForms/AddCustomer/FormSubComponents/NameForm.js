import { Grid, TextField } from '@mui/material';

// errors is optional ({ customerBusinessName, customerFirstName, customerLastName } -> message).
export default function CustomerNameForm({ selectedItems, setSelectedItems, errors = {} }) {
  const { customerFirstName, customerLastName, customerBusinessName, isCommercialCustomer } = selectedItems;

  return (
    <Grid container spacing={2}>
      {isCommercialCustomer && (
        <Grid item xs={12} sm={6}>
          <TextField
            fullWidth
            variant='outlined'
            size='small'
            label='Business name'
            value={customerBusinessName}
            error={Boolean(errors.customerBusinessName)}
            helperText={errors.customerBusinessName}
            onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerBusinessName: e.target.value }))}
          />
        </Grid>
      )}
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          label='First name'
          value={customerFirstName}
          error={Boolean(errors.customerFirstName)}
          helperText={errors.customerFirstName}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerFirstName: e.target.value }))}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          label='Last name'
          value={customerLastName}
          error={Boolean(errors.customerLastName)}
          helperText={errors.customerLastName}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerLastName: e.target.value }))}
        />
      </Grid>
    </Grid>
  );
}
