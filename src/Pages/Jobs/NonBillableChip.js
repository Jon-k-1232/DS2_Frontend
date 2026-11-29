import { Chip } from '@mui/material';

/** Shown only for jobs the server reports as `is_billable === false`. */
export default function NonBillableChip({ isBillable, ...props }) {
   if (isBillable !== false) return null;
   return <Chip size='small' color='warning' variant='outlined' label='Non-billable' {...props} />;
}

// Job grids show `is_billable` as a chip instead of true/false.
export const jobGridColumnOverrides = {
   is_billable: {
      headerName: 'Billable',
      renderCell: params => <NonBillableChip isBillable={params.row.is_billable} />
   }
};
