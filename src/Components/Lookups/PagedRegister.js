import {useContext,useEffect,useRef,useState} from 'react';
import axios from 'axios';
import {Alert,Button,Stack,TextField} from '@mui/material';
import {context} from '../../App';
import config from '../../config';
import EntityPicker from '../BillingEntities/EntityPicker';
import DataGridTable from '../DataGrids/PaginationGrid';
import ServerExportMenu,{pageRowsToExport} from '../DataGrids/ServerExportMenu';
import {downloadCsv,toCsv} from '../DataGrids/exportCsv';
import gridRowFilter from '../DataGrids/gridRowFilter';
import formattedFilterOperators from '../DataGrids/formattedFilterOperators';
import {unlistedIdColumns} from '../DataGrids/presentationColumns';
import {gridFor} from '../../Services/listViews';
import {formatGridDate} from '../../Services/SharedFunctions';
import useJobFamilies from './useJobFamilies';
import JobVersionCell from './JobVersionCell';

const EXPORT_PAGE_SIZE=100;
const INCOMPLETE_EXPORT='The list changed during the export, so no file was saved. Export again.';
// June filtered timestamp columns by the date as shown.
const DATE_FILTERS=formattedFilterOperators(formatGridDate);
// Sorted by the server, which receives the column name as `sort`.
const SORTABLE=['customer_job_id','parent_job_id','customer_name','job_description','customer_job_category','agreed_job_amount','current_job_total','book_rate','is_job_complete','is_quote','job_quote_amount','created_at','created_by_user','notes'];
const queryParams=(paging,search,entityId,sort)=>({...paging,search,...(entityId?{entityId}:{}),...(sort[0]?{sort:sort[0].field,direction:sort[0].sort}:{})});
async function readRegister({url,params,signal,listKey,dataKey}){
 const {data}=await axios.get(url,{signal,params});
 if(data.status!==200)throw new Error(data.message);
 return data[listKey][dataKey];
}

export default function PagedRegister({title,path,listKey,dataKey,rowsKey,idField,columns,buttons,route,revision,sortable=false,columnOverrides,checkboxSelection=false,formatDates=false,exportAll=false,jobFamilies=false}){
 const {accountID,userID,token}=useContext(context).loggedInUser;
 const [entityId,setEntityId]=useState(null),[search,setSearch]=useState(''),[page,setPage]=useState({page:0,pageSize:20}),[sort,setSort]=useState([]),[result,setResult]=useState({rows:[],total:0}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const [exporting,setExporting]=useState(false),[exportError,setExportError]=useState('');
 // Kept while the server pages; a new search or business clears it.
 const [selected,setSelected]=useState([]);
 const exportRequest=useRef(null);
 const url=`${config.API_ENDPOINT}${path}/${accountID}/${userID}`;
 useEffect(()=>{
  const controller=new AbortController();setLoading(true);setError('');
  const timer=setTimeout(async()=>{
   try{const block=await readRegister({url,params:queryParams({page:page.page+1,limit:page.pageSize},search,entityId,sort),signal:controller.signal,listKey,dataKey});
    if(!controller.signal.aborted)setResult({rows:block[rowsKey],total:block.pagination.totalItems});
   }catch(e){if(!controller.signal.aborted){setResult(r=>({rows:[],total:r.total}));setError(e.response?.data?.message||e.message||'Unable to load records.');}}finally{if(!controller.signal.aborted)setLoading(false);}
  },search?200:0);
  return()=>{clearTimeout(timer);controller.abort();};
 },[url,listKey,dataKey,rowsKey,entityId,search,page,sort,revision,retry]);
 useEffect(()=>()=>exportRequest.current?.abort(),[]);
 const families=useJobFamilies({page:result,accountID,userID,token,entityId});

 // Every page the register returns for the current search and business, once per ID
 // in the server's order, narrowed by the column filters in force when the export
 // starts. Expanded versions are display only. A partial file is never saved.
 const exportMatching=async apiRef=>{
  const visible=apiRef.current.getVisibleColumns().filter(c=>c.field!=='__check__' && !c.disableExport);
  const matches=gridRowFilter(apiRef);
  const controller=new AbortController();exportRequest.current=controller;setExporting(true);setExportError('');
  try{
   const found=new Map();let total=0,before=0,number=1;
   // A page that adds no new record (empty or repeated) ends the read.
   do{
    before=found.size;
    const block=await readRegister({url,params:queryParams({page:number++,limit:EXPORT_PAGE_SIZE},search,entityId,sort),signal:controller.signal,listKey,dataKey});
    total=block.pagination?.totalItems;
    // Without a whole-number total on every page, completeness cannot be established.
    if(!/^\d+$/.test(String(total)))throw new Error(INCOMPLETE_EXPORT);
    block[rowsKey].forEach(row=>found.set(row[idField],row));
   }while(found.size>before && found.size<total);
   if(controller.signal.aborted)return;
   if(found.size<total)throw new Error(INCOMPLETE_EXPORT);
   downloadCsv(toCsv(visible,[...found.values()].filter(row=>matches(row,row[idField])),row=>row[idField]),`${title.toLowerCase().replace(/\s+/g,'-')}.csv`);
  }catch(e){if(!controller.signal.aborted)setExportError(e.response?.data?.message||e.message||'Unable to export. Try again.');}finally{if(!controller.signal.aborted)setExporting(false);}
 };

 const reset=fn=>v=>{fn(v);setPage(p=>({...p,page:0}));};
 const rescope=fn=>v=>{setSelected([]);reset(fn)(v);};
 const grid=gridFor(jobFamilies?families.rows:result.rows);
 const dates=formatDates?{valueFormatter:({value})=>formatGridDate(value),filterOperators:DATE_FILTERS}:{};
 const selection=checkboxSelection?{keepNonExistentRowsSelected:true,rowSelectionModel:selected,onRowSelectionChange:setSelected}:{};
 const listed=columns.map(field=>grid.columns.find(c=>c.field===field)).filter(Boolean);
 grid.columns=[...listed,...unlistedIdColumns(grid.columns,columns)].map(c=>({...c,...dates,...columnOverrides?.[c.field],sortable:sortable && SORTABLE.includes(c.field)}));
 if(jobFamilies && grid.columns.length)grid.columns.push({field:'job_versions',headerName:'Versions',sortable:false,filterable:false,hideable:false,disableColumnMenu:true,disableExport:true,
  renderCell:params=><JobVersionCell {...families.describe(params.row)} onToggle={()=>families.toggle(params.row)}/>});
 const labels={exportFiltered:'Export this page',print:'Print this page',...(exportAll?{exportAll:'Export all matching'}:{})};
 return <Stack spacing={2}>{error&&<Alert severity='error' action={<Button onClick={()=>setRetry(n=>n+1)}>Try again</Button>}>{error}</Alert>}
  {jobFamilies&&families.errors.map(failed=><Alert key={failed.id} severity='error' action={<Button onClick={failed.retry}>Retry loading versions</Button>}>{failed.message}</Alert>)}
  {exporting&&<Alert severity='info' role='status'>Preparing the export of all matching records…</Alert>}
  {exportError&&<Alert severity='error' onClose={()=>setExportError('')}>{exportError}</Alert>}
  <DataGridTable title={title} arrayOfButtons={buttons} tableData={{...grid,totalCount:result.total}} getRowId={r=>r[idField]} paginationModel={page} onPaginationModelChange={setPage} sortModel={sort} onSortModelChange={sortable?reset(setSort):undefined} loading={loading} emptyLabel={error?'Records could not be loaded.':undefined} showQuickFilter={false} enableSingleRowClick rowSelectionOnly checkboxSelection={checkboxSelection} {...selection} routeToPass={route} renderExport={()=><ServerExportMenu onExportAll={exportAll?exportMatching:undefined} exportingAll={exporting} labels={labels} getRowsToExport={checkboxSelection?pageRowsToExport:undefined}/>}
  renderToolbarContent={()=><Stack direction='row' spacing={2}><TextField size='small' label={`Search ${title.toLowerCase()}`} value={search} onChange={e=>rescope(setSearch)(e.target.value)}/><EntityPicker all value={entityId} onChange={rescope(setEntityId)}/><Button onClick={()=>{if(search||entityId)setSelected([]);setSearch('');setEntityId(null);setSort([]);setPage(p=>({...p,page:0}));}}>Clear filters</Button></Stack>}/>
 </Stack>;
}
