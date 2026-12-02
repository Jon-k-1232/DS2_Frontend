import { useState } from 'react';
import { Button, Paper } from '@mui/material';
import DataGridTable from '../../../Components/DataGrids/DataGrid';
import AddIcon from '@mui/icons-material/Add';
import GeneralDialog from '../../../Components/Dialogs/GeneralDialog';
import AddUser from '../AccountForms/AddNewUser/AddUser';
import { PageHeader, SectionSkeleton } from '../../../Components/Design';

const title = 'Account users';

export default function AccountUsersGrid({ customerData, setCustomerData }) {
   const [adding, setAdding] = useState(false);
   const activeUserData = customerData?.teamMembersList?.activeUserData;

   if (!activeUserData) {
      return (
         <>
            <PageHeader title={title} />
            <SectionSkeleton label='Loading users' />
         </>
      );
   }

   return (
      <>
         <PageHeader
            title={title}
            actions={<Button variant='contained' size='small' startIcon={<AddIcon />} onClick={() => setAdding(true)}>Add user</Button>}
         />
         {adding && (
            <GeneralDialog dialogTitle='Add user' openDialogWindow onClose={() => setAdding(false)}>
               <AddUser activeUsers={activeUserData.activeUsers} customerData={customerData} setCustomerData={data => setCustomerData(data)} />
            </GeneralDialog>
         )}
         <Paper variant='outlined' sx={{ p: 1, borderRadius: 2 }}>
            <DataGridTable
               tableData={activeUserData.grid}
               checkboxSelection={false}
               enableSingleRowClick
               rowSelectionOnly
               routeToPass={'/settings/users/editUser'}
            />
         </Paper>
      </>
   );
}
