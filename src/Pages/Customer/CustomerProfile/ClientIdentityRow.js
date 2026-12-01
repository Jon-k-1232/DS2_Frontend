import { Stack, Typography } from '@mui/material';
import EntityPicker from '../../../Components/BillingEntities/EntityPicker';

// The row that names the client and holds the profile's Business selector. It wraps on narrow screens,
// keeping the client number beside the selector where they fit.
export default function ClientIdentityRow({ customerData, entityId, onEntityChange }) {
   const { business_name, customer_name, customer_id, is_commercial_customer, is_customer_active } = customerData;

   return (
      // The top padding keeps the Business label clear of the tab underline.
      <Stack direction='row' useFlexGap flexWrap='wrap' gap={2} alignItems='center' justifyContent='space-between' sx={{ pt: 2, pb: 0.75 }}>
         <Typography variant='h3' sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{business_name || customer_name}</Typography>
         <Typography variant='h5'>{is_customer_active ? 'Active' : 'Inactive'}</Typography>
         <Typography variant='h5'>Client Type: {is_commercial_customer ? 'Commercial' : 'Individual'}</Typography>
         <Stack direction='row' useFlexGap flexWrap='wrap' gap={2} alignItems='center' sx={{ maxWidth: '100%' }}>
            <Typography variant='h5'>Client: {customer_id}</Typography>
            <EntityPicker compact allowInactive label='Business' value={entityId} onChange={onEntityChange} customerId={customer_id} />
         </Stack>
      </Stack>
   );
}
