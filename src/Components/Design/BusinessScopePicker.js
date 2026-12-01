import { useState } from 'react';
import { Box, TextField, ToggleButton, ToggleButtonGroup } from '@mui/material';
import EntityPicker from '../BillingEntities/EntityPicker';

const toggleLimit = 4;
// Bookmarks and the default rules can select a retired business. Keep that scope visible.
const visibleBusinesses = (entities, selected, allowInactive) =>
   entities.filter(business => allowInactive || business.active || Number(business.billing_entity_id) === Number(selected));

// One business out of an already loaded list: a toggle for a few, else a select.
// The caller owns the list and the selection.
export function BusinessChoice({ entities, value, onChange, label = 'Business', allowInactive = false, disabled = false }) {
   const options = visibleBusinesses(entities, value, allowInactive);
   const name = business => business.active ? business.name : `${business.name} (inactive)`;
   const unavailable = business => !allowInactive && !business.active;
   if (options.length > toggleLimit) return (
      <TextField select size='small' label={label} SelectProps={{ native: true }} value={value} disabled={disabled}
         onChange={event => onChange(Number(event.target.value))} sx={{ width: 240, maxWidth: '100%' }}>
         {options.map(business => <option key={business.billing_entity_id} value={business.billing_entity_id} disabled={unavailable(business)}>{name(business)}</option>)}
      </TextField>
   );
   return (
      <ToggleButtonGroup exclusive size='small' aria-label={label} value={value ? Number(value) : null} disabled={disabled}
         onChange={(_, chosen) => { if (chosen != null) onChange(chosen); }}
         sx={{
            p: 0.375, maxWidth: '100%', flexWrap: 'wrap', bgcolor: 'grey.100', border: 1, borderColor: 'divider', borderRadius: 1,
            '& .MuiToggleButtonGroup-grouped': { border: 0, borderRadius: 1, m: 0, px: 1.25, py: 0.5, textTransform: 'none', overflowWrap: 'anywhere' },
            '& .Mui-selected, & .Mui-selected:hover': { color: 'primary.dark', bgcolor: 'background.paper', boxShadow: 1 }
         }}>
         {options.map(business => (
            <ToggleButton key={business.billing_entity_id} value={Number(business.billing_entity_id)} disabled={disabled || unavailable(business)}>
               {name(business)}
            </ToggleButton>
         ))}
      </ToggleButtonGroup>
   );
}

// EntityPicker sized for a page header or toolbar: it still loads the businesses, applies the remembered and
// default choice and saves a manual one. A single-business scope with few businesses is shown as a toggle once
// one is selected; `all`, a longer list, and an empty selection use the select, which a form can require.
// A select that has had focus stays, so choosing from it never removes the focused control.
export default function BusinessScopePicker({ label = 'Business', ...props }) {
   const { value, all, allowInactive, disabled } = props;
   const [keepSelect, setKeepSelect] = useState(false);
   const toggle = ({ entities, choose }) => {
      const options = visibleBusinesses(entities, value, allowInactive);
      const selected = options.some(business => Number(business.billing_entity_id) === Number(value));
      if (keepSelect || all || !selected || options.length > toggleLimit) return null;
      return <BusinessChoice entities={entities} value={value} onChange={choose} label={label} allowInactive={allowInactive} disabled={disabled} />;
   };
   return (
      <Box sx={{ display: 'contents' }} onFocus={event => { if (event.target.tagName === 'SELECT') setKeepSelect(true); }}>
         <EntityPicker {...props} label={label} toolbar renderControl={toggle} />
      </Box>
   );
}
