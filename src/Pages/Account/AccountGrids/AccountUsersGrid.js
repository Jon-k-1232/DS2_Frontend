import { useMemo } from 'react';
import { Box, Paper } from '@mui/material';
import DataGridTable from '../../../Components/DataGrids/DataGrid';
import AddIcon from '@mui/icons-material/Add';
import palette from '../../../Theme/palette';
import AddUser from '../AccountForms/AddNewUser/AddUser';
import { PageHeader, SectionSkeleton, formatMoney } from '../../../Components/Design';

const pageSx = { p: { xs: 2, md: 3 } };
const rateFields = ['cost_rate', 'billing_rate'];

// Money on screen only: filtering, sorting and export keep the column's own type and raw value.
const showAsMoney = column =>
   rateFields.includes(column.field)
      ? { ...column, align: 'right', headerAlign: 'right', cellClassName: 'ds2-tabular-nums', renderCell: ({ value }) => formatMoney(value) }
      : column;

export default function AccountUsersGrid({ customerData, setCustomerData }) {
   const activeUserData = customerData?.teamMembersList?.activeUserData;
   const grid = activeUserData?.grid;
   const tableData = useMemo(() => (grid?.columns ? { ...grid, columns: grid.columns.map(showAsMoney) } : grid), [grid]);

   if (!activeUserData) {
      return (
         <Box sx={pageSx}>
            <PageHeader title='Users' />
            <SectionSkeleton label='Loading users' />
         </Box>
      );
   }

   const gridButtons = [
      {
         dialogTitle: 'New user',
         tooltipText: 'Add user',
         icon: () => <AddIcon style={{ color: palette.primary.main }} />,
         component: () => <AddUser activeUsers={activeUserData.activeUsers} customerData={customerData} setCustomerData={data => setCustomerData(data)} />
      }
   ];

   return (
      <Box sx={pageSx}>
         <PageHeader title='Users' />
         <Paper variant='outlined' sx={{ p: 1, borderRadius: 2 }}>
            <DataGridTable
               tableData={tableData}
               checkboxSelection={false}
               arrayOfButtons={gridButtons}
               enableSingleRowClick
               rowSelectionOnly
               routeToPass={'/settings/users/editUser'}
            />
         </Paper>
      </Box>
   );
}
