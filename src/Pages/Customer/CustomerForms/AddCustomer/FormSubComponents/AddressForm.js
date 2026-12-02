import { Grid, TextField } from '@mui/material';
import StateField from './StateField';

export default function AddressForm({ selectedItems, setSelectedItems }) {
  const { customerStreet, customerCity, customerState, customerZip, customerPhone, customerEmail } = selectedItems;

  return (
    <Grid container spacing={2}>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          label='Street address'
          value={customerStreet}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerStreet: e.target.value }))}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          label='City'
          value={customerCity}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerCity: e.target.value }))}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <StateField fullWidth
          variant='outlined'
          size='small'
          value={customerState}
          onChange={next => setSelectedItems(otherItems => ({ ...otherItems, customerState: next }))}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          type='text'
          inputProps={{ inputMode: 'numeric', maxLength: 10 }}
          variant='outlined'
          size='small'
          label='Zip'
          value={customerZip}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerZip: e.target.value }))}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          type='tel'
          label='Phone'
          value={customerPhone}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerPhone: e.target.value }))}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField
          fullWidth
          variant='outlined'
          size='small'
          type='email'
          label='Email'
          value={customerEmail}
          onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerEmail: e.target.value }))}
        />
      </Grid>
    </Grid>
  );
}
