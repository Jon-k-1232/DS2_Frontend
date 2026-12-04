import React, { createContext, useContext, useState } from 'react';
import { Alert, Button, Checkbox, IconButton, Stack, TextField, Tooltip, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { PageHeader } from '../Design';
import GeneralDialog from '../Dialogs/GeneralDialog';
import ReasonDialog from './ReasonDialog';
import { SETTINGS_REASON_MIN } from './ruleHelpers';

/**
 * The live rules state for grid cells. MUI's DataGrid applies new column
 * definitions (and the `rules` captured in their renderCell) one render late,
 * so cells read the same live state as the header through context instead.
 * Pages provide it with <BillingRulesContext.Provider value={rules}>.
 */
export const BillingRulesContext = createContext(null);
const useLiveRules = fallback => useContext(BillingRulesContext) || fallback;

const LIST_FOR_KIND = { work_description: 'workDescriptions', job_type: 'jobTypes', job_category: 'jobCategories' };
const NOUN_FOR_KIND = { work_description: 'work type', job_type: 'job type', job_category: 'job category' };

// Clicks and Enter/Space on the cell's own controls (checkbox, button, select)
// must not open the row's editor. A click anywhere else in the cell opens the
// row, like every other cell in these grids.
const CONTROL = 'input, button, select, textarea, label, [role="button"], [role="combobox"], [role="option"]';
const onControl = e => Boolean(e.target?.closest?.(CONTROL));
const stop = e => {
   if (onControl(e)) e.stopPropagation();
};
const stopKeys = e => {
   if ((e.key === 'Enter' || e.key === ' ') && onControl(e)) e.stopPropagation();
};

const findItem = (data, kind, id) => (data?.[LIST_FOR_KIND[kind]] || []).find(item => Number(item.id) === Number(id));

/** The job category that makes a job type not billable, if any. */
export const blockingCategory = (data, jobType) => {
   if (!jobType || jobType.categoryId == null) return null;
   const category = (data?.jobCategories || []).find(c => Number(c.id) === Number(jobType.categoryId));
   return category && category.rule === false ? category.label || jobType.categoryLabel || `#${jobType.categoryId}` : null;
};

/** Words for one row's own rule, the inherited value and the effective result. */
export const billableSummary = (data, kind, item) => {
   if (!item) return '';
   const blocker = kind === 'job_type' ? blockingCategory(data, item) : null;
   const unlistedOff = kind === 'work_description' && data?.entity?.bill_unlisted_work === false;
   const why = blocker ? ` (category “${blocker}” is not billable)` : unlistedOff ? ' (not checked for a business that bills only checked work types)' : '';
   if (item.rule === null || item.rule === undefined) return `Inherited: ${item.effective ? 'billable' : `not billable${why}`}`;
   if (item.rule === true && !item.effective) return `Rule: billable · Effective: not billable${why}`;
   return `Rule: ${item.rule ? 'billable' : 'not billable'}`;
};

export function BusinessRulesBar({ rules, noun, title, addLabel, dialogTitle, addForm, children }) {
   const [adding, setAdding] = useState(false);
   const { entities, selectedId, select, ready, error, canEdit, message, clearMessage, retry, selectedEntity, data } = rules;
   const name = selectedEntity?.name || (selectedId == null ? 'the default business' : 'the selected business');
   return (
      <Stack spacing={1}>
         <PageHeader
            title={title}
            businessPicker={
               <Stack direction='row' spacing={0.5} alignItems='center' sx={{ maxWidth: '100%' }}>
                  <TextField
                     select
                     SelectProps={{ native: true }}
                     size='small'
                     label='Business'
                     value={selectedId ?? ''}
                     onChange={e => select(e.target.value)}
                     disabled={!entities.length}
                     InputLabelProps={{ shrink: true }}
                     sx={{ width: 280, minWidth: 0 }}
                  >
                     {selectedId == null && <option value=''>Loading businesses…</option>}
                     {entities.map(e => (
                        <option key={e.billing_entity_id} value={e.billing_entity_id}>
                           {e.name}{e.is_default ? ' (default)' : ''}
                        </option>
                     ))}
                  </TextField>
                  <Tooltip describeChild title='Billable rules apply to work for this business.'>
                     <IconButton size='small' aria-label='About business rules'><InfoOutlinedIcon fontSize='small' /></IconButton>
                  </Tooltip>
               </Stack>
            }
            actions={<Button variant='contained' size='small' startIcon={<AddIcon />} onClick={() => setAdding(true)}>{addLabel}</Button>}
         />
         {adding && (
            <GeneralDialog dialogTitle={dialogTitle} openDialogWindow onClose={() => setAdding(false)}>
               {addForm}
            </GeneralDialog>
         )}
         <Stack direction='row' useFlexGap flexWrap='wrap' gap={2} alignItems='center'>
            {children}
            <Typography variant='body2' role='status' aria-live='polite'>
               {ready ? `Billable rules for ${data.entity.name}.` : error ? '' : `Loading billable rules for ${name}…`}
            </Typography>
         </Stack>
         {error && (
            <Alert severity='error' action={<Button color='inherit' size='small' onClick={retry}>Retry</Button>}>
               {`Could not load billable rules for ${name}: ${error}`}
            </Alert>
         )}
         {!canEdit && <Alert severity='info'>Only admins can change billable rules. You can view them here.</Alert>}
         {ready && noun === 'work types' && data.entity.bill_unlisted_work === false && (
            <Alert severity='info'>{`${data.entity.name} bills only work types checked Billable.`}</Alert>
         )}
         {message && <Alert severity={message.severity} onClose={clearMessage}>{message.text}</Alert>}
      </Stack>
   );
}

export function BillableCell({ rules: passedRules, kind, subjectId, label, onRequest }) {
   const rules = useLiveRules(passedRules);
   if (!rules.ready) return <Typography variant='body2' color='text.secondary'>{rules.error ? 'Unavailable' : 'Loading…'}</Typography>;
   const item = findItem(rules.data, kind, subjectId);
   // `pending`: this row's rule was just written and its inherited/effective
   // values are stale until the re-read arrives, so no control is offered.
   if (!item || item.pending) return <Typography variant='body2' color='text.secondary'>Updating…</Typography>;
   const shown = item.rule === null || item.rule === undefined ? Boolean(item.effective) : Boolean(item.rule);
   // Bind the request to the business this cell is showing right now.
   const entityId = rules.data?.entity?.billing_entity_id;
   const request = isBillable => {
      if (!rules.actionsEnabled) return;
      onRequest({ type: 'rule', kind, subjectId: Number(item.id), label, isBillable, entityId });
   };
   return (
      <Stack direction='row' alignItems='center' spacing={0.5} onClick={stop} onKeyDown={stopKeys} sx={{ width: '100%' }}>
         <Checkbox
            size='small'
            // 32px, so it also fits a 36px compact row (the default is 38px).
            sx={{ p: 0.75 }}
            checked={shown}
            disabled={!rules.actionsEnabled}
            onChange={() => request(!shown)}
            inputProps={{ 'aria-label': `Billable: ${label}` }}
         />
         <Typography variant='caption' title={billableSummary(rules.data, kind, item)} sx={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {billableSummary(rules.data, kind, item)}
         </Typography>
         {rules.canEdit && item.rule !== null && item.rule !== undefined && (
            <Button size='small' disabled={!rules.actionsEnabled} onClick={() => request(null)} aria-label={`Clear rule for ${label}`}>
               Clear rule
            </Button>
         )}
      </Stack>
   );
}

export function CategoryBusinessCell({ rules: passedRules, categoryId, label, onRequest }) {
   const rules = useLiveRules(passedRules);
   if (!rules.ready) return <Typography variant='body2' color='text.secondary'>{rules.error ? 'Unavailable' : 'Loading…'}</Typography>;
   const item = findItem(rules.data, 'job_category', categoryId);
   if (!item) return <Typography variant='body2' color='text.secondary'>Updating…</Typography>;
   const owner = rules.entities.find(e => Number(e.billing_entity_id) === Number(item.billingEntityId));
   if (!rules.canEdit) return <Typography variant='body2'>{item.billingEntityId == null ? 'Any business' : owner?.name || `Business #${item.billingEntityId}`}</Typography>;
   return (
      <TextField
         select
         SelectProps={{ native: true }}
         size='small'
         value={item.billingEntityId ?? ''}
         disabled={!rules.actionsEnabled}
         onClick={stop}
         onKeyDown={stopKeys}
         onChange={e => rules.actionsEnabled && onRequest({ type: 'category', categoryId: Number(item.id), label, billingEntityId: e.target.value === '' ? null : Number(e.target.value), entityId: rules.data?.entity?.billing_entity_id })}
         inputProps={{ 'aria-label': `Business for ${label}` }}
         // A small select is 40px tall; compact grid rows are 36px. Trim the
         // padding so the controls in neighbouring rows do not overlap.
         sx={{ minWidth: 200, '& .MuiInputBase-input': { py: 0.5 } }}
      >
         <option value=''>Any business</option>
         {rules.entities.map(e => (
            <option key={e.billing_entity_id} value={e.billing_entity_id}>{e.name}</option>
         ))}
      </TextField>
   );
}

/** Inserts the rule columns right after the label column so they stay in view. */
export const withRuleColumns = (grid, afterField, extraColumns) => {
   const columns = [...(grid.columns || [])];
   const index = columns.findIndex(c => c.field === afterField);
   columns.splice(index < 0 ? columns.length : index + 1, 0, ...extraColumns);
   return { ...grid, columns };
};

export const billableColumn = ({ rules, kind, idField, labelField, onRequest }) => ({
   field: 'billable_rule',
   headerName: 'Billable',
   minWidth: 320,
   flex: 1,
   sortable: false,
   filterable: false,
   disableExport: true,
   renderCell: params => (
      <BillableCell rules={rules} kind={kind} subjectId={params.row[idField] ?? params.row.id} label={params.row[labelField] || `#${params.row.id}`} onRequest={onRequest} />
   )
});

export const categoryBusinessColumn = ({ rules, idField, labelField, onRequest }) => ({
   field: 'category_business',
   headerName: 'Billing business',
   minWidth: 240,
   sortable: false,
   filterable: false,
   disableExport: true,
   renderCell: params => (
      <CategoryBusinessCell rules={rules} categoryId={params.row[idField] ?? params.row.id} label={params.row[labelField] || `#${params.row.id}`} onRequest={onRequest} />
   )
});

/** Reason dialog for a requested rule or category-business change. */
export function RuleChangeDialog({ rules, request, onClose }) {
   if (!request) return null;
   const entityName = rules.data?.entity?.name || rules.selectedEntity?.name || 'this business';
   let title;
   let description;
   if (request.type === 'category') {
      const owner = rules.entities.find(e => Number(e.billing_entity_id) === Number(request.billingEntityId));
      title = `Business for “${request.label}”`;
      description = request.billingEntityId == null
         ? `Jobs in “${request.label}” may be used by work for any business.`
         : `Only work for ${owner?.name || 'the selected business'} may use jobs in “${request.label}”.`;
   } else {
      const noun = NOUN_FOR_KIND[request.kind] || 'item';
      const item = findItem(rules.data, request.kind, request.subjectId);
      const blocker = request.kind === 'job_type' ? blockingCategory(rules.data, item) : null;
      if (request.isBillable === null) {
         title = `Clear rule for “${request.label}”`;
         description = `Remove the ${noun} rule for ${entityName}. “${request.label}” will use the inherited value again.`;
      } else if (request.isBillable) {
         title = `Mark “${request.label}” billable`;
         description = `Mark this ${noun} billable for ${entityName}.${blocker ? ` Category “${blocker}” is still not billable for ${entityName}, so new lines stay unbilled until that category changes.` : ''}`;
      } else {
         title = `Mark “${request.label}” not billable`;
         description = `Mark this ${noun} not billable for ${entityName}. New work of this ${noun} for ${entityName} will come in unbilled.`;
      }
   }
   return (
      <ReasonDialog
         open
         title={title}
         description={description}
         minLength={SETTINGS_REASON_MIN}
         confirmLabel='Save'
         onCancel={onClose}
         // The dialog closes only once the save has succeeded; a failure keeps it
         // open with the typed reason and the error (ReasonDialog shows a thrown message).
         onConfirm={async reason => {
            const result = await (request.type === 'category'
               ? rules.saveCategoryBusiness({ categoryId: request.categoryId, billingEntityId: request.billingEntityId, reason, categoryLabel: request.label, expectedEntityId: request.entityId })
               : rules.saveRule({ subjectKind: request.kind, subjectId: request.subjectId, isBillable: request.isBillable, reason, expectedEntityId: request.entityId }));
            if (result && result.saved === false) throw new Error(result.message || 'Unable to save. Please retry.');
            onClose();
         }}
      />
   );
}
