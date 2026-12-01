import React,{useEffect,useMemo,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {Alert,Box,Button,Stack,TextField,Typography} from '@mui/material';
import {DataGrid} from '@mui/x-data-grid';
import EntityPicker from '../../Components/BillingEntities/EntityPicker';
import CustomToolbar from '../../Components/DataGrids/CustomToolbar';
import getDynamicColumnWidths from '../../Components/DataGrids/DynamicColumnSizing';
import {receiptCall,receiptError} from '../../Services/ApiCalls/ReceiptCalls';

const PAGE_SIZE=100;
const SEARCH_DELAY_MS=300;
const NO_ROWS=[];
const NOT_READ={key:null,rows:NO_ROWS,done:false,error:''};
// A link goes to its own destination, not also to the row's receipt.
const stop=event=>event.stopPropagation();
const receiptColumns=defaultId=>[
 {field:'receipt',headerName:'Receipt',type:'number',align:'left',headerAlign:'left',minWidth:150,valueFormatter:({value})=>`Receipt #${value}`,renderCell:({row})=><Link to={`/payments/receipts/${row.receipt_id}`} onClick={stop}>Receipt #{row.receipt_id}</Link>},
 {field:'client',headerName:'Client',minWidth:180,renderCell:({row})=>{
  const business=row.billing_entity_id ?? defaultId;
  return business ? <Link to={`/clients/${row.customer_id}/receipts?entityId=${business}`} onClick={stop}>{row.client}</Link> : row.client;
 }},
 {field:'business',headerName:'Business',minWidth:180},
 {field:'receipt_date',headerName:'Date',minWidth:130},
 {field:'reference',headerName:'Reference',minWidth:150},
 {field:'method',headerName:'Method',minWidth:130},
 {field:'amount',headerName:'Received',type:'number',minWidth:130,valueFormatter:({value})=>`$${Number(value).toFixed(2)}`}
];
const toRow=r=>({id:r.receipt_id,receipt_id:r.receipt_id,customer_id:r.customer_id,billing_entity_id:r.billing_entity_id,receipt:Number(r.receipt_id),client:r.display_name,business:r.billing_entity_name,receipt_date:String(r.receipt_date).slice(0,10),reference:r.reference || '',method:r.method || '',amount:Number(r.amount)});
// Search covers client, reference and method only.
const matches=(row,term)=>[row.client,row.reference,row.method].some(value=>String(value || '').toLowerCase().includes(term));
const receiptsPath=(page,pageSize,scope)=>`/receipts?page=${page}&limit=${pageSize}${scope}`;

<<<<<<< ours
export default function ReceiptsPage({customerId=null,billingEntityId=null}){
 const navigate=useNavigate();
 const openReceipt=({row})=>navigate(`/payments/receipts/${row.receipt_id}`,{state:{rowData:row}});
=======
export default function ReceiptsPage({customerId=null,billingEntityId=null,defaultEntityId=null}){
>>>>>>> theirs
 const [entityId,setEntityId]=useState(null),[retry,setRetry]=useState(0);
 const [defaultId,setDefaultId]=useState(null);
 const linkDefaultId=customerId?defaultEntityId:defaultId;
 const columns=useMemo(()=>receiptColumns(linkDefaultId),[linkDefaultId]);
 const scopeEntity=customerId?billingEntityId:entityId;
 const scope=`${scopeEntity?`&entityId=${scopeEntity}`:''}${customerId?`&customerId=${customerId}`:''}`;

 // Browsing. The page and the total belong to one business and client; another one starts at its first page.
 const [paging,setPaging]=useState({scope,page:0,pageSize:PAGE_SIZE});
 const browsePage=paging.scope===scope?paging.page:0;
 const [total,setTotal]=useState({scope,count:0});
 const requestKey=`${scope}|${browsePage}|${paging.pageSize}|${retry}`;
 const [result,setResult]=useState({key:null,rows:NO_ROWS,error:''});
 // Each server page is read and shown on its own, so a failure affects only the page asked for.
 useEffect(()=>{
  let live=true;
  receiptCall(receiptsPath(browsePage+1,paging.pageSize,scope)).then(data=>{
   if(!live)return;
   setTotal({scope,count:Number(data.totalCount) || 0});
   setResult({key:requestKey,rows:(data.receipts || []).map(toRow),error:''});
  }).catch(e=>{if(live)setResult({key:requestKey,rows:NO_ROWS,error:receiptError(e)});});
  return()=>{live=false;};
 },[scope,browsePage,paging.pageSize,requestKey]);

 // Searching. The server has no receipt search, so a search reads every page of this scope;
 // the term then filters what was read.
 const [searchInput,setSearchInput]=useState(''),[term,setTerm]=useState('');
 useEffect(()=>{
  const timer=setTimeout(()=>setTerm(searchInput.trim().toLowerCase()),SEARCH_DELAY_MS);
  return()=>clearTimeout(timer);
 },[searchInput]);
 const searching=Boolean(term);
 const [searchRetry,setSearchRetry]=useState(0);
 const searchKey=`${scope}|${searchRetry}`;
 const [found,setFound]=useState(NOT_READ);
 useEffect(()=>{
  // Ending a search drops what it read, so the next one sees current receipts.
  if(!searching){setFound(NOT_READ);return undefined;}
  let live=true;
  const readAll=async()=>{
   const byId=new Map();
   let read=0;
   try{
    for(let next=1;;next+=1){
     const data=await receiptCall(receiptsPath(next,PAGE_SIZE,scope));
     if(!live)return;
     const batch=data.receipts || [];
     for(const receipt of batch)byId.set(receipt.receipt_id,toRow(receipt));
     read+=batch.length;
     const done=!batch.length || read>=(Number(data.totalCount) || 0);
     setFound({key:searchKey,rows:[...byId.values()],done,error:''});
     if(done)return;
    }
   }catch(e){
    // Matches from the pages already read stay visible beside the error.
    if(live)setFound({key:searchKey,rows:[...byId.values()],done:true,error:receiptError(e)});
   }
  };
  readAll();
  return()=>{live=false;};
 },[searching,scope,searchKey]);
 const current=found.key===searchKey?found:NOT_READ;
 const matched=useMemo(()=>searching?current.rows.filter(row=>matches(row,term)):NO_ROWS,[searching,current.rows,term]);
 const searchView=`${scope}|${term}`;
 const [searchPaging,setSearchPaging]=useState({view:searchView,page:0,pageSize:PAGE_SIZE});
 const searchPage=searchPaging.view===searchView?searchPaging.page:0;

 const page=searching?searchPage:browsePage;
 const pageSize=searching?searchPaging.pageSize:paging.pageSize;
 const browseLoading=result.key!==requestKey;
 const busy=searching?!current.done:browseLoading;
 const error=searching?current.error:browseLoading?'':result.error;
 const rows=searching?matched:browseLoading?NO_ROWS:result.rows;
 // Kept while a page loads or fails, so the pager can still reach the other pages.
<<<<<<< ours
 const totalCount=total.scope===scope?total.count:0;
 const gridColumns=useMemo(()=>rows.length?getDynamicColumnWidths(rows,columns):columns,[rows]);
=======
 const totalCount=searching?matched.length:total.scope===scope?total.count:0;
 const tableData=useMemo(()=>({rows,columns,totalCount}),[rows,columns,totalCount]);
>>>>>>> theirs
 // The grid compares this model by identity, so it changes only with its values.
 const paginationModel=useMemo(()=>({page,pageSize}),[page,pageSize]);
 const changePage=next=>{
  if(next.page===page && next.pageSize===pageSize)return;
  if(searching)setSearchPaging({view:searchView,page:next.page,pageSize:next.pageSize});
  else setPaging({scope,page:next.page,pageSize:next.pageSize});
 };
 return <Stack spacing={2} sx={{p:3}}>
  <Typography variant='h4'>Payment receipts</Typography>
  {/* A client profile embeds this list with its customerId; payments are received on the Payments screens. */}
  <Stack direction='row' useFlexGap flexWrap='wrap' gap={1}>{!customerId && <Button component={Link} to='/payments/receive' variant='contained'>Receive payment</Button>}<Button component={Link} to='/payments/receipts/legacy'>Legacy payments & applications</Button></Stack>
  {!customerId && <EntityPicker all onDefaultIdChange={setDefaultId} value={entityId} onChange={value=>{setEntityId(value);setPaging(previous=>({...previous,page:0}));}}/>}
  <TextField type='search' size='small' label='Search client, reference or method' value={searchInput} onChange={event=>setSearchInput(event.target.value)} sx={{maxWidth:360}}/>
  {error && <Alert severity='error'>{error}{searching && ' The search is incomplete.'}<Button onClick={()=>searching?setSearchRetry(n=>n+1):setRetry(n=>n+1)}>Try again</Button></Alert>}
  {busy && <Typography role='status'>{searching?'Searching all receipts…':'Loading receipts…'}</Typography>}
<<<<<<< ours
  {!busy && !error && !rows.length && <Alert severity='info'>{searching?'No receipts match this search.':'No receipts match this business. Receive a payment to record one.'}</Alert>}
  <Typography variant='caption'>Search covers every receipt for the selected business and client. Sorting, filters and export cover {searching?'all loaded matches':'the receipts on the page shown'}.</Typography>
  <Box sx={{height:customerId?420:680,width:'100%'}}>
   <DataGrid rows={rows} columns={gridColumns} density='compact' disableRowSelectionOnClick
    slots={{toolbar:CustomToolbar}} slotProps={{toolbar:{showQuickFilter:false}}}
    paginationMode={searching?'client':'server'} rowCount={searching?undefined:totalCount}
    paginationModel={paginationModel} onPaginationModelChange={changePage} pageSizeOptions={[5,10,20,25,50,100]}
    loading={busy && !rows.length} localeText={{noRowsLabel:error?'Receipts could not be loaded.':'No records to show for this selection.',noResultsOverlayLabel:'No records match these filters.'}}
    onRowClick={openReceipt} onCellKeyDown={(params,event)=>{
     if(event.key==='Enter' && event.target===event.currentTarget){event.preventDefault();openReceipt(params);}
    }}/>
  </Box>
=======
  {!busy && !error && !rows.length && <Alert severity='info'>{searching?'No receipts match this search.':customerId?'No receipts match this business.':'No receipts match this business. Receive a payment to record one.'}</Alert>}
  <Typography variant='caption'>Search covers every receipt for the selected business and client. Sorting, filters and export cover the receipts on the page shown.</Typography>
  <PaginationGrid tableData={tableData} passedHeight={customerId?420:undefined} enableSingleRowClick rowSelectionOnly showQuickFilter={false} routeToPass={row=>`/payments/receipts/${row.receipt_id}`} paginationModel={paginationModel} onPaginationModelChange={changePage} loading={busy && !rows.length} emptyLabel={error?'Receipts could not be loaded.':undefined}/>
>>>>>>> theirs
 </Stack>;
}
