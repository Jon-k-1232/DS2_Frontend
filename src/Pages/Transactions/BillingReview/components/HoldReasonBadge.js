import { Chip } from '@mui/material';

const COLORS = {
   no_matching_customer: { bg: '#d32f2f', label: 'No client match' },
   new_customer_needs_addition: { bg: '#ef6c00', label: 'New client – needs to be added' },
   employee_not_matched: { bg: '#c2185b', label: 'Employee unmatched' },
   // Yellow: white text fails contrast on it, so this badge has dark text.
   low_ai_confidence: { bg: '#fbc02d', color: 'rgba(0, 0, 0, 0.87)', label: 'Low confidence' },
   ambiguous_category: { bg: '#1976d2', label: 'Ambiguous category' },
   missing_required_field: { bg: '#6a1b9a', label: 'Missing field' },
   bedrock_error: { bg: '#7b1fa2', label: 'AI error' },
   ai_cost_cap_reached: { bg: '#455a64', label: 'Cost cap' },
   legacy_pre_ai: { bg: '#9e9e9e', label: 'Legacy hold' },
   ambiguous_customer_match: { bg: '#00796b', label: 'Ambiguous client match' },
   missing_current_year_job: { bg: '#5d4037', label: 'No job for the requested tax year' },
   no_matching_job: { bg: '#6d4c41', label: 'No matching job' },
   transaction_deleted: { bg: '#0277bd', label: 'Transaction deleted — review again' },
   not_processed: { bg: '#546e7a', label: 'Not processed yet' }
};

// Client-related codes keep "customer" in their raw value, so any screen that
// shows them must use these labels rather than the code.
export const CLIENT_REASON_LABELS = Object.fromEntries(
   ['no_matching_customer', 'new_customer_needs_addition', 'ambiguous_customer_match'].map(code => [code, COLORS[code].label])
);

export default function HoldReasonBadge({ reason }) {
   const meta = COLORS[reason] || { bg: '#9e9e9e', label: reason || 'Unknown' };
   return (
      <Chip
         size='small'
         data-testid='hold-reason-badge'
         label={meta.label}
         sx={{ backgroundColor: meta.bg, color: meta.color || 'white', fontWeight: 500 }}
      />
   );
}
