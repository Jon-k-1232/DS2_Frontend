import { shownAmount } from '../../utils/moneyInput';
import { DATE_ONLY_FIELDS, booleanColumn, dateColumn, formatBoolean, formatMoney, hoursColumn, moneyColumn, recordDate } from '../Design/gridFormatters';
import { filterDisplayedValues } from './formattedFilterOperators';

// The empty-grid messages every grid shares. `emptyLabel` replaces both when rows are missing for a reason.
export const gridLocaleText=emptyLabel=>({noRowsLabel:emptyLabel || 'No records to show for this selection.',noResultsOverlayLabel:emptyLabel || 'No records match these filters.'});
// Flags are named is_… or has_…
const booleanField=/^(?:is|has)_/;

// Money, date and hours columns are recognised by field name.
const moneyField=/(?:_amount|_total|_balance|_rate|_cost)$|^(?:total_(?:transaction|charges|payments|write_offs|retainers|amount_due)|remaining_balance_on_invoice|amount_quoted)$/;
// Instants, shown in local time. Calendar days are only the fields in DATE_ONLY_FIELDS, so any other `_date`
// field is an instant too. A name ending `_to_date` is a running count or total.
const timestampField=/^(?:created_at|updated_at)$|(?<!_to)_date$/;
// The day of the month a recurring plan bills on, 1 through 31, is a number.
const dayOfMonthField='bill_on_date';
// The cell draws the short day itself. Exports use this text: a timestamp keeps its time, a DATE field is only its day.
const dated=column=>{
 const shaped=dateColumn(column);
 const {field,calendarDate}=shaped;
 return {...shaped,valueFormatter:({value})=>recordDate(value,{field,calendarDate})};
};
// A generic column whose row values are true/false (or missing, which includes an empty string, as formatBoolean
// treats it) is a flag, whatever its name, once at least one value is a real boolean. Children count too.
const holdsBooleans=(rows,field)=>{
 let found=false;
 const scan=row=>{
  const value=row?.[field];
  if(typeof value==='boolean')found=true;
  else if(value!=null && value!=='')return false;
  return true;
 };
 for(const row of rows){
  if(!scan(row))return false;
  if(Array.isArray(row?.children))for(const child of row.children)if(!scan(child))return false;
 }
 return found;
};
const flag=({value})=>formatBoolean(value);
// Flags are recognised before money and dates, by name, type or actual values. Their own renderCell and
// valueFormatter are kept; a flag with a custom cell still exports Yes/No.
export function formatColumn(column,rows){
 const {field}=column;
 // A generic text column (untyped, or explicitly 'string') whose values are real true/false is a flag too. Number,
 // date and select columns keep the type they declared.
 const genericText=!column.type || column.type==='string';
 const isFlag=booleanField.test(field) || column.type==='boolean' || (genericText && Array.isArray(rows) && holdsBooleans(rows,field));
 if(isFlag){
  // An existing formatter keeps its own text for real values; only a missing value gets the shared dash.
  if(column.valueFormatter){
   const own=column.valueFormatter;
   const valueFormatter=params=>params.value==null||params.value===''?formatBoolean(params.value):own(params);
   // MUI draws its own tick/cross icon for a boolean-typed column, which would disagree with the export. With no
   // cell of the caller's own, the cell shows the same text the export holds.
   return column.type==='boolean' && !column.renderCell?{...column,valueFormatter,renderCell:valueFormatter}:{...column,valueFormatter};
  }
  return column.renderCell?{...column,valueFormatter:flag}:booleanColumn(column);
 }
 if(column.renderCell || column.valueFormatter)return column;
 if(DATE_ONLY_FIELDS.has(field))return dated(column);
 if(['writeoff_amount','total_write_offs','starting_amount','current_amount','total_retainers'].includes(field)){
  const money = moneyColumn(column);
  // Keep the signed cell value for CSV. Compare the magnitude and preserve missing values for filters.
  const magnitude = value => value == null ? value : shownAmount(value);
  return {
   ...money,
   renderCell: ({ value }) => formatMoney(magnitude(value)),
   filterOperators: filterDisplayedValues(money.filterOperators, magnitude),
   getApplyQuickFilterFn: (...args) => {
    const matches = money.getApplyQuickFilterFn(...args);
    return matches && (params => matches({ ...params, value: magnitude(params.value) }));
   },
   sortComparator: (a, b, ...rest) => money.sortComparator(magnitude(a), magnitude(b), ...rest)
  };
 }
 if(moneyField.test(field))return moneyColumn(column);
 if(field==='quantity')return hoursColumn(column);
 if(field===dayOfMonthField)return column;
 if(timestampField.test(field))return dated(column);
 return column;
}
// Grids show business names first and ID columns last. No column is removed:
// every ID stays available in the Columns menu.
const labels={starting_amount:'Deposit amount',display_name:'Display name',customer_name:'Client name',business_name:'Client company',billing_entity_name:'Billing business',created_by_user_name:'Created by',user_display_name:'Staff member',actor_name:'Recorded by',
 // Time and charge rows are work entries on screen; the field keys stay as the API names them.
 transaction_id:'Work entry ID',transaction_date:'Work entry date',transaction_type:'Work entry type',total_transaction:'Work entry total',is_transaction_billable:'Billable',
 // Register status flags: the register already names the record.
 is_general_work_description_active:'Active',is_job_type_active:'Active',is_job_category_active:'Active'};
export const isIdField=field=>/(?:^id$|_id$)/i.test(field);
// Listed IDs that were visible before ID columns started hidden. Keep them in the
// default export unless the caller already hid them in this particular grid.
const previouslyVisibleIds=new Set([
 'account_id','user_id','created_by_user_id','logged_for_user_id',
 'customer_id','customer_info_id','recurring_customer_id','customer_quote_id',
 'customer_job_id','parent_job_id','job_type_id','customer_job_category_id','general_work_description_id',
 'customer_invoice_id','parent_invoice_id','retainer_id','parent_retainer_id',
 'payment_id','writeoff_id','transaction_id','timesheet_entry_id'
]);
export const wasVisibleIdColumn = column => previouslyVisibleIds.has(column.field) && !column.defaultHidden;
// A grid that lists its columns decides their order. The other ID columns
// its data carries follow the listed ones, so they stay available but start hidden.
export const unlistedIdColumns=(available=[],listed=[])=>available.filter(c=>/_id$/i.test(c.field) && !listed.includes(c.field)).map(c=>({...c,defaultHidden:true}));
export function presentationColumns(columns=[],rows){
 const first=['invoice_number','display_name','customer_name','job_versions','business_name','billing_entity_name','job_description','created_by_user_name','actor_name'];
 const order=field=>{
  if(first.includes(field))return first.indexOf(field);
  return isIdField(field)?first.length+1:first.length;
 };
 return [...columns].sort((a,b)=>order(a.field)-order(b.field)).map(c=>{
  // On screen a customer is a client and a billing entity is a business.
  const text=(c.headerName || c.field.replace(/_/g,' ')).replace(/\bcustomer(?=s?\b)/gi,'client').replace(/\bentities\b/gi,'businesses').replace(/\bentity\b/gi,'business').replace(/\bwrite ?off(s?)\b/gi,'write-off$1');
  // A grid whose rows are not work entries can name a column itself with `exactHeader`; it wins over the shared labels.
  const headerName=c.exactHeader || labels[c.field] || (text.charAt(0).toUpperCase()+text.slice(1).toLowerCase()).replace(/\b(ar|wip|nsf|ach|pdf|csv|ai|id|ein|po|kfa)\b/gi,x=>x.toUpperCase()).replace(/\bquickbooks\b/gi,'QuickBooks');
  return formatColumn({...c,headerName},rows);
 });
}
