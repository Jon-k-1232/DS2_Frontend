import React,{useCallback,useContext,useEffect,useRef,useState} from 'react';
import {Alert,Box,Button,Paper,Stack,TextField,Typography} from '@mui/material';
import {context} from '../../App';
import {entitiesCall,entityError} from '../../Services/ApiCalls/BillingEntitiesCalls';
import EntityPicker from '../../Components/BillingEntities/EntityPicker';
import LoadError from '../../Components/LoadError';
import PageHeader from '../../Components/Design/PageHeader';
import {StatTile,StatTileGroup} from '../../Components/Design/SummaryCard';
import {DetailRows} from '../../Components/Design/DetailSection';
import {SectionSkeleton} from '../../Components/Design/AsyncState';
import AccessDeniedNotice from '../../Components/Design/AccessDeniedNotice';
import {formatDate} from '../../Components/Design/gridFormatters';
export default function EntityReviewPage(){
 const {loggedInUser}=useContext(context);const admin=['admin','super admin'].includes((loggedInUser?.accessLevel || '').toLowerCase());
 const gate=useRef(false);
 const [rows,setRows]=useState([]),[total,setTotal]=useState(0),[offset,setOffset]=useState(0),[drafts,setDrafts]=useState({}),[busy,setBusy]=useState(false),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 // Counts, results and the empty message are shown only after a successful read.
 const [loaded,setLoaded]=useState(false),[loadError,setLoadError]=useState('');
 const load=useCallback(async()=>{
  setLoading(true);setLoaded(false);setError('');setLoadError('');setRows([]);
  try {
   const data=await entitiesCall(`/review?limit=25&offset=${offset}`);
   const lastOffset=Math.max(0,Math.ceil(data.totalCount/25)-1)*25;
   if(offset>lastOffset){setOffset(lastOffset);return;}
   setRows(data.reviews);setTotal(data.totalCount);setLoaded(true);
  } catch(e){setLoadError(entityError(e));}
  finally{setLoading(false);}
 },[offset]);
 useEffect(()=>{if(admin)load();},[admin,load]);
 if(!admin)return <AccessDeniedNotice accessLevel={loggedInUser?.accessLevel}>Only admins and super admins can resolve a business assignment.</AccessDeniedNotice>;
 const choose=(row,key,value)=>setDrafts(d=>({...d,[row.review_id]:{...d[row.review_id],[key]:value}}));
 const resolve=async row=>{if(gate.current)return;gate.current=true;setBusy(true);setError('');try{await entitiesCall(`/review/${row.review_id}/resolve`,'post',{...drafts[row.review_id],expectedSourceHash:row.sourceHash});await load();}catch(e){setError(entityError(e));}finally{gate.current=false;setBusy(false);}};
 const cardRows=row=>[
  ['Client',row.customer_name || row.source.company_name || (row.customer_id?'name not recorded':'not yet matched'),row.customer_id?`Client ID: ${row.customer_id}`:undefined],
  ['Date',formatDate(String(row.source.transaction_date || row.source.date || '').slice(0,10),{calendarDate:true})],
  ['Description',row.source.detailed_work_description || row.source.notes || 'No description']
 ];
 return <Stack spacing={2} sx={{maxWidth:1100}}>
  <PageHeader title='Business assignments'/>
  {loading && <SectionSkeleton tiles={1} label='Loading business assignments'/>}
  {loaded && <StatTileGroup columns={3}>
   <StatTile hero title='Needing assignment' value={total} note='entries need an explicit business before billing'
    explanation='Held entries whose business could not be matched. Each needs a business and a reason.'/>
  </StatTileGroup>}
  {error && <Alert severity='error'>{error}</Alert>}
  {loadError && <LoadError message={`Business assignments could not be loaded. ${loadError}`} onRetry={load}/>}
  {loaded && !error && total===0 && <Alert severity='success'>No business assignments need review.</Alert>}
  {!loadError && <Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' gap={2}>
   <Button variant='outlined' disabled={loading || busy || offset===0} onClick={()=>setOffset(v=>Math.max(0,v-25))}>Previous</Button>
   <Button variant='outlined' disabled={loading || busy || offset+25>=total} onClick={()=>setOffset(v=>v+25)}>Next</Button>
   {loaded && total>0 && <Typography variant='body2' color='text.secondary'>Showing {offset+1}–{Math.min(offset+25,total)}.</Typography>}
  </Stack>}
  {rows.map(row=><Paper key={row.review_id} variant='outlined' sx={{p:2.5,borderRadius:2}}>
   <Stack spacing={2}>
    <Typography variant='h6' component='h2' sx={{overflowWrap:'anywhere'}}>{row.raw_entity || 'No verified tracker business'}</Typography>
    <Box sx={{maxWidth:640}}><DetailRows rows={cardRows(row)}/></Box>
    <Stack direction={{xs:'column',md:'row'}} spacing={2} alignItems={{xs:'stretch',md:'flex-start'}}>
     <EntityPicker value={drafts[row.review_id]?.entityId} autoSelect={false} label='Assign billing business' onChange={v=>choose(row,'entityId',v)}/>
     <TextField label='Reason for assignment' size='small' multiline value={drafts[row.review_id]?.reason || ''} onChange={e=>choose(row,'reason',e.target.value)} inputProps={{maxLength:2000}} sx={{flex:1,minWidth:0}}/>
    </Stack>
    <Button disabled={loading || busy || !drafts[row.review_id]?.entityId || !drafts[row.review_id]?.reason?.trim()} onClick={()=>resolve(row)} variant='contained' sx={{alignSelf:'flex-end'}}>Save assignment</Button>
   </Stack>
  </Paper>)}
 </Stack>;
}
