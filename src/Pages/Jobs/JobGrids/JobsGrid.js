import { Box } from '@mui/material';
import PagedRegister from '../../../Components/Lookups/PagedRegister';
import formattedFilterOperators from '../../../Components/DataGrids/formattedFilterOperators';
import NewJob from '../JobForms/AddJob/NewJob';
import AddIcon from '@mui/icons-material/Add';
import palette from '../../../Theme/palette';
import { jobGridColumnOverrides } from '../NonBillableChip';
import { dateColumn, formatDate, formatMoney, moneyColumn, PageHeader } from '../../../Components/Design';
import { formatGridDate } from '../../../Services/SharedFunctions';
// The only sort keys /jobs/getJobs accepts; it rejects any other with a 400.
const sortFields = ['customer_job_id', 'customer_name', 'job_description', 'created_at', 'current_job_total', 'is_job_complete'];
// Dollars on screen, right-aligned. The column stays a text column, so its filters and exports use the stored amount.
const amountColumn = column => {
   const { align, headerAlign, cellClassName } = moneyColumn(column);
   return { ...column, align, headerAlign, cellClassName, renderCell: ({ value }) => formatMoney(value) };
};
// Filters match the full local time, or the short day the cell shows. Blank stays blank for "is empty".
const timestampFilters = () => {
   const full = formattedFilterOperators(formatGridDate);
   const short = formattedFilterOperators(value => value && formatDate(value));
   return full.map((operator, index) => {
      const either = key => operator[key] && {
         [key]: (item, column) => {
            const tests = [operator, short[index]].map(each => each[key](item, column)).filter(Boolean);
            return tests.length ? (...args) => tests.some(test => test(...args)) : null;
         }
      };
      return { ...operator, ...either('getApplyFilterFn'), ...either('getApplyFilterFnV7') };
   });
};
const columnOverrides = {
   ...jobGridColumnOverrides,
   agreed_job_amount: amountColumn({}),
   current_job_total: amountColumn({}),
   book_rate: amountColumn({}),
   job_quote_amount: amountColumn({}),
   // The cell shows the day; exports keep the full time.
   created_at: { ...dateColumn({}), valueFormatter: ({ value }) => formatGridDate(value), filterOperators: timestampFilters() }
};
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

<<<<<<< ours
   return <PagedRegister title='Jobs' path='/jobs/getJobs' listKey='accountJobsList' dataKey='activeJobData' rowsKey='activeJobs' idField='customer_job_id' route='/work/jobs/editJob' sortFields={sortFields} checkboxSelection exportAll jobFamilies columns={displayColumnNames} columnOverrides={jobGridColumnOverrides} buttons={gridButtons} revision={customerData?.workspaceRevision || 0}/>;
=======
   return (
      <Box>
         <PageHeader title='Client jobs' />
         <PagedRegister title='Jobs' path='/jobs/getJobs' listKey='accountJobsList' dataKey='activeJobData' rowsKey='activeJobs' idField='customer_job_id' route='/work/jobs/editJob' sortFields={sortFields} checkboxSelection formatDates exportAll jobFamilies columns={displayColumnNames} columnOverrides={columnOverrides} buttons={gridButtons} revision={customerData?.workspaceRevision || 0}/>
      </Box>
   );
>>>>>>> theirs
}
