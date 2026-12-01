import { Skeleton, Stack, Typography } from '@mui/material';
import { StatTileGroup } from './SummaryCard';

export { default as LoadError } from '../LoadError';

const placeholders = (count, height) => Array.from({ length: count }, (_, i) => <Skeleton key={i} variant='rounded' height={height} />);

// Holds a section's shape while it loads: a row of tiles and/or table rows.
export function SectionSkeleton({ tiles = 0, rows = 6, label = 'Loading' }) {
   return (
      <Stack spacing={2} role='status' aria-label={label}>
         {tiles > 0 && <StatTileGroup columns={tiles}>{placeholders(tiles, 94)}</StatTileGroup>}
         {rows > 0 && <Stack spacing={1}>{placeholders(rows, 22)}</Stack>}
      </Stack>
   );
}

// A read that succeeded and found nothing. A failed read uses LoadError instead.
export function EmptyState({ title, hint }) {
   return (
      <Stack alignItems='center' spacing={0.5} sx={{ px: 2, py: 4, textAlign: 'center' }}>
         <Typography variant='subtitle1'>{title}</Typography>
         {hint && <Typography variant='body2' color='text.secondary'>{hint}</Typography>}
      </Stack>
   );
}
