import { Autocomplete, TextField } from '@mui/material';

// USPS state, district, territory and military codes. The field stays free
// text (freeSolo): the list is a suggestion, never a restriction.
export const USPS_STATE_CODES = [
   'AL', 'AK', 'AS', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'GU', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY',
   'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'MP', 'OH', 'OK',
   'OR', 'PA', 'PR', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VI', 'VA', 'WA', 'WV', 'WI', 'WY', 'AA', 'AE', 'AP'
];

export default function StateField({ value, onChange, variant = 'outlined', size = 'small', sx, fullWidth = true }) {
   const text = value ?? '';
   return (
      <Autocomplete
         size={size}
         freeSolo
         options={USPS_STATE_CODES}
         inputValue={text}
         onInputChange={(_event, next) => onChange(next)}
         sx={sx}
         fullWidth={fullWidth}
         renderInput={params => <TextField {...params} fullWidth variant={variant} size={size} label='State' />}
      />
   );
}
