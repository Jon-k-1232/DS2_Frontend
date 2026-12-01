import { Children, isValidElement } from 'react';
import { Box, Paper, Stack, Tooltip, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';

// An outlined card, exposed as a region named by `label`. `header` sits above the children.
export function SummaryCard({ label, header, children, sx, ...props }) {
   return (
      <Paper variant='outlined' component='section' aria-label={label} {...props}
         sx={{ p: 2.5, borderRadius: 2, mb: 2, fontVariantNumeric: 'tabular-nums', ...sx }}>
         <Stack spacing={2}>
            {header}
            {children}
         </Stack>
      </Paper>
   );
}

// `value` arrives already formatted. `hero` marks the figure the card is about.
export function StatTile({ title, value, note, explanation, hero }) {
   return (
      <Tooltip arrow describeChild placement='top' title={explanation}>
         <Stack tabIndex={0} role='group' aria-label={title} spacing={0.5} sx={{
            p: 1.5, borderRadius: 1, border: 1, overflowWrap: 'anywhere', cursor: 'help',
            borderColor: hero ? theme => alpha(theme.palette.primary.main, 0.35) : 'divider',
            bgcolor: hero ? theme => alpha(theme.palette.primary.main, 0.05) : 'grey.100',
            '&:hover, &:focus-visible': { borderColor: 'primary.main' },
            '&:focus-visible': { outline: theme => `2px solid ${theme.palette.primary.main}`, outlineOffset: 2 }
         }}>
            <Stack direction='row' alignItems='center' justifyContent='space-between' gap={0.5}>
               <Typography variant='caption' color={hero ? 'primary.dark' : 'text.secondary'} fontWeight={600}>{title}</Typography>
               <Box component='span' aria-hidden='true' sx={{ border: 1, borderColor: 'divider', borderRadius: '50%', px: 0.5, fontSize: 10 }}>?</Box>
            </Stack>
            <Typography fontSize={hero ? 25 : 19} fontWeight={700}>{value}</Typography>
            <Typography variant='caption' color='text.secondary'>{note}</Typography>
         </Stack>
      </Tooltip>
   );
}

// A responsive grid of tiles, two across on narrow screens. On wide screens there are `columns` across
// (default: one per child) and a leading hero tile is wider. Pass `hero` when the children cannot say so,
// as with loading placeholders.
export function StatTileGroup({ children, columns, hero, sx, ...props }) {
   const tiles = Children.toArray(children);
   const count = columns || tiles.length || 1;
   const wideFirst = hero ?? Boolean(isValidElement(tiles[0]) && tiles[0].props.hero);
   const equal = number => `repeat(${number}, minmax(0, 1fr))`;
   const wide = wideFirst ? ['minmax(0, 1.35fr)', count > 1 && equal(count - 1)].filter(Boolean).join(' ') : equal(count);
   return (
      <Box {...props} sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: equal(Math.min(count, 2)), lg: wide }, ...sx }}>
         {children}
      </Box>
   );
}
