import PagedRegister from '../../../Components/Lookups/PagedRegister';
import NewJob from '../JobForms/AddJob/NewJob';
import AddIcon from '@mui/icons-material/Add';
import palette from '../../../Theme/palette';
import { jobGridColumnOverrides } from '../NonBillableChip';
// The only sort keys /jobs/getJobs accepts; it rejects any other with a 400.
const sortFields = ['customer_job_id', 'customer_name', 'job_description', 'created_at', 'current_job_total', 'is_job_complete'];
export default function JobsGrid({customerData,setCustomerData}) {
   const gridButtons = [
      {
         dialogTitle: 'New Client Job',
         tooltipText: 'Add New Client Job',
         icon: () => <AddIcon style={{ color: palette.primary.main }} />,
         component: () => <NewJob customerData={customerData} setCustomerData={data => setCustomerData(data)} />
      }
   ];

   const displayColumnNames = [
      'customer_name',
      'job_description',
      'is_billable',
      'customer_job_category',
      'agreed_job_amount',
      'current_job_total',
      'book_rate',
      'is_job_complete',
      'is_quote',
      'job_quote_amount',
      'created_at',
      'created_by_user',
      'customer_job_id',
      'parent_job_id',
      'notes'
   ];

   return <PagedRegister title='Jobs' path='/jobs/getJobs' listKey='accountJobsList' dataKey='activeJobData' rowsKey='activeJobs' idField='customer_job_id' route='/work/jobs/editJob' sortFields={sortFields} checkboxSelection formatDates exportAll jobFamilies columns={displayColumnNames} columnOverrides={jobGridColumnOverrides} buttons={gridButtons} revision={customerData?.workspaceRevision || 0}/>;
}
