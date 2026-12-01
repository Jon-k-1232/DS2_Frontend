import { Box, Paper } from '@mui/material';
import DataGridTable from '../../../Components/DataGrids/DataGrid';
import AddIcon from '@mui/icons-material/Add';
import palette from '../../../Theme/palette';
import AddUser from '../AccountForms/AddNewUser/AddUser';
import { PageHeader, SectionSkeleton } from '../../../Components/Design';

const pageSx = { p: { xs: 2, md: 3 } };

export default function AccountUsersGrid({ customerData, setCustomerData }) {
   const activeUserData = customerData?.teamMembersList?.activeUserData;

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
               tableData={activeUserData.grid}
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
