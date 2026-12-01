import { Chip, Tooltip } from '@mui/material';

export default function AiSuggestionChip({ entry }) {
   if (!entry) return null;
   const conf = entry.ai_confidence != null ? Number(entry.ai_confidence) : null;
   const suggested = [
      entry.ai_suggested_category,
      entry.suggested_customer_display_name,
      entry.suggested_customer_display,
      entry.suggested_customer_id,
      entry.suggested_general_work_description_id,
      entry.ai_reason,
      conf
   ].some(v => v != null && v !== '');
   if (!suggested) return (
      <Tooltip title='This entry was not processed by AI or AI was unavailable.' describeChild arrow>
         <Chip size='small' label='No AI suggestion' variant='outlined' />
      </Tooltip>
   );
   const label = entry.ai_suggested_category || entry.suggested_customer_display_name || 'AI suggestion';
   const conf2 = conf != null ? ` · ${conf.toFixed(2)}` : '';
   return (
      <Tooltip title={entry.ai_reason || 'AI suggestion'} arrow>
         <Chip size='small' label={`AI: ${label}${conf2}`} variant='outlined' />
      </Tooltip>
   );
}
