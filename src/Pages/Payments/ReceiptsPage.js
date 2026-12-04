import { LoadError, SectionSkeleton } from '../../Components/Design/AsyncState';
import React,{useEffect,useMemo,useState} from 'react';
import {Link,useNavigate} from 'react-router-dom';
import {LinearProgress,Box,Button,Stack,TextField,Typography} from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import {BusinessScopePicker,FilterToolbar,PageHeader,dateColumn,moneyColumn} from '../../Components/Design';
import CustomToolbar from '../../Components/DataGrids/CustomToolbar';
import getDynamicColumnWidths from '../../Components/DataGrids/DynamicColumnSizing';
import isRowOpenKey from '../../Components/DataGrids/rowOpenKey';
import gridHeight from '../../Components/DataGrids/gridHeight';
import {DEFAULT_PAGE_SIZE,pageSizeOptionsWith} from '../../Components/DataGrids/pageSizes';
import {receiptCall,receiptError} from '../../Services/ApiCalls/ReceiptCalls';
import {methodLabel} from './paymentMethods';

// A search reads every receipt in batches of this size; it is not the page size shown.
const SEARCH_BATCH_SIZE=100;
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
 {field:'business',headerName:'Billing business',minWidth:180},
 dateColumn({field:'receipt_date',headerName:'Date',minWidth:130,calendarDate:true}),
 {field:'reference',headerName:'Reference',minWidth:150},
 {field:'method',headerName:'Method',minWidth:130},
 moneyColumn({field:'amount',headerName:'Received',minWidth:130})
];
const toRow=r=>({id:r.receipt_id,receipt_id:r.receipt_id,customer_id:r.customer_id,billing_entity_id:r.billing_entity_id,receipt:Number(r.receipt_id),client:r.display_name,business:r.billing_entity_name,receipt_date:r.receipt_date,reference:r.reference || '',method:methodLabel(r.method),amount:r.amount==null?null:Number(r.amount)});
// Search covers client, reference and method only.
const matches=(row,term)=>[row.client,row.reference,row.method].some(value=>String(value || '').toLowerCase().includes(term));
const receiptsPath=(page,pageSize,scope)=>`/receipts?page=${page}&limit=${pageSize}${scope}`;

export default function ReceiptsPage({customerId=null,billingEntityId=null,defaultEntityId=null}){
 const navigate=useNavigate();
 const openReceipt=({row})=>navigate(`/payments/receipts/${row.receipt_id}`,{state:{rowData:row}});
 const [entityId,setEntityId]=useState(null),[retry,setRetry]=useState(0);
 const [defaultId,setDefaultId]=useState(null);
 const linkDefaultId=customerId?defaultEntityId:defaultId;
 const columns=useMemo(()=>receiptColumns(linkDefaultId),[linkDefaultId]);
 const scopeEntity=customerId?billingEntityId:entityId;
 const scope=`${scopeEntity?`&entityId=${scopeEntity}`:''}${customerId?`&customerId=${customerId}`:''}`;

 // Browsing. The page and the total belong to one business and client; another one starts at its first page.
 const [paging,setPaging]=useState({scope,page:0,pageSize:DEFAULT_PAGE_SIZE});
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
   setResult({key:requestKey,scope,rows:(data.receipts || []).map(toRow),error:''});
  }).catch(e=>{if(live)setResult({key:requestKey,scope,rows:NO_ROWS,error:receiptError(e)});});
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
     const data=await receiptCall(receiptsPath(next,SEARCH_BATCH_SIZE,scope));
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
 const [searchPaging,setSearchPaging]=useState({view:searchView,page:0,pageSize:DEFAULT_PAGE_SIZE});
 const searchPage=searchPaging.view===searchView?searchPaging.page:0;

 const page=searching?searchPage:browsePage;
 const pageSize=searching?searchPaging.pageSize:paging.pageSize;
 const browseLoading=result.key!==requestKey;
 const busy=searching?!current.done:browseLoading;
 const error=searching?current.error:browseLoading?'':result.error;
 const rows=searching?matched:result.scope===scope?result.rows:NO_ROWS;
 // Kept while a page loads or fails, so the pager can still reach the other pages.
 const totalCount=total.scope===scope?total.count:0;
 // The client links depend on the default business, which can arrive after the rows.
 const gridColumns=useMemo(()=>rows.length?getDynamicColumnWidths(rows,columns):columns,[rows,columns]);
 // The grid compares this model by identity, so it changes only with its values.
 const paginationModel=useMemo(()=>({page,pageSize}),[page,pageSize]);
 // A client profile embeds the list in less room.
 const {autoHeight,sx}=gridHeight(customerId?420:680);
 const changePage=next=>{
  if(next.page===page && next.pageSize===pageSize)return;
  if(searching)setSearchPaging({view:searchView,page:next.page,pageSize:next.pageSize});
  else setPaging({scope,page:next.page,pageSize:next.pageSize});
 };
 const filters=<FilterToolbar>
  {!customerId && <BusinessScopePicker label='Billing business' all onDefaultIdChange={setDefaultId} value={entityId} onChange={value=>{setEntityId(value);setPaging(previous=>({...previous,page:0}));}}/>}
  <TextField type='search' variant='outlined' size='small' label='Search client, reference or method' value={searchInput} onChange={event=>setSearchInput(event.target.value)} sx={{width:280,maxWidth:'100%'}}/>
 </FilterToolbar>;
 // The layout shell (or the client profile's tab) owns the gutters; the list adds no padding of its own.
 // The client profile's tab shows legacy entries itself, so only the standalone page links to them.
 return <Stack spacing={2}>
  {customerId?<Typography component='h2' variant='h6'>Payment receipts</Typography>:<PageHeader title='Payment receipts' actions={<Button variant='outlined' component={Link} to='/payments/receipts/legacy'>Legacy payments & applications</Button>}/>}
  {filters}
  {error && <LoadError message={error+(searching?' The search is incomplete.':'')} onRetry={()=>searching?setSearchRetry(n=>n+1):setRetry(n=>n+1)} />}
  {busy && (rows.length || (!searching && result.scope===scope && !result.error) ? <LinearProgress aria-label='Refreshing receipts' /> : <SectionSkeleton label={searching?'Searching all receipts':'Loading receipts'} />)}
  <Typography variant='caption'>Search covers every receipt for the selected business and client. Sorting, filters and export cover {searching?'all loaded matches':'the receipts on the page shown'}.</Typography>
  {/* The grid's own filters and sort are client-side, so over server pages they see only the loaded page. A search loads every match instead. */}
  {!searching && <Typography variant='caption'>Column filters and sort apply to the rows on this page only.</Typography>}
  {(!busy || rows.length>0) && <Box sx={{...sx,width:'100%'}}>
   <DataGrid rows={rows} columns={gridColumns} autoHeight={autoHeight} density='compact' disableRowSelectionOnClick
    slots={{toolbar:CustomToolbar}} slotProps={{toolbar:{showQuickFilter:false}}}
    paginationMode={searching?'client':'server'} rowCount={searching?undefined:totalCount}
    paginationModel={paginationModel} onPaginationModelChange={changePage} pageSizeOptions={pageSizeOptionsWith(pageSize)}
    localeText={{noRowsLabel:error?'Receipts could not be loaded.':searching?'No receipts match this search.':customerId?'No receipts match this business.':'No receipts match this business. Receive a payment to record one.',noResultsOverlayLabel:'No records match these filters.'}}
    onRowClick={openReceipt} onCellKeyDown={(params,event)=>{
     if(isRowOpenKey(event)){event.preventDefault();openReceipt(params);}
    }}/>
  </Box>}
 </Stack>;
}
