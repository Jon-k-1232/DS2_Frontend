import { Stack } from '@mui/material';
import PageHeader from '../../Components/Design/PageHeader';
import EmployeeTimeWidget from './EmployeeTimeWidget';

export default function Dashboard() {
   return (
      <>
         <Stack spacing={3}>
            <PageHeader title='Welcome' />
            <EmployeeTimeWidget />
         </Stack>
      </>
   );
}
