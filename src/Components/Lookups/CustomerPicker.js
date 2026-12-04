import {useContext,useEffect,useMemo,useState} from 'react';
import {Autocomplete,TextField,MenuItem} from '@mui/material';
import axios from 'axios';
import clientMenuOptions from './clientMenuOptions';
import config from '../../config';
import {context} from '../../App';
const EMPTY=[];
export function useCustomerChoices(customerData,search='',selectedId){
 const {accountID,userID}=useContext(context).loggedInUser;
 const directory=customerData?.customersList?.activeCustomerData;
 const local=directory?.activeCustomers || EMPTY,remote=!!directory?.remote;
 const [state,setState]=useState({rows:[],key:'',error:'',loading:false});
 const key=`${accountID}:${userID}:${search}:${selectedId}:${remote}`;
 useEffect(()=>{
  if(!remote)return;
  const controller=new AbortController();setState({key,rows:[],loading:true,error:''});
  const timer=setTimeout(async()=>{
   try{const {data}=await axios.get(`${config.API_ENDPOINT}/customer/lookup/${accountID}/${userID}`,{signal:controller.signal,params:{search,limit:50}});
    let rows=data.customers;
    if(selectedId && !rows.some(c=>Number(c.customer_id)===Number(selectedId))){const {data:chosen}=await axios.get(`${config.API_ENDPOINT}/customer/lookup/${accountID}/${userID}`,{signal:controller.signal,params:{customerId:selectedId}});rows=[...chosen.customers,...rows];}
    if(!controller.signal.aborted)setState({key,rows,loading:false,error:''});
   }catch(e){if(!controller.signal.aborted)setState({key,rows:[],loading:false,error:e.response?.data?.message||e.message||'Unable to find clients. Retry the search.'});}
  },search?200:0);
  return()=>{clearTimeout(timer);controller.abort();};
 },[accountID,userID,remote,search,selectedId,key]);
 return {remote,rows:remote?(state.key===key?state.rows:EMPTY):local,error:remote&&state.key===key?state.error:'',loading:remote&&(state.key!==key||state.loading)};
}
const LOOKUP_LIMIT = 50;

async function exactNameMatches(url, signal, name) {
 const wanted = name.trim().toLowerCase();
 const seen = new Set(), matches = [];
 let rowsRead = 0;
 try {
  for (let page = 1; !signal.aborted; page++) {
   const params = {search: name, limit: LOOKUP_LIMIT};
   if (page > 1) params.page = page;
   const {data} = await axios.get(url, {signal, params});
   const rows = data.customers;
   const previousSize = seen.size;
   for (const row of rows) {
    if (row.customer_id == null || row.customer_id === '') continue;
    const label = row.display_name?.trim().toLowerCase();
    const pair = JSON.stringify([String(row.customer_id), label]);
    if (seen.has(pair)) continue;
    seen.add(pair);
    if (label === wanted) matches.push(row);
   }
   if (rows.length && seen.size === previousSize) throw new Error('The search returned no additional clients.');
   rowsRead += rows.length;
   const {totalPages, totalItems} = data.pagination || data;
   const complete = totalPages != null ? page >= totalPages
    : totalItems != null ? rowsRead >= totalItems : rows.length < LOOKUP_LIMIT;
   if (complete) return {rows: matches};
   if (!rows.length) throw new Error('The search ended before the reported total.');
  }
 } catch (error) {
  return {rows: matches, error: `Incomplete client lookup for "${name}". ${error.response?.data?.message || error.message}`};
 }
 return {rows: matches};
}

export function useCustomerNameMatches(customerData, names, ids = EMPTY) {
 const {accountID, userID} = useContext(context).loggedInUser;
 const directory = customerData?.customersList?.activeCustomerData;
 const list = JSON.stringify([names, ids]);
 const key = JSON.stringify([accountID, userID, list]);
 const [state, setState] = useState(null);
 const active = !!directory?.remote && (names.length > 0 || ids.length > 0);
 useEffect(() => {
  setState(null);
  if (!active) return undefined;
  const controller = new AbortController();
  const url = `${config.API_ENDPOINT}/customer/lookup/${accountID}/${userID}`;
  const [wantedNames, wantedIds] = JSON.parse(list);
  const byId = async id => {
   const {data} = await axios.get(url, {signal: controller.signal, params: {customerId: id}});
   return {rows: data.customers.filter(c => String(c.customer_id) === String(id))};
  };
  Promise.allSettled([
   ...wantedNames.map(name => exactNameMatches(url, controller.signal, name)),
   ...wantedIds.map(byId)
  ]).then(results => {
   if (controller.signal.aborted) return;
   const unique = new Map(), warnings = [];
   for (const result of results) {
    if (result.status === 'rejected') {
     warnings.push(result.reason?.message || 'Unable to find a client by ID.');
     continue;
    }
    if (result.value.error) warnings.push(result.value.error);
    for (const row of result.value.rows) {
     const pair = JSON.stringify([String(row.customer_id), row.display_name?.trim().toLowerCase()]);
     if (!unique.has(pair)) unique.set(pair, row);
    }
   }
   setState({key, rows: Array.from(unique.values()), error: warnings.join(' ')});
  });
  return () => controller.abort();
 }, [active, accountID, userID, list, key]);
 const done = active && state?.key === key;
 return {rows: done ? state.rows : EMPTY, error: done ? state.error : '', loading: active && !done};
}
// A client's name by ID: given, from the directory, else looked up on its own, as for a past client no longer listed.
export function useCustomerName(customerData,customerId,known){
 const {accountID,userID}=useContext(context).loggedInUser;
 const choices=useCustomerChoices(customerData,'',customerId);
 const listed=choices.rows.find(c=>Number(c.customer_id)===Number(customerId))?.display_name;
 const [attempt,setAttempt]=useState(0),[found,setFound]=useState({key:null,name:'',error:''});
 const lookup=Boolean(customerId) && !known && !listed && Boolean(customerData?.customersList?.activeCustomerData) && !choices.loading;
 const key=`${accountID}:${userID}:${customerId}:${attempt}`;
 useEffect(()=>{
  if(!lookup)return undefined;
  const controller=new AbortController();
  axios.get(`${config.API_ENDPOINT}/customer/lookup/${accountID}/${userID}`,{signal:controller.signal,params:{customerId}}).then(({data})=>{
   const name=(data?.customers || []).find(c=>Number(c.customer_id)===Number(customerId))?.display_name;
   if(!controller.signal.aborted)setFound({key,name:name || '',error:name?'':'The client could not be found.'});
  }).catch(e=>{if(!controller.signal.aborted)setFound({key,name:'',error:e.response?.data?.message || e.message || 'Unable to find the client.'});});
  return()=>controller.abort();
 },[lookup,accountID,userID,customerId,key]);
 const done=lookup && found.key===key;
 return {name:known || listed || (done?found.name:'') || '',error:done?found.error:'',retry:()=>setAttempt(n=>n+1)};
}
export default function CustomerPicker({customerData,value,onChange,label='Client',native=false,menu=false,disabled=false,required=false,placeholder='Choose client',...props}){
 const [search,setSearch]=useState('');
 const choices=useCustomerChoices(customerData,search,typeof value==='object'?value?.customer_id:value);
 const options = useMemo(() => {
  if (!menu) return choices.rows;
  return Array.from(clientMenuOptions(choices.rows).values(), ({client, label}) => ({...client, display_name: label}));
 }, [menu, choices.rows]);
 const selected=typeof value==='object'?value:options.find(c=>Number(c.customer_id)===Number(value))||null;
 if(!customerData?.customersList?.activeCustomerData)return <TextField {...props} disabled label={label} value='' helperText='Loading clients…'/>;
 if((native||menu) && !choices.remote)return <TextField {...props} required={required} disabled={disabled} select SelectProps={{native}} InputLabelProps={{shrink:true}} label={label} value={value||''} onChange={e=>onChange(e.target.value)}>{native?<option value=''>{placeholder}</option>:<MenuItem value=''>{placeholder}</MenuItem>}{options.map(c=>native?<option key={c.customer_id} value={c.customer_id}>{c.display_name}</option>:<MenuItem key={c.customer_id} value={c.customer_id}>{c.display_name}</MenuItem>)}</TextField>;
 return <Autocomplete {...props} disabled={disabled} options={options} value={selected} loading={choices.loading} filterOptions={choices.remote?x=>x:undefined} getOptionLabel={c=>c.display_name||''} isOptionEqualToValue={(a,b)=>Number(a.customer_id)===Number(b.customer_id)} onInputChange={(_,v,reason)=>{if(reason==='input'||reason==='clear')setSearch(v);}} onChange={(_,v)=>onChange((native||menu)?(v?.customer_id||''):v)} noOptionsText={choices.error||'No matching clients'} renderInput={p=><TextField {...p} required={required} label={label} error={!!choices.error} helperText={choices.error|| (choices.remote?'Type to find a client':'')}/>}/>;
}
