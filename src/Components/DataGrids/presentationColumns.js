// Grids show business names first and ID columns last. No column is removed:
// every ID stays available in the Columns menu and in exports once shown.
const labels={display_name:'Display name',customer_name:'Client name',business_name:'Client company',billing_entity_name:'Our business',created_by_user_name:'Created by',user_display_name:'Staff member',actor_name:'Recorded by'};
const isIdField=field=>/(?:^id$|_id$)/i.test(field);
// ID columns that June's grids displayed. These are visible by default. Any other
// ID column was added later and starts hidden.
const juneIdFields=new Set([
 'account_id','user_id','created_by_user_id','logged_for_user_id',
 'customer_id','customer_info_id','recurring_customer_id','customer_quote_id',
 'customer_job_id','parent_job_id','job_type_id','customer_job_category_id','general_work_description_id',
 'customer_invoice_id','parent_invoice_id','retainer_id','parent_retainer_id',
 'payment_id','writeoff_id','transaction_id','timesheet_entry_id'
]);
export const newIdFields=(columns=[])=>columns.map(c=>c.field).filter(field=>isIdField(field) && !juneIdFields.has(field));
// A grid that lists its columns decides which IDs it shows. The other ID columns
// its data carries follow the listed ones, so they stay available but start hidden.
export const unlistedIdColumns=(available=[],listed=[])=>available.filter(c=>/_id$/i.test(c.field) && !listed.includes(c.field)).map(c=>({...c,defaultHidden:true}));
export function presentationColumns(columns=[]){
 const first=['invoice_number','display_name','customer_name','job_versions','business_name','billing_entity_name','job_description','created_by_user_name','actor_name'];
 const order=field=>{
  if(first.includes(field))return first.indexOf(field);
  return isIdField(field)?first.length+1:first.length;
 };
 return [...columns].sort((a,b)=>order(a.field)-order(b.field)).map(c=>{
  let text=c.headerName || c.field.replace(/_/g,' ').replace(/\bcustomer(?=s?\b)/gi,'client');
  if(isIdField(c.field))text=text.replace(/\bcustomer(?=s?\b)/gi,'client');
  const headerName=labels[c.field] || (text.charAt(0).toUpperCase()+text.slice(1).toLowerCase()).replace(/\b(ar|wip|pdf|csv|ai|id)\b/gi,x=>x.toUpperCase());
  return {...c,headerName};
 });
}
