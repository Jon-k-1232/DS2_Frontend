import { useId } from 'react';
import { Box, Stack, Tooltip, Typography } from '@mui/material';

// Label and value pairs. Each row is [label, value, tooltip?]; a tooltip explains a derived amount.
export function DetailRows({ rows }) {
   const sectionId = useId();
   return (
      <Box component='dl' sx={{
         m: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 0.9fr) minmax(0, 1fr)', gap: '5px 10px',
         fontSize: 13, fontVariantNumeric: 'tabular-nums', '& dt': { opacity: 0.8 }, '& dd': { m: 0, overflowWrap: 'anywhere' }
      }}>
         {rows.map(([label, value, tooltip], index) => (
            <Box key={label} sx={{ display: 'contents' }}>
               <dt id={`${sectionId}-${index}`}>{label}</dt>
               <dd aria-labelledby={`${sectionId}-${index}`}>
                  {tooltip ? (
                     <Tooltip arrow describeChild title={tooltip}>
                        <Box component='span' tabIndex={0} sx={{ textDecoration: 'underline dotted', textUnderlineOffset: 3, cursor: 'help' }}>{value}</Box>
                     </Tooltip>
                  ) : value}
               </dd>
            </Box>
         ))}
      </Box>
   );
}

export function DetailSection({ title, children }) {
   return (
      <Stack component='section' spacing={1} sx={{ minWidth: 0 }}>
         <Typography component='h3' variant='overline' color='text.secondary'>{title}</Typography>
         {children}
      </Stack>
   );
}
