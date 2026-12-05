import { Accordion, AccordionDetails, Alert, AccordionSummary, TextField, Typography } from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';

// A complete saved-through time with its time zone, e.g. 2026-09-26T17:00:00Z or 2026-09-26T10:00:00-07:00.
const SAVED_THROUGH = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/i;
// Date.parse rolls some impossible dates (2026-02-30) over instead of rejecting them, so the day is checked against the calendar first.
const isCalendarDate = text => {
  const [year, month, day] = text.slice(0, 10).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};
export const isSavedThroughTime = value => {
  const text = String(value).trim();
  return SAVED_THROUGH.test(text) && isCalendarDate(text) && !Number.isNaN(Date.parse(text));
};

export default function ReportHistoryFilter({ value, onChange, error = null }) {
  return <>
    <Accordion disableGutters elevation={0} sx={{ border: 1, borderColor: 'divider' }}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}><Typography>Advanced: reproduce an earlier report</Typography></AccordionSummary>
      <AccordionDetails>
        <TextField size="small" fullWidth label="Include records saved through" value={value} onChange={e => onChange(e.target.value)} error={Boolean(error)}
          helperText={error || "Leave blank to include everything known now. To reproduce a saved report, paste its exact saved-through time, including the time zone (for example, 2026-09-26T17:00:00Z)."} />
      </AccordionDetails>
    </Accordion>
    {/* Outside the accordion, so the warning is still announced and seen when the section is collapsed. */}
    {error && <Alert severity="warning" role="alert" sx={{ mt: 1 }}>{error}</Alert>}
  </>;
}
