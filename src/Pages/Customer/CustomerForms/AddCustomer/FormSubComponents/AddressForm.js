import { Stack, TextField } from '@mui/material';
import StateField from './StateField';

export default function AddressForm({ selectedItems, setSelectedItems }) {
  const { customerStreet, customerCity, customerState, customerZip, customerPhone, customerEmail } = selectedItems;

  return (
    <>
      <Stack>
        <Stack direction='row' alignItems='right' justifyContent='space-between' mb={2}>
          <TextField
            sx={{ width: 350 }}
            variant='standard'
            label='Street Address'
            value={customerStreet}
            onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerStreet: e.target.value }))}
          />
        </Stack>
        <Stack direction='row' alignItems='right' justifyContent='space-between' mb={2}>
          <TextField
            sx={{ marginRight: '10px' }}
            variant='standard'
            label='City'
            value={customerCity}
            onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerCity: e.target.value }))}
          />
          <StateField
            sx={{ marginRight: '10px', marginLeft: '10px', minWidth: 120 }}
            value={customerState}
            onChange={next => setSelectedItems(otherItems => ({ ...otherItems, customerState: next }))}
          />
          <TextField
            sx={{ marginLeft: '10px' }}
            type='text'
            inputProps={{ inputMode: 'numeric', maxLength: 10 }}
            variant='standard'
            label='Zip'
            value={customerZip}
            onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerZip: e.target.value }))}
          />
        </Stack>
        <Stack direction='row' alignItems='right' mb={2}>
          <TextField
            variant='standard'
            sx={{ marginRight: '10px' }}
            type='tel'
            label='Phone'
            value={customerPhone}
            onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerPhone: e.target.value }))}
          />
          <TextField
            variant='standard'
            sx={{ marginLeft: '10px' }}
            type='email'
            label='Email'
            value={customerEmail}
            onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerEmail: e.target.value }))}
          />
        </Stack>
      </Stack>
    </>
  );
}
