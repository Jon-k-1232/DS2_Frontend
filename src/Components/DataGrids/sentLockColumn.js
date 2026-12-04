import { Chip } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { measureCellText } from './DynamicColumnSizing';
// Preserve lock visibility even when a feature filters its ordinary columns.
export const withSentLockColumn = (columns = [], rows = [], { fitSentLockLabels = false, alwaysShowSentLock = false } = {}) => {
   if (rows.some(r => r.possible_duplicate)) columns = [{field:'possible_duplicate',headerName:'Duplicate review',width:190,
      renderCell: params => params.row.possible_duplicate ? <Chip color='warning' size='small' label='Possible duplicate' component={RouterLink} clickable to={`/work/duplicates?duplicateId=${params.row.duplicate_ids?.[0] || ''}`} onClick={e => e.stopPropagation()} /> : null
   },...columns.filter(c => !['possible_duplicate','duplicate_ids'].includes(c.field))];
   // A register that always carries the column (write-offs) shows it even when no row on the page is locked.
   if (!alwaysShowSentLock && !rows.some(r => r.sent_locked)) return columns;
   const lockLabel = row => row.sent_locked ? (row.locked_invoice_number ? `Sent — locked · ${row.locked_invoice_number}` : 'Sent — locked') : 'Not on a statement yet';
   const statusColumn = { field: 'sent_lock_status', headerName: 'Statement status', width: 230,
      valueGetter: params => lockLabel(params.row) };
   if (fitSentLockLabels) {
      const labelWidth = Math.ceil(rows.reduce((max, r) => Math.max(max, measureCellText(lockLabel(r))), 0)) + 40;
      statusColumn.width = Math.max(300, labelWidth);
      statusColumn.minWidth = statusColumn.width;
   }
   return [statusColumn,
      ...columns.filter(c => !['sent_locked', 'locked_invoice_number', 'sent_lock_status'].includes(c.field))];
};
