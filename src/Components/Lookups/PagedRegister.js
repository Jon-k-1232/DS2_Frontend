import {useContext,useEffect,useRef,useState} from 'react';
import axios from 'axios';
import {Alert,Box,Button,IconButton,MenuItem,Stack,TextField,Typography} from '@mui/material';
import {GridToolbarExportContainer,gridFilterModelSelector,useGridApiContext,useGridSelector} from '@mui/x-data-grid';
import ExpandLessIcon from '@mui/icons-material/ExpandLess';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import {context} from '../../App';
import config from '../../config';
import FilterToolbar from '../Design/FilterToolbar';
import PageHeader from '../Design/PageHeader';
import GeneralDialog from '../Dialogs/GeneralDialog';
import EntityPicker from '../BillingEntities/EntityPicker';
import DataGridTable from '../DataGrids/PaginationGrid';
import ServerExportMenu,{pageRowsToExport} from '../DataGrids/ServerExportMenu';
import {downloadCsv,toCsv} from '../DataGrids/exportCsv';
import gridRowFilter from '../DataGrids/gridRowFilter';
import {unlistedIdColumns} from '../DataGrids/presentationColumns';
import {gridFor} from '../../Services/listViews';
import useJobFamilies from './useJobFamilies';
import JobVersionCell from './JobVersionCell';

const EXPORT_PAGE_SIZE=100;
const INCOMPLETE_EXPORT='The list changed during the export, so no file was saved. Export again.';
const queryParams=(paging,search,entityId,sort)=>({...paging,search,...(entityId?{entityId}:{}),...(sort[0]?{sort:sort[0].field,direction:sort[0].sort}:{})});
async function readRegister({url,params,signal,listKey,dataKey}){
 const {data}=await axios.get(url,{signal,params});
 if(data.status!==200)throw new Error(data.message);
 return data[listKey][dataKey];
}

// Families within one register page: with a `parentField`, a row sits under its
// highest ancestor on that page, newest first. A row with none there, or in a looped
// chain, is listed on its own. A new page collapses everything. `showAll` lists every
// row of the page, whatever is expanded, and locks the expanders open meanwhile.
function usePageFamilies(page,idField,parentField,showAll){
 const [stored,setStored]=useState({page,open:{}});
 const open=stored.page===page?stored.open:{};
 const byId=new Map(page.rows.map(row=>[Number(row[idField]),row]));
 const rootOf=row=>{
  const seen=new Set([row]);let top=row,parent;
  while((parent=byId.get(Number(top[parentField]))) && parent!==top){
   if(seen.has(parent))return row;
   seen.add(parent);top=parent;
  }
  return top;
 };
 const top=[],under=new Map();
 page.rows.forEach(row=>{
  const root=parentField?rootOf(row):row;
  if(root===row)top.push(row);else under.set(root[idField],[...(under.get(root[idField]) || []),row]);
 });
 const rows=top.flatMap(row=>showAll || open[row[idField]]?[row,...(under.get(row[idField]) || []).sort((a,b)=>b[idField]-a[idField])]:[row]);
 const topIds=new Set(top.map(row=>row[idField]));
 const describe=row=>({isChild:!topIds.has(row[idField]),expandable:under.has(row[idField]),open:showAll || Boolean(open[row[idField]]),locked:showAll});
 const toggle=row=>setStored({page,open:{...open,[row[idField]]:!open[row[idField]]}});
 return {rows,describe,toggle};
}
function PageFamilyCell({isChild,expandable,open,locked,onToggle}){
 if(isChild)return <Typography variant='body2' sx={{pl:3}}>History</Typography>;
 if(!expandable)return null;
 // The click must not reach the row, which opens the record. A disabled button
 // passes its clicks to the wrapper.
 return <span onClick={event=>event.stopPropagation()}>
  <IconButton size='small' color={open?'primary':'default'} disabled={locked} aria-label={open?'Collapse row':'Expand row'} aria-expanded={open} onClick={onToggle}>
   {open?<ExpandLessIcon/>:<ExpandMoreIcon/>}
  </IconButton>
 </span>;
}
// The menu passes `hideMenu` to each of its items.
function PageOutputItem({hideMenu,onClick,label}){
 return <MenuItem onClick={()=>{hideMenu?.();onClick();}}>{label}</MenuItem>;
}
// The export menu of a history register. The grid holds only the expanded rows, so
// it asks for the whole page while a column filter, an export or a print needs it.
function PageFamilyExport({labels,fields,output,onOutput,onFiltering}){
 const apiRef=useGridApiContext();
 const {items}=useGridSelector(apiRef,gridFilterModelSelector);
 // "Is empty" and "is not empty" need no value. "Is any of" with no values filters nothing.
 const filtering=items.some(item=>/^is(Not)?Empty$/.test(item.operator) || (Array.isArray(item.value)?item.value.length>0:![undefined,null,''].includes(item.value)));
 useEffect(()=>onFiltering(filtering),[filtering,onFiltering]);
 // Capture the method and fields when the menu item is chosen. The timer lets the grid take in the rows first.
 useEffect(()=>{
  if(!output)return;
  const timer=setTimeout(async()=>{
   try{await apiRef.current[output.method]({fields:output.fields,getRowsToExport:pageRowsToExport});}finally{onOutput(null);}
  });
  return()=>clearTimeout(timer);
 },[apiRef,output,onOutput]);
 return <GridToolbarExportContainer>
  <PageOutputItem label={labels.exportFiltered} onClick={()=>onOutput({method:'exportDataAsCsv',fields})}/>
  <PageOutputItem label={labels.print} onClick={()=>onOutput({method:'exportDataAsPrint',fields})}/>
 </GridToolbarExportContainer>;
}

// `sortFields` names the columns this register's endpoint can sort by; the server
// receives the column name as `sort`. Without it no column is sortable.
// `renderHeader({entityId,onEntityChange,actions})` draws a page header above the register.
// The header then holds the business picker, and the grid toolbar has none. `actions` are the
// `buttons` (the page's add actions), for the header's actions slot.
export default function PagedRegister({title,path,listKey,dataKey,rowsKey,idField,columns,buttons,route,revision,sortFields=[],columnOverrides,checkboxSelection=false,exportAll=false,jobFamilies=false,parentField,renderHeader}){
 const {accountID,userID,token}=useContext(context).loggedInUser;
 const [entityId,setEntityId]=useState(null),[search,setSearch]=useState(''),[page,setPage]=useState({page:0,pageSize:20}),[sort,setSort]=useState([]),[result,setResult]=useState({rows:[],total:0}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const [exporting,setExporting]=useState(false),[exportError,setExportError]=useState('');
 const [openAction,setOpenAction]=useState(null);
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
 const [filtering,setFiltering]=useState(false),[output,setOutput]=useState(null);
 const pageFamilies=usePageFamilies(result,idField,parentField,filtering || Boolean(output));

 // Every page the register returns for the current search and business, once per ID
 // in the server's order, narrowed by the column filters in force when the export
 // starts. Expanded versions are display only. A partial file is never saved.
 const exportMatching=async (apiRef,fields)=>{
  const exportColumns=fields.map(field=>apiRef.current.getColumn(field));
  const matches=gridRowFilter(apiRef);
  const controller=new AbortController();exportRequest.current=controller;setExporting(true);setExportError('');
  try{
   const found=new Map();let total=null,number=1;
   do{
    const before=found.size;
    const block=await readRegister({url,params:queryParams({page:number++,limit:EXPORT_PAGE_SIZE},search,entityId,sort),signal:controller.signal,listKey,dataKey});
    const reported=String(block.pagination?.totalItems);
    // Completeness is judged against the first page's whole-number total, which
    // every later page must repeat.
    if(!/^\d+$/.test(reported) || (total!==null && Number(reported)!==total))throw new Error(INCOMPLETE_EXPORT);
    total=Number(reported);
    block[rowsKey].forEach(row=>found.set(row[idField],row));
    // A page that adds no new record (empty or repeated) cannot complete the list,
    // and more records than the total mean the list changed.
    if(found.size>total || (found.size===before && found.size<total))throw new Error(INCOMPLETE_EXPORT);
   }while(found.size<total);
   if(controller.signal.aborted)return;
   downloadCsv(toCsv(exportColumns,[...found.values()].filter(row=>matches(row,row[idField])),row=>row[idField]),`${title.toLowerCase().replace(/\s+/g,'-')}.csv`);
  }catch(e){if(!controller.signal.aborted)setExportError(e.response?.data?.message||e.message||'Unable to export. Try again.');}finally{if(!controller.signal.aborted)setExporting(false);}
 };

 const reset=fn=>v=>{fn(v);setPage(p=>({...p,page:0}));};
 const rescope=fn=>v=>{setSelected([]);reset(fn)(v);};
 const changeEntity=rescope(setEntityId);
 const changeSearch=rescope(setSearch);
 const grid=gridFor(jobFamilies?families.rows:pageFamilies.rows);
 const selection=checkboxSelection?{keepNonExistentRowsSelected:true,rowSelectionModel:selected,onRowSelectionChange:setSelected}:{};
 const listed=columns.map(field=>grid.columns.find(c=>c.field===field)).filter(Boolean);
 grid.columns=[...listed,...unlistedIdColumns(grid.columns,columns)].map(c=>({...c,...columnOverrides?.[c.field]}));
 const expander=jobFamilies?{headerName:'Versions',renderCell:params=><JobVersionCell {...families.describe(params.row)} onToggle={()=>families.toggle(params.row)}/>}
  :parentField?{headerName:'History',renderCell:params=><PageFamilyCell {...pageFamilies.describe(params.row)} onToggle={()=>pageFamilies.toggle(params.row)}/>}:null;
 // The grid helpers place and size an expand column by the name `job_versions`.
 if(expander && grid.columns.length)grid.columns.push({field:'job_versions',sortable:false,filterable:false,hideable:false,disableColumnMenu:true,disableExport:true,...expander});
 const labels={exportFiltered:'Export this page',print:'Print this page',...(exportAll?{exportAll:'Export all matching'}:{})};
 const renderExport=parentField
  ?fields=><PageFamilyExport fields={fields} labels={labels} output={output} onOutput={setOutput} onFiltering={setFiltering}/>
  :fields=><ServerExportMenu fields={fields} onExportAll={exportAll?exportMatching:undefined} exportingAll={exporting} labels={labels} getRowsToExport={checkboxSelection?pageRowsToExport:undefined}/>;
 const register=<Stack spacing={2}>{error&&<Alert severity='error' action={<Button onClick={()=>setRetry(n=>n+1)}>Try again</Button>}>{error}</Alert>}
  {jobFamilies&&families.errors.map(failed=><Alert key={failed.id} severity='error' action={<Button onClick={failed.retry}>Retry loading versions</Button>}>{failed.message}</Alert>)}
  {exporting&&<Alert severity='info' role='status'>Preparing the export of all matching records…</Alert>}
  {exportError&&<Alert severity='error' onClose={()=>setExportError('')}>{exportError}</Alert>}
  <FilterToolbar activeCount={search ? 1 : 0} onClear={()=>{changeSearch('');setSort([]);}}>
   <TextField size='small' label={`Search ${title.toLowerCase()}`} value={search} onChange={event=>changeSearch(event.target.value)}/>
  </FilterToolbar>
  <DataGridTable tableData={{...grid,totalCount:result.total}} getRowId={r=>r[idField]} paginationModel={page} onPaginationModelChange={setPage} sortModel={sort} sortableFields={sortFields} onSortModelChange={sortFields.length?reset(setSort):undefined} loading={loading} emptyLabel={error?'Records could not be loaded.':undefined} showQuickFilter={false} enableSingleRowClick rowSelectionOnly checkboxSelection={checkboxSelection} {...selection} routeToPass={route} renderExport={renderExport}/>
 </Stack>;
 // The register's add buttons are the page's primary actions, so they sit in the page header's actions slot.
 const actions=buttons?.length?buttons.map((button,index)=><Button key={button.dialogTitle} variant='contained' size='small' startIcon={button.icon()} onClick={()=>setOpenAction(index)}>
   {button.tooltipText || button.dialogTitle}
  </Button>):undefined;
 const header=renderHeader
  ?renderHeader({entityId,onEntityChange:changeEntity,actions})
  :<PageHeader title={title} businessPicker={<EntityPicker all value={entityId} onChange={changeEntity}/>} actions={actions}/>;
 return <Box>
  {header}
  {openAction!==null && <GeneralDialog openDialogWindow dialogTitle={buttons[openAction].dialogTitle} onClose={()=>setOpenAction(null)}>
   {buttons[openAction].component()}
  </GeneralDialog>}
  {register}
 </Box>;
}
