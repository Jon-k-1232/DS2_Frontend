import { Button, Chip, Stack } from '@mui/material';

// Layout only: the page supplies its search, pickers and chips. Use small TextFields without
// multi-line helperText, so the controls stay on one line of the toolbar.
// Clear is shown when `onClear` is given, and disabled while `activeCount` is 0.
export default function FilterToolbar({ children, onClear, activeCount }) {
   return (
      <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' gap={1.5} sx={{ px: 2, py: 1.5 }}>
         {children}
         {activeCount > 0 && <Chip size='small' label={`${activeCount} active`} />}
         {onClear && <Button size='small' color='inherit' disabled={activeCount === 0} onClick={onClear}>Clear</Button>}
      </Stack>
   );
}
