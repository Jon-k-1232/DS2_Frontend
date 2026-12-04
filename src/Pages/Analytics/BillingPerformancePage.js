import { shownAmount } from '../../utils/moneyInput';
import { EmptyState, LoadError, SectionSkeleton } from '../../Components/Design/AsyncState';
import ReportHistoryFilter from '../../Components/Workspace/ReportHistoryFilter';
import React, {useContext, useEffect, useState} from 'react';
import {Alert, LinearProgress, Box, Button, Chip, Stack, TextField, Typography} from '@mui/material';
import DataGridTable from '../../Components/DataGrids/PaginationGrid';
import {context} from '../../App';
import { BusinessScopePicker, DetailRows, FilterToolbar, PageHeader, StatTile, StatTileGroup, SummaryCard } from '../../Components/Design';
import {fetchBillingPerformance, downloadBillingPerformance} from '../../Services/ApiCalls/AnalyticsCalls';
import { TimestampText, formatMoney, formatDate, formatQuantity, moneyColumn } from '../../Components/Design/gridFormatters';
import useExcludedCustomers from './useExcludedCustomers';
const pct = n => n == null ? '—' : `${Number(n).toFixed(2)}%`;
function workDetailRow(row) {
 const noStaff = !row.employee || /^unknown staff$/i.test(row.employee.trim());
 const isCharge = /^(?:flat[ _-]?)?charge$/i.test(row.transaction_type || row.work_type || '') ||
  /^(?:flat[ _-]charge|non[ _-]time[ _-]charge|charge|not[ _-]applicable)$/i.test(row.duration_source || '');
 return noStaff && isCharge && !row.employee_id && !row.logged_for_user_id ? {...row,employee:'Not applicable'} : row;
}
const ReportGrid=({rows,columns,getRowId})=><DataGridTable tableData={{rows,columns,totalCount:rows.length}} getRowId={getRowId} passedHeight='100%' useClientPagination renderExport={()=>null}/>;
// The grid search matches the raw value and the exact text the cell shows, including '—' for an unknown amount.
const amountQuickFilter=term=>{const needle=String(term ?? '').toLowerCase();return needle?({value})=>[value,formatMoney(value)].some(text=>text!=null && String(text).toLowerCase().includes(needle)):null;};
const amountColumn=(field,headerName,width=140)=>moneyColumn({field,headerName,width,measureValue:undefined,renderCell:({value})=>formatMoney(value),getApplyQuickFilterFn:amountQuickFilter});
export default function BillingPerformancePage(){
 const {loggedInUser:{accountID,userID}}=useContext(context);
 const today=new Date().toLocaleDateString('en-CA',{timeZone:'America/Phoenix'});
 const [entityId,setEntityId]=useState(null),[start,setStart]=useState(`${today.slice(0,4)}-01-01`),[end,setEnd]=useState(today),[asOf,setAsOf]=useState(today),[recordedThrough,setRecordedThrough]=useState('');
 const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[reload,setReload]=useState(0),[exporting,setExporting]=useState(false);
 const {ready,excludedIds,filter,exclusionsError}=useExcludedCustomers();
 const [loadError,setLoadError]=useState('');
 useEffect(()=>{let live=true;setLoadError('');setError('');
  if(!ready)return undefined;
  if(!start || !end || !asOf || start>end){setData(null);setLoading(false);setError('Choose valid dates with start on or before end.');return undefined;}
  setLoading(true);
  fetchBillingPerformance(accountID,userID,{start,end,asOf,recordedThrough:recordedThrough || undefined,entityId,exclude:excludedIds}).then(res=>{if(live){if(!res.billingPerformance)throw Error(res.message || 'Unable to load billing performance.');setData(res.billingPerformance);}}).catch(e=>{if(live){setData(null);setLoadError(e.response?.data?.message || e.message);}}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[accountID,userID,start,end,asOf,recordedThrough,entityId,ready,excludedIds,reload]);
 const download=async format=>{setExporting(true);setError('');try{await downloadBillingPerformance(accountID,userID,{...data.period,exclude:excludedIds,format});}catch(e){setError(e.response?.data?.message || e.message || 'Export failed. Please retry.');}finally{setExporting(false);}};
 const t=data?.totals;
 const cards=t?[
  ['Work entered',formatMoney(t.work_entered_value),'work_entered'],['Unbilled WIP',formatMoney(t.wip),'wip'],['Net billed',formatMoney(t.net_billed),'billed'],['Applied receipts',formatMoney(t.collected),'collected'],['Held receipt credit',formatMoney(t.held_receipt_credit),'collected','Unused receipt money still held as client credit as of the As of date, regardless of the start date.'],['Cohort margin',formatMoney(t.margin),'margin'],['Billing realization',pct(t.billing_realization_pct),'cohort'],['Collection realization',pct(t.collection_realization_pct),'cohort']
 ]:[];
 return <Stack spacing={2}>
  <PageHeader title='Billing performance'
   subtitle='Work entered, issued statements, and applied receipts, with the same dates and business selection.'
   businessPicker={<BusinessScopePicker label='Billing business' all allowInactive value={entityId} onChange={setEntityId} />}
  />
  {data && <StatTileGroup columns={4}>
   {cards.map(([title,value,basis,explanation]) => <StatTile key={title} title={title} value={value} explanation={explanation || data.definitions[basis]} />)}
  </StatTileGroup>}
  <FilterToolbar>
   {[[start,setStart,'Start date'],[end,setEnd,'End date'],[asOf,setAsOf,'As of']].map(([value,set,label])=><TextField key={label} type='date' variant='outlined' size='small' label={label} value={value} onChange={e=>set(e.target.value)} InputLabelProps={{shrink:true}}/>)}
   <ReportHistoryFilter value={recordedThrough} onChange={setRecordedThrough}/>
   {filter}
   <Button variant='outlined' onClick={()=>setReload(n=>n+1)}>Refresh</Button>
   <Button variant='outlined' disabled={!data || loading || exporting} onClick={()=>download('csv')}>CSV</Button>
   <Button variant='outlined' disabled={!data || loading || exporting} onClick={()=>download('pdf')}>PDF</Button>
  </FilterToolbar>
  {error && <Alert severity='error'>{error}</Alert>}
  {loadError && <LoadError message={loadError} onRetry={()=>setReload(n=>n+1)} />}
  {exclusionsError}
  {loading && !(exclusionsError && !ready) && (data ? <LinearProgress aria-label='Refreshing billing performance' /> : <SectionSkeleton label='Loading billing performance' />)}
  {data && <>
   <Alert severity='info'>Work is attributed to the business it was worked for. Statements and receipts stay with the business that billed them. Legacy tracker attribution never moves a balance.</Alert>
   <Typography variant='caption'>Through {formatDate(data.period.asOf,{calendarDate:true})}; known at <TimestampText value={data.period.recordedThrough} />. Amounts in USD.</Typography>
   <Stack direction='row' spacing={1} alignItems='center'><Chip label={`Cost basis: ${t.cost_status}`}/><Typography>{t.estimated_cost_count} estimated cost records; {t.unknown_cost_count} unknown cost records.</Typography></Stack>
   {t.unknown_cost_count>0 && <Alert severity='warning'>Some supporting work has unknown labor cost. Margin is unavailable until reliable cost evidence exists.</Alert>}
   {!t.entries && !t.issued_statements && !t.held_work_hours && !t.held_work_value && !(data.events || []).length && !t.gross_cash_received && !t.collected && !t.net_billed && !t.cash_returned && !t.writeoffs && <EmptyState title='No activity in this period.' />}
   <SummaryCard label='Reconciliation' header={<Typography component='h2' variant='h6'>Reconciliation</Typography>}>
    <DetailRows rows={[
     ['Gross issued', formatMoney(t.gross_billed)],
     ['Prebill concessions', formatMoney(t.prebill_concessions)],
     ['Credit memos', formatMoney(t.credit_memos)],
     ['Voided charges', formatMoney(t.voided_charges)],
     ['Bad-debt write-offs', formatMoney(shownAmount(t.writeoffs))],
     ['Cash received', formatMoney(t.gross_cash_received)],
     ['Reversed', formatMoney(t.cash_reversed)],
     ['Returned', formatMoney(t.cash_returned)],
     ['Noncash applications', formatMoney(t.noncash_applications)],
     ['Held work', formatMoney(t.held_work_value)]
    ]} />
   </SummaryCard>
   <Typography variant='h6'>Business totals</Typography>
   <Box sx={{height:260}}><ReportGrid rows={data.byEntity} getRowId={r=>r.entity_id} columns={[{field:'name',headerName:'Billing business',minWidth:250,flex:1},amountColumn('work_entered_value','Work entered'),amountColumn('net_billed','Net billed'),amountColumn('collected','Applied receipts'),amountColumn('margin','Cohort margin'),{field:'cost_status',headerName:'Cost basis',width:120}]}/></Box>
   <Typography>Unattributed legacy work: {formatMoney(data.unattributed_legacy_work.value)} / {formatQuantity(data.unattributed_legacy_work.hours)} hours.</Typography>
   <Typography variant='h6'>Issued cohorts</Typography>
   <Typography variant='body2'>{data.definitions.cohort}</Typography>
   <Box sx={{height:320}}><ReportGrid rows={data.cohorts} getRowId={r=>r.invoice_id} columns={[{field:'invoice_number',headerName:'Statement',width:180},{field:'billed_by',headerName:'Billed by',width:230},amountColumn('net_billed','Cohort net billed'),amountColumn('collected','Applied receipts'),amountColumn('standard_value','Standard value'),amountColumn('labor_cost','Labor cost'),{field:'cost_status',headerName:'Cost basis',width:120}]}/></Box>
   <Typography variant='h6'>Worked for and billed by</Typography>
   <Box sx={{height:300}}><ReportGrid rows={data.attribution} getRowId={r=>`${r.invoice_id}/${r.work_id || 'unattributed'}`} columns={[{field:'invoice_number',headerName:'Statement',width:170},{field:'worked_for',headerName:'Worked for',width:230},{field:'billed_by',headerName:'Billed by',width:230},{field:'attribution_basis',headerName:'Attribution basis',width:250},amountColumn('net_billed','Allocated net billed'),{field:'cost_status',headerName:'Cost basis',width:120}]}/></Box>
   <Typography variant='h6'>Work and cost details</Typography>
   <Box sx={{height:320}}><ReportGrid rows={data.work.map(workDetailRow)} getRowId={r=>r.work_id} columns={[{field:'customer',headerName:'Client',width:180},{field:'employee',headerName:'Staff (includes inactive)',width:210},{field:'service_date',headerName:'Service date',width:120},{field:'status',headerName:'Work state',width:100},amountColumn('standard_value','Work value'),amountColumn('cost_rate','Captured cost rate'),amountColumn('labor_cost','Labor cost'),{field:'cost_status',headerName:'Cost basis',width:120},{field:'duration_source',headerName:'Hours basis',width:190}]}/></Box>
  </>}
 </Stack>;
}
