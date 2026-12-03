import { useId } from 'react';
import { Box, Stack, Tooltip, Typography } from '@mui/material';
import { formatBoolean } from './gridFormatters';

// A label reads without a trailing colon; the layout already pairs it with its value.
const rowLabel = label => (typeof label === 'string' ? label.replace(/\s*:\s*$/, '') : label);
// A yes/no flag reads Yes or No and a missing value reads as an em dash; anything else shows as given.
const rowValue = value => (typeof value === 'boolean' || value == null || value === '' ? formatBoolean(value) : value);

// Label and value pairs. Each row is [label, value, tooltip?]; a tooltip explains a derived amount.
export function DetailRows({ rows }) {
   const sectionId = useId();
   return (
      <Box component='dl' sx={{
         m: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 0.9fr) minmax(0, 1fr)', gap: '5px 10px',
         fontSize: 13, fontVariantNumeric: 'tabular-nums', '& dt': { opacity: 0.8 }, '& dd': { m: 0, overflowWrap: 'anywhere' }
      }}>
         {rows.map(([label, rawValue, tooltip], index) => {
            const value = rowValue(rawValue);
            return (
               <Box key={label} sx={{ display: 'contents' }}>
                  <dt id={`${sectionId}-${index}`}>{rowLabel(label)}</dt>
                  <dd aria-labelledby={`${sectionId}-${index}`}>
                     {tooltip ? (
                        <Tooltip arrow describeChild title={tooltip}>
                           <Box component='span' tabIndex={0} sx={{ textDecoration: 'underline dotted', textUnderlineOffset: 3, cursor: 'help' }}>{value}</Box>
                        </Tooltip>
                     ) : value}
                  </dd>
               </Box>
            );
         })}
      </Box>
   );
}

export function DetailSection({ title, children }) {
   return (
      <Stack component='section' spacing={1} sx={{ minWidth: 0 }}>
         <Typography component='h3' variant='overline' color='text.secondary' sx={{ textTransform: 'none' }}>{title}</Typography>
         {children}
      </Stack>
   );
}
