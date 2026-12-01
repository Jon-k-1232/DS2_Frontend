import PagedRegister from '../../../Components/Lookups/PagedRegister';
import amountFilterOperators from '../../../Components/DataGrids/amountFilterOperators';
import formattedFilterOperators from '../../../Components/DataGrids/formattedFilterOperators';
import NewJob from '../JobForms/AddJob/NewJob';
import AddIcon from '@mui/icons-material/Add';
import palette from '../../../Theme/palette';
import { jobGridColumnOverrides } from '../NonBillableChip';
import { BusinessScopePicker, dateColumn, formatDate, formatMoney, moneyColumn, PageHeader, recordDate } from '../../../Components/Design';
// The only sort keys /jobs/getJobs accepts; it rejects any other with a 400.
const sortFields = ['customer_job_id', 'customer_name', 'job_description', 'created_at', 'current_job_total', 'is_job_complete'];
// Dollars on screen, right-aligned. The column stays a text column, so its text filters and exports use the stored
// amount; the shared amount operators add number comparisons.
const amountColumn = column => {
   const { align, headerAlign, cellClassName } = moneyColumn(column);
   return {
      ...column,
      align,
      headerAlign,
      cellClassName,
      renderCell: ({ value }) => formatMoney(value),
      filterOperators: amountFilterOperators(),
      valueParser: value => value,
      measureValue: formatMoney
   };
};
// Filters match the full local time, or the short day the cell shows. Blank stays blank for "is empty".
const timestampFilters = () => {
   const full = formattedFilterOperators(recordDate);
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
   // The cell shows the day; exports keep the full time. The column is sized to a sample of the short day.
   created_at: { ...dateColumn({}), valueFormatter: ({ value }) => recordDate(value), filterOperators: timestampFilters(), widthSample: 'Sep 30, 2026' }
};
const pageHeader = ({ entityId, onEntityChange }) => (
   <PageHeader title='Client jobs' businessPicker={<BusinessScopePicker label='Billing business' all value={entityId} onChange={onEntityChange} />} />
);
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

   return <PagedRegister title='Jobs' path='/jobs/getJobs' listKey='accountJobsList' dataKey='activeJobData' rowsKey='activeJobs' idField='customer_job_id' route='/work/jobs/editJob' sortFields={sortFields} checkboxSelection exportAll jobFamilies columns={displayColumnNames} columnOverrides={columnOverrides} buttons={gridButtons} renderHeader={pageHeader} revision={customerData?.workspaceRevision || 0}/>;
}
