import React from 'react';
import { Alert, AlertTitle, Box, Typography } from '@mui/material';
import { shortDate } from '../../Invoices/CreateNewInvoice/billingPeriod';

// Row-level feedback from the tracker upload / validation response:
// lineFeedback: [{ row, date, problem: 'non_work'|'vague_description', phrase?, message?, reason?, suggestion? }]
const GROUPS = [
   { problem: 'non_work', title: 'Personal or non-work time' },
   { problem: 'vague_description', title: 'Descriptions that are too vague' }
];

export const feedbackLine = item => {
   const row = `Row ${item.row ?? '?'}`;
   if (item.problem === 'non_work') {
      const when = item.date ? ` (${shortDate(item.date)})` : '';
      const phrase = item.phrase ? `"${item.phrase}" – ` : '';
      return `${row}${when}: ${phrase}${item.message || 'remove personal time from your tracker'}`;
   }
   if (item.problem === 'vague_description') {
      const why = String(item.reason || item.message || '').replace(/[.\s]+$/, '');
      return `${row}: too vague${why ? ` – ${why}` : ''}.${item.suggestion ? ` Try: ${item.suggestion}` : ''}`;
   }
   return `${row}${item.date ? ` (${shortDate(item.date)})` : ''}: ${item.message || item.reason || String(item.problem || 'needs attention').replace(/_/g, ' ')}`;
};

const warningText = w => (typeof w === 'string' ? w : w?.message || JSON.stringify(w));

// refused: the upload was rejected — every row is listed at once so the
// employee can fix the whole file in one pass. Otherwise it is a non-blocking notice.
// otherProblems: validation errors listed beside the rows (such as the B1 owner name). Each counts as a problem
// unless it only restates a listed row.
export default function LineFeedback({ lineFeedback = [], warnings = [], refused = false, otherProblems = [] }) {
   const normalize = text => String(text ?? '').toLowerCase().replace(/\s+/g, ' ').replace(/[.\s]+$/, '').trim();
   // The heading and the lists are built from the same distinct problems. The same error repeated (an identical row
   // item) is listed once; different problems on one row are listed separately.
   const seen = new Set();
   const items = (Array.isArray(lineFeedback) ? [...lineFeedback] : [])
      .sort((a, b) => (Number(a.row) || 0) - (Number(b.row) || 0))
      .filter(i => {
         const key = JSON.stringify([i.row ?? null, i.problem ?? null, normalize(i.phrase), normalize(i.message || i.reason)]);
         if (seen.has(key)) return false;
         seen.add(key);
         return true;
      });
   // Validation errors listed beside the rows (such as the B1 owner name), unless one only restates a listed row.
   const restated = new Set(items.flatMap(i => [normalize(feedbackLine(i)), normalize(`Row ${i.row}: ${i.message || i.reason || ''}`)]));
   const distinct = texts => texts.filter(text => {
      const key = normalize(text);
      if (!key || restated.has(key)) return false;
      restated.add(key);
      return true;
   });
   const extras = distinct(Array.isArray(otherProblems) ? otherProblems : []);
   const notes = distinct(Array.isArray(warnings) ? warnings.map(warningText) : []);
   const problemCount = items.length + extras.length + notes.length;
   if (!problemCount) return null;
   const known = new Set(GROUPS.map(g => g.problem));
   const groups = [...GROUPS, { problem: null, title: 'Other rows to check' }]
      .map(g => ({ ...g, items: items.filter(i => (g.problem ? i.problem === g.problem : !known.has(i.problem))) }))
      .filter(g => g.items.length);
   const title = !refused
      ? (items.length ? 'Uploaded — please review these rows' : 'Uploaded — please review these warnings')
      : `Fix ${problemCount} problem${problemCount === 1 ? '' : 's'} and upload again`;

   return (
      <Alert severity={refused ? 'error' : 'warning'} role={refused ? 'alert' : 'status'} aria-label={refused ? 'Rows to fix before uploading again' : 'Rows to review'}>
         <AlertTitle>{title}</AlertTitle>
         {!refused && items.length > 0 && <Typography variant='body2' sx={{ mb: 1 }}>Nothing was blocked. Clean these up in your tracker so future uploads go through without notes.</Typography>}
         {groups.map(group => (
            <Box key={group.title} component='section' aria-label={group.title} sx={{ mb: 1 }}>
               <Typography variant='subtitle2'>{`${group.title} (${group.items.length})`}</Typography>
               <Box component='ul' sx={{ m: 0, pl: 2.5 }}>
                  {group.items.map((item, index) => <li key={`${item.row}-${index}`}>{feedbackLine(item)}</li>)}
               </Box>
            </Box>
         ))}
         {refused && extras.length > 0 && (
            <Box component='section' aria-label='Other problems in the file' sx={{ mb: 1 }}>
               <Typography variant='subtitle2'>{`Other problems in the file (${extras.length})`}</Typography>
               <Box component='ul' sx={{ m: 0, pl: 2.5 }}>
                  {extras.map((text, index) => <li key={index}>{text}</li>)}
               </Box>
            </Box>
         )}
         {notes.length > 0 && (
            <Box component='section' aria-label='Warnings'>
               <Typography variant='subtitle2'>{`Warnings (${notes.length})`}</Typography>
               <Box component='ul' sx={{ m: 0, pl: 2.5 }}>
                  {notes.map(text => <li key={text}>{text}</li>)}
               </Box>
            </Box>
         )}
      </Alert>
   );
}
