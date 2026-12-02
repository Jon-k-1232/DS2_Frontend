import { Button, Chip, InputAdornment, Paper, Stack, TextField } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';

export default function FilterToolbar({ children, onClear, activeCount = 0, embedded = false }) {
   return (
      <Stack
         component={embedded ? 'div' : Paper}
         {...(!embedded && { variant: 'outlined' })}
         role='group'
         aria-label='Filters'
         direction='row'
         useFlexGap
         flexWrap='wrap'
         alignItems='center'
         gap={1.5}
         sx={{ px: 2, py: 1.5, borderRadius: 2 }}
      >
         {children}
         {activeCount > 0 && <Chip size='small' label={`${activeCount} active`} />}
         {onClear && <Button size='small' color='inherit' disabled={activeCount === 0} onClick={onClear}>Clear filters</Button>}
      </Stack>
   );
}

// The register owns the input value and its debounced query.
export function SearchFilterToolbar({ label, value, onChange, inputRef }) {
   return (
      <FilterToolbar activeCount={value ? 1 : 0} onClear={() => onChange('')}>
         <TextField
            size='small'
            variant='outlined'
            placeholder={label}
            inputProps={{ 'aria-label': label }}
            value={value}
            onChange={event => onChange(event.target.value)}
            inputRef={inputRef}
            InputProps={{ startAdornment: <InputAdornment position='start'><SearchIcon fontSize='small' /></InputAdornment> }}
            sx={{ minWidth: 220 }}
         />
      </FilterToolbar>
   );
}
