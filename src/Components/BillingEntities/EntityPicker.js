import React,{useContext,useEffect,useState} from 'react';
import {TextField,Box} from '@mui/material';
import LoadError from '../LoadError';
import {context} from '../../App';
import {entitiesCall,entityError} from '../../Services/ApiCalls/BillingEntitiesCalls';
export const sameEntity=(row,entityId,shared=false)=>!entityId || Number(row.billing_entity_id)===Number(entityId) || (shared && row.billing_entity_id==null);
export const filterEntityGrid=(grid,entityId)=>({...grid,rows:(grid?.rows || []).filter(r=>sameEntity(r,entityId,true)).map(r=>({...r,...(r.children?{children:filterEntityGrid({rows:r.children},entityId).rows}:{})}))});
// awaitingPreference holds back the automatic choice while the caller is still working out preferredId.
// ignoreSaved skips the business remembered from earlier work: preferredId, else the account default.
// compact is a small selector for a page header: no helper text or blank choice, and the caller always supplies the value.
// toolbar is a narrow selector without helper text that keeps the automatic choice.
// errorText marks the select invalid and replaces its helper text, for a form that validates on submit.
// renderControl({entities,choose}) may return another control to show instead of the select, or null.
// onSelectedEntity(entity) reports the chosen business's record (or null) whenever the value or the list changes,
// including an automatic choice, so a page can name the business.
export default function EntityPicker({value,onChange,all=false,autoSelect=!all,helperText,allowInactive=false,disabled=false,customerId,preferredId,awaitingPreference=false,ignoreSaved=false,label='Billing business',compact=false,onDefaultIdChange,toolbar=false,renderControl,onSelectedEntity,errorText,inputProps}) {
 const {loggedInUser}=useContext(context);const accountId=loggedInUser?.accountID;
 const [entities,setEntities]=useState([]),[error,setError]=useState('');
 const [retryCount,setRetryCount]=useState(0);
 // Async states are visible: until the list arrives the blank choice says so and the field is aria-busy.
 const [loaded,setLoaded]=useState(false);
 useEffect(()=>{
    let live=true;
    setEntities([]);
    setError('');
    setLoaded(false);
    onDefaultIdChange?.(null);
    entitiesCall().then(data=>{
       if(!live)return;
       const businesses=data.entities || [];
       setEntities(businesses);
       setLoaded(true);
       onDefaultIdChange?.(businesses.find(business=>business.is_default)?.billing_entity_id ?? null);
    }).catch(e=>{
       if(live)setError(entityError(e));
    });
    return ()=>{live=false;};
 },[accountId,retryCount,onDefaultIdChange]);
 useEffect(()=>{if(!autoSelect || compact || value || disabled || awaitingPreference || !entities.length)return;const saved=ignoreSaved?null:sessionStorage.getItem(`ds2.business.${accountId}.${customerId || 'account'}`);const selected=entities.find(e=>e.active && Number(e.billing_entity_id)===Number(preferredId || saved)) || entities.find(e=>e.active && e.is_default);if(selected)onChange(selected.billing_entity_id);},[autoSelect,compact,value,disabled,awaitingPreference,ignoreSaved,entities,accountId,customerId,preferredId,onChange]);
 useEffect(()=>{onSelectedEntity?.(entities.find(e=>Number(e.billing_entity_id)===Number(value)) || null);},[entities,value,onSelectedEntity]);
 // A manual choice also passes the chosen business, so a page that allows inactive ones can tell them apart.
 const choose=v=>{if(v)sessionStorage.setItem(`ds2.business.${accountId}.${customerId || 'account'}`,String(v));onChange(v,entities.find(x=>Number(x.billing_entity_id)===v));};
 const change=e=>choose(e.target.value?Number(e.target.value):null);
 const custom=renderControl?.({entities,choose});
 const sizing=toolbar?{width:260,maxWidth:'100%'}:compact?{width:280,maxWidth:'100%'}:{minWidth:220};
 const loading=!loaded && !error;
 return <Box sx={sizing}>{error && <LoadError message={error} onRetry={()=>setRetryCount(count=>count+1)}/>}{custom || <TextField select inputProps={inputProps} SelectProps={{native:true}} fullWidth size='small' label={label} value={value || ''} onChange={change} disabled={disabled || !entities.length} aria-busy={loading} required={!all && !compact} error={Boolean(errorText)} InputLabelProps={{shrink:true}} helperText={errorText || helperText || (compact || toolbar?undefined:all?'Balances are kept separately for each business.':disabled?'This record keeps its original business.':'Choose the business receiving this work or payment.')}>
 {!compact && <option value=''>{loading?'Loading businesses…':all?'All businesses':'Choose a business'}</option>}{entities.filter(e=>allowInactive || e.active || Number(e.billing_entity_id)===Number(value)).map(e=><option key={e.billing_entity_id} value={e.billing_entity_id} disabled={!e.active && !allowInactive}>{e.name}{e.active?'':' (inactive)'}</option>)}
 </TextField>}</Box>;
}
