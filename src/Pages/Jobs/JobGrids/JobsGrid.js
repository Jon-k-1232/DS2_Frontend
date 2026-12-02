import PagedRegister from '../../../Components/Lookups/PagedRegister';
import NewJob from '../JobForms/AddJob/NewJob';
import AddIcon from '@mui/icons-material/Add';
import { jobGridColumnOverrides } from '../NonBillableChip';
import { BusinessScopePicker, PageHeader } from '../../../Components/Design';
// The only sort keys /jobs/getJobs accepts; it rejects any other with a 400.
const sortFields = ['customer_job_id', 'customer_name', 'job_description', 'created_at', 'current_job_total', 'is_job_complete'];
const pageHeader = ({ entityId, onEntityChange }) => (
   <PageHeader title='Client jobs' businessPicker={<BusinessScopePicker label='Billing business' all value={entityId} onChange={onEntityChange} />} />
);
export default function JobsGrid({customerData,setCustomerData}) {
   const gridButtons = [
      {
         dialogTitle: 'Add client job',
         tooltipText: 'Add client job',
         // The toolbar button is contained; the icon takes its text colour.
         icon: () => <AddIcon />,
         // This toolbar dialog shows the form directly, so the form's footer goes in the dialog's footer.
         component: () => <NewJob hostFooter customerData={customerData} setCustomerData={data => setCustomerData(data)} />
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

   return <PagedRegister title='Jobs' path='/jobs/getJobs' listKey='accountJobsList' dataKey='activeJobData' rowsKey='activeJobs' idField='customer_job_id' route='/work/jobs/editJob' sortFields={sortFields} checkboxSelection exportAll jobFamilies columns={displayColumnNames} columnOverrides={jobGridColumnOverrides} buttons={gridButtons} renderHeader={pageHeader} revision={customerData?.workspaceRevision || 0}/>;
}
