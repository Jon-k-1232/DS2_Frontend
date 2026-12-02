import { Stack, TextField } from '@mui/material';

// errors is optional ({ customerBusinessName, customerFirstName, customerLastName } -> message).
export default function CustomerNameForm({ selectedItems, setSelectedItems, errors = {} }) {
  const { customerFirstName, customerLastName, customerBusinessName, isCommercialCustomer } = selectedItems;

  return (
    <>
      <Stack direction='column' spacing={{ xs: 1, sm: 2 }}>
        {isCommercialCustomer && (
          <Stack>
            <TextField
              sx={{ width: 350 }}
              variant='outlined'
              size='small'
              label='Business Name'
              value={customerBusinessName}
              error={Boolean(errors.customerBusinessName)}
              helperText={errors.customerBusinessName}
              onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerBusinessName: e.target.value }))}
            />
          </Stack>
        )}

        <Stack direction='row' spacing={{ xs: 1, sm: 2 }}>
          <TextField
            sx={{ width: 350, marginRight: '10px' }}
            variant='outlined'
            size='small'
            label='First Name'
            value={customerFirstName}
            error={Boolean(errors.customerFirstName)}
            helperText={errors.customerFirstName}
            onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerFirstName: e.target.value }))}
          />

          <TextField
            sx={{ width: 350, marginLeft: '10px' }}
            variant='outlined'
            size='small'
            label='Last Name'
            value={customerLastName}
            error={Boolean(errors.customerLastName)}
            helperText={errors.customerLastName}
            onChange={e => setSelectedItems(otherItems => ({ ...otherItems, customerLastName: e.target.value }))}
          />
        </Stack>
      </Stack>
    </>
  );
}
