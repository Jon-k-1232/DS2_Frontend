import { shownAmount } from '../../utils/moneyInput';
import { EmptyState, LoadError, SectionSkeleton } from '../../Components/Design/AsyncState';
import ReportHistoryFilter from '../../Components/Workspace/ReportHistoryFilter';
import React, {useContext, useEffect, useRef, useState} from 'react';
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
const DEFAULT_LIMIT=50;
// A detail section the server pages: the total comes from pagination[section], and the page controls refetch.
const SECTIONS=['cohorts','attribution','work','events'];
// Search, filter and sort run in the grid, so they only see the rows of the page on screen.
const PAGE_SCOPE_NOTE='Search, filter and sort apply to the rows on this page only.';
// A legacy response without pagination[section] carries every row, so the grid pages those rows locally.
const PagedReportGrid=({rows,columns,getRowId,title,state,onPagingChange})=>state.totalItems==null
 ?<DataGridTable title={title} hideTitle tableData={{rows,columns,totalCount:rows.length}} getRowId={getRowId} passedHeight='100%' pageSize={DEFAULT_LIMIT} loading={state.loading} useClientPagination renderExport={()=>null}/>
 :<DataGridTable title={title} hideTitle hidePageScopeNote tableData={{rows,columns,totalCount:state.totalItems}} getRowId={getRowId} passedHeight='100%' paginationModel={{page:state.page,pageSize:state.pageSize}} onPaginationModelChange={onPagingChange} pageSize={state.pageSize} loading={state.loading} renderExport={()=>null}/>;
// The grid search matches the raw value and the exact text the cell shows, including '—' for an unknown amount.
const amountQuickFilter=term=>{const needle=String(term ?? '').toLowerCase();return needle?({value})=>[value,formatMoney(value)].some(text=>text!=null && String(text).toLowerCase().includes(needle)):null;};
const amountColumn=(field,headerName,width=140)=>moneyColumn({field,headerName,width,measureValue:undefined,renderCell:({value})=>formatMoney(value),getApplyQuickFilterFn:amountQuickFilter});
// totals.reconciliation is optional: a line the server leaves out is hidden rather than shown as $0.00.
// An amount is a finite number or a nonblank numeric string; booleans, arrays and whitespace are not amounts.
const hasAmount=v=>typeof v==='number' ? Number.isFinite(v) : typeof v==='string' && v.trim()!=='' && Number.isFinite(Number(v));
// A leg the panel shows from the matching totals field: the reconciliation value when sent, else the legacy total.
const legAmount=(t,key)=>hasAmount(t.reconciliation?.[key]) ? t.reconciliation[key] : t[key];
// Any period leg in the reconciliation that moved. Difference is a check on the legs, not activity.
const hasLegActivity=rec=>!!rec && typeof rec==='object' && Object.keys(rec).some(k=>k!=='difference' && hasAmount(rec[k]) && Number(rec[k])!==0);
// Legs the panel already shows from the matching totals fields.
const SHOWN_LEGS=['gross_billed','prebill_concessions','credit_memos','voided_charges','writeoffs','gross_cash_received','cash_reversed','cash_returned','noncash_applications','held_work_value'];
const LEG_LABELS={unused_retainer_cash_movement:'Unused retainer cash (change in period)',unapplied_cash:'Unapplied cash'};
const legLabel=key=>LEG_LABELS[key] || key.replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());
// The new legs, then any leg the server sends that has no line yet, then Difference. Any difference other than
// exactly zero is flagged for review, even when it formats as $0.00.
const reconciliationRows=rec=>{
 if(!rec || typeof rec!=='object')return [];
 const extra=Object.keys(rec).filter(k=>!SHOWN_LEGS.includes(k) && !(k in LEG_LABELS) && k!=='difference' && hasAmount(rec[k]));
 const legs=[...Object.keys(LEG_LABELS),...extra].filter(k=>hasAmount(rec[k])).map(k=>[legLabel(k),formatMoney(rec[k])]);
 if(!hasAmount(rec.difference))return legs;
 const off=Number(rec.difference)!==0;
 return [...legs,['Difference',off?<Typography component='strong' variant='inherit' sx={{fontWeight:700,color:'error.main'}}>{formatMoney(rec.difference)} — needs review</Typography>:formatMoney(0)]];
};
export default function BillingPerformancePage(){
 const {loggedInUser:{accountID,userID}}=useContext(context);
 const today=new Date().toLocaleDateString('en-CA',{timeZone:'America/Phoenix'});
 const [entityId,setEntityId]=useState(null),[start,setStart]=useState(`${today.slice(0,4)}-01-01`),[end,setEnd]=useState(today),[asOf,setAsOf]=useState(today),[recordedThrough,setRecordedThrough]=useState('');
 const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[reload,setReload]=useState(0),[exporting,setExporting]=useState(false);
 const {ready,excludedIds,filter,exclusionsError}=useExcludedCustomers();
 const [loadError,setLoadError]=useState('');
 // Everything but the page defines one report. Loading a report requests page 1 with the history-filter cutoff;
 // each detail grid then pages on its own, reusing the cutoff the server returned for that report.
 const queryKey=JSON.stringify([accountID,userID,start,end,asOf,recordedThrough,entityId,excludedIds,reload]);
 const [sections,setSections]=useState({});
 const [pagingErrors,setPagingErrors]=useState({});
 const requests=useRef({});
 // The loaded report: its own filters, cutoff and a unique generation. Grid paging is bound to it, and is
 // refused while a newer report is loading (active is null until that report's first response lands).
 const active=useRef(null);
 const generation=useRef(0);
 const sectionState=section=>({page:0,pageSize:DEFAULT_LIMIT,totalItems:undefined,loading:false,...sections[section]});
 // Only a section with server pagination metadata searches one page; a legacy section's grid holds every row.
 const serverPaged=section=>sectionState(section).totalItems!=null;
 useEffect(()=>{let live=true;setLoadError('');setError('');setPagingErrors({});
  const gen=++generation.current;
  active.current=null;
  if(!ready)return undefined;
  if(!start || !end || !asOf || start>end){setData(null);setLoading(false);setError('Choose valid dates with start on or before end.');return undefined;}
  setLoading(true);
  const params={start,end,asOf,entityId,exclude:excludedIds};
  fetchBillingPerformance(accountID,userID,{...params,recordedThrough:recordedThrough || undefined,page:1,limit:DEFAULT_LIMIT}).then(res=>{if(live){if(!res.billingPerformance)throw Error(res.message || 'Unable to load billing performance.');const report=res.billingPerformance;requests.current={};active.current={generation:gen,params,recordedThrough:report.period.recordedThrough};setSections(Object.fromEntries(SECTIONS.map(s=>[s,{page:0,pageSize:DEFAULT_LIMIT,loaded:{page:0,pageSize:DEFAULT_LIMIT},rows:report[s],totalItems:report.pagination?.[s]?.totalItems,loading:false}])));setData(report);}}).catch(e=>{if(live){setData(null);setLoadError(e.response?.data?.message || e.message);}}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[queryKey,ready]);
 // A grid action refetches that grid's page and size at the report's cutoff and applies only that section's rows.
 const changeSection=(section,model)=>{
  const ctx=active.current;
  if(!ctx || loading)return;
  const current=sectionState(section),token=(requests.current[section]||0)+1;
  const next={page:model.pageSize===current.pageSize?model.page:0,pageSize:model.pageSize};
  const stale=()=>active.current?.generation!==ctx.generation || requests.current[section]!==token;
  requests.current[section]=token;
  setSections(prev=>({...prev,[section]:{...prev[section],...next,loading:true}}));
  fetchBillingPerformance(accountID,userID,{...ctx.params,recordedThrough:ctx.recordedThrough,page:next.page+1,limit:next.pageSize}).then(res=>{
   if(stale())return;
   if(!res.billingPerformance)throw Error(res.message || 'Unable to load billing performance.');
   const report=res.billingPerformance;
   setSections(prev=>({...prev,[section]:{...prev[section],...next,loaded:next,rows:report[section],totalItems:report.pagination?.[section]?.totalItems,loading:false}}));
   setPagingErrors(prev=>({...prev,[section]:''}));
  }).catch(e=>{
   if(stale())return;
   // Restore the page and size whose rows are on screen, which may not be the last one requested.
   setSections(prev=>({...prev,[section]:{...prev[section],...prev[section].loaded,loading:false}}));
   setPagingErrors(prev=>({...prev,[section]:e.response?.data?.message || e.message || 'Unable to load that page.'}));
  });
 };
 const download=async format=>{setExporting(true);setError('');try{await downloadBillingPerformance(accountID,userID,{...data.period,exclude:excludedIds,format});}catch(e){setError(e.response?.data?.message || e.message || 'Export failed. Please retry.');}finally{setExporting(false);}};
 const pagedProps=(section,title)=>({title,state:{...sectionState(section),loading:sectionState(section).loading || loading},rows:sectionState(section).rows ?? data?.[section] ?? [],onPagingChange:model=>changeSection(section,model)});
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
  {SECTIONS.filter(s=>pagingErrors[s]).map(s=><Alert key={s} severity='error'>{pagingErrors[s]}</Alert>)}
  {loadError && <LoadError message={loadError} onRetry={()=>setReload(n=>n+1)} />}
  {exclusionsError}
  {loading && !(exclusionsError && !ready) && (data ? <LinearProgress aria-label='Refreshing billing performance' /> : <SectionSkeleton label='Loading billing performance' />)}
  {data && <>
   <Alert severity='info'>Work is attributed to the business it was worked for. Statements and receipts stay with the business that billed them. Legacy tracker attribution never moves a balance.</Alert>
   <Typography variant='caption'>Through {formatDate(data.period.asOf,{calendarDate:true})}; known at <TimestampText value={data.period.recordedThrough} />. Amounts in USD.</Typography>
   <Stack direction='row' spacing={1} alignItems='center'><Chip label={`Cost basis: ${t.cost_status}`}/><Typography>{t.estimated_cost_count} estimated cost records; {t.unknown_cost_count} unknown cost records.</Typography></Stack>
   {t.unknown_cost_count>0 && <Alert severity='warning'>Some supporting work has unknown labor cost. Margin is unavailable until reliable cost evidence exists.</Alert>}
   {!t.entries && !t.issued_statements && !t.held_work_hours && !t.held_work_value && !SECTIONS.some(s=>(data.pagination?.[s]?.totalItems ?? data[s]?.length ?? 0)>0) &&!t.gross_cash_received && !t.collected && !t.net_billed && !t.cash_returned && !t.writeoffs && !hasLegActivity(t.reconciliation) && <EmptyState title='No activity in this period.' />}
   <SummaryCard label='Reconciliation' header={<Typography component='h2' variant='h6'>Reconciliation</Typography>}>
    <DetailRows rows={[
     ['Gross issued', formatMoney(legAmount(t,'gross_billed'))],
     ['Prebill concessions', formatMoney(legAmount(t,'prebill_concessions'))],
     ['Credit memos', formatMoney(legAmount(t,'credit_memos'))],
     ['Voided charges', formatMoney(legAmount(t,'voided_charges'))],
     ['Bad-debt write-offs', formatMoney(shownAmount(legAmount(t,'writeoffs')))],
     ['Cash received', formatMoney(legAmount(t,'gross_cash_received'))],
     ['Reversed', formatMoney(legAmount(t,'cash_reversed'))],
     ['Returned', formatMoney(legAmount(t,'cash_returned'))],
     ['Noncash applications', formatMoney(legAmount(t,'noncash_applications'))],
     ['Held work', formatMoney(legAmount(t,'held_work_value'))],
     ...reconciliationRows(t.reconciliation)
    ]} />
   </SummaryCard>
   {hasAmount(t.unused_retainer_cash) && <SummaryCard label='Open retainer balance' header={<Typography component='h2' variant='h6'>Retainer balance</Typography>}>
    <DetailRows rows={[[`Open retainer balance at ${formatDate(data.period.asOf,{calendarDate:true})}`, formatMoney(t.unused_retainer_cash), 'The whole unused retainer cash still held for clients as of the As of date, regardless of the start date. This is a balance, not the change in the period shown in Reconciliation.']]} />
   </SummaryCard>}
   <Typography variant='h6'>Business totals</Typography>
   <Box sx={{height:260}}><ReportGrid rows={data.byEntity.some(r=>hasAmount(r.unused_retainer_cash)) ? data.byEntity.map(r=>hasAmount(r.unused_retainer_cash)?r:{...r,unused_retainer_cash:null}) : data.byEntity} getRowId={r=>r.entity_id} columns={[{field:'name',headerName:'Billing business',minWidth:250,flex:1},amountColumn('work_entered_value','Work entered'),amountColumn('net_billed','Net billed'),amountColumn('collected','Applied receipts'),amountColumn('margin','Cohort margin'),...(data.byEntity.some(r=>hasAmount(r.unused_retainer_cash))?[amountColumn('unused_retainer_cash','Open retainer balance',170)]:[]),{field:'cost_status',headerName:'Cost basis',width:120}]}/></Box>
   <Typography>Unattributed legacy work: {formatMoney(data.unattributed_legacy_work.value)} / {formatQuantity(data.unattributed_legacy_work.hours)} hours.</Typography>
   <Typography variant='h6'>Issued cohorts</Typography>
   <Typography variant='body2'>{data.definitions.cohort}</Typography>
   {serverPaged('cohorts') && <Typography variant='caption'>{PAGE_SCOPE_NOTE}</Typography>}
   <Box sx={{height:320}}><PagedReportGrid {...pagedProps('cohorts','Issued cohorts')} getRowId={r=>r.invoice_id} columns={[{field:'invoice_number',headerName:'Statement',width:180},{field:'billed_by',headerName:'Billed by',width:230},amountColumn('net_billed','Cohort net billed'),amountColumn('collected','Applied receipts'),amountColumn('standard_value','Standard value'),amountColumn('labor_cost','Labor cost'),{field:'cost_status',headerName:'Cost basis',width:120}]}/></Box>
   <Typography variant='h6'>Worked for and billed by</Typography>
   {serverPaged('attribution') && <Typography variant='caption'>{PAGE_SCOPE_NOTE}</Typography>}
   <Box sx={{height:300}}><PagedReportGrid {...pagedProps('attribution','Worked for and billed by')} getRowId={r=>`${r.invoice_id}/${r.work_id || 'unattributed'}`} columns={[{field:'invoice_number',headerName:'Statement',width:170},{field:'worked_for',headerName:'Worked for',width:230},{field:'billed_by',headerName:'Billed by',width:230},{field:'attribution_basis',headerName:'Attribution basis',width:250},amountColumn('net_billed','Allocated net billed'),{field:'cost_status',headerName:'Cost basis',width:120}]}/></Box>
   <Typography variant='h6'>Work and cost details</Typography>
   {serverPaged('work') && <Typography variant='caption'>{PAGE_SCOPE_NOTE}</Typography>}
   <Box sx={{height:320}}><PagedReportGrid {...pagedProps('work','Work and cost details')} rows={pagedProps('work','Work and cost details').rows.map(workDetailRow)} getRowId={r=>r.work_id} columns={[{field:'customer',headerName:'Client',width:180},{field:'employee',headerName:'Staff (includes inactive)',width:210},{field:'service_date',headerName:'Service date',width:120},{field:'status',headerName:'Work state',width:100},amountColumn('standard_value','Work value'),amountColumn('cost_rate','Captured cost rate'),amountColumn('labor_cost','Labor cost'),{field:'cost_status',headerName:'Cost basis',width:120},{field:'duration_source',headerName:'Hours basis',width:190}]}/></Box>
   <Typography variant='h6'>Events</Typography>
   {serverPaged('events') && <Typography variant='caption'>{PAGE_SCOPE_NOTE}</Typography>}
   <Box sx={{height:320}}><PagedReportGrid {...pagedProps('events','Events')} getRowId={r=>r.event_id ?? r.id ?? JSON.stringify(r)} columns={[{field:'event_date',headerName:'Date',width:130},{field:'event_type',headerName:'Event',width:180},{field:'customer',headerName:'Client',width:200},{field:'invoice_number',headerName:'Statement',width:160},amountColumn('amount','Amount'),{field:'description',headerName:'Details',minWidth:250,flex:1}]}/></Box>  </>}
 </Stack>;
}
