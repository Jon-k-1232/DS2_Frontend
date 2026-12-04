import { suggestedClientName } from '../resolveReviewClient';
import { Chip, Tooltip } from '@mui/material';

export const hasAiSuggestion = entry => Boolean(
   entry?.ai_suggested_category?.trim() || suggestedClientName(entry) ||
   Number(entry?.suggested_customer_id) > 0 || Number(entry?.suggested_general_work_description_id) > 0
);

export default function AiSuggestionChip({ entry }) {
   if (!entry) return null;
   const conf = entry.ai_confidence != null ? Number(entry.ai_confidence) : null;
   if (!hasAiSuggestion(entry)) return (
      <Tooltip title='This entry was not processed by AI or AI was unavailable.' describeChild arrow>
         <Chip size='small' label='No AI suggestion' variant='outlined' />
      </Tooltip>
   );
   const label = entry.ai_suggested_category?.trim() || suggestedClientName(entry) || 'AI suggestion';
   const conf2 = conf != null ? ` · ${conf.toFixed(2)}` : '';
   return (
      <Tooltip title={entry.ai_reason || 'AI suggestion'} arrow>
         <Chip size='small' label={`AI: ${label}${conf2}`} variant='outlined' />
      </Tooltip>
   );
}
