import React,{useCallback,useContext,useEffect,useRef,useState} from 'react';
import {Alert,Box,Button,Checkbox,Chip,FormControlLabel,Grid,Paper,Stack,Table,TableBody,TableCell,TableHead,TableRow,TextField,Typography} from '@mui/material';
import {Link,useNavigate,useParams} from 'react-router-dom';
import {context} from '../../App';
import {entitiesCall,entityError} from '../../Services/ApiCalls/BillingEntitiesCalls';
import BillUnlistedSetting from '../../Components/BillingRules/BillUnlistedSetting';
import BusinessDefaultJobType from '../../Components/BillingRules/BusinessDefaultJobType';
import BillingIncrementSetting from '../../Components/BillingRules/BillingIncrementSetting';
import {billingIncrementLabel} from '../Transactions/TransactionForms/AddTransaction/FormSubComponents/TimeTrackingIncrements';
import ConfirmDialog from '../../Components/Dialogs/ConfirmDialog';
import LoadError from '../../Components/LoadError';
import {FormActions,PageHeader,SummaryCard} from '../../Components/Design';
import AddIcon from '@mui/icons-material/Add';
const pageSx={maxWidth:1100},tableSx={overflowX:'auto',borderRadius:2},cardSx={mb:0};
const companyFields=['name','legal_name','invoice_prefix'];
const cardTitle=(title,badges)=><Stack direction='row' useFlexGap flexWrap='wrap' alignItems='center' gap={1}><Typography component='h2' variant='h6'>{title}</Typography>{badges}</Stack>;
const blank={name:'',legal_name:'',invoice_prefix:'',contact_name:'',email:'',phone:'',address_line1:'',address_line2:'',city:'',state:'',postal_code:'',country:'US',active:true,is_default:false,reason:''};
const labels={name:'Business name',legal_name:'Legal name',invoice_prefix:'Invoice prefix',contact_name:'Contact name',email:'Email',phone:'Phone',address_line1:'Street address',address_line2:'Address line 2',city:'City',state:'State',postal_code:'Postal code',country:'Country'};
export default function BillingEntitiesPage(){
 const {loggedInUser}=useContext(context),admin=['admin','super admin'].includes((loggedInUser?.accessLevel || '').toLowerCase());const {entityId}=useParams(),navigate=useNavigate();
 const gate=useRef(false);
 const [entities,setEntities]=useState([]),[form,setForm]=useState(blank),[aliases,setAliases]=useState([]),[alias,setAlias]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[logo,setLogo]=useState(''),[busy,setBusy]=useState(false);
 const editing=Boolean(entityId);const existing=entityId && entityId!=='new';
 // The stored flags, to tell whether a save switches the active or default flag.
 const [saved,setSaved]=useState(blank),[flagChanges,setFlagChanges]=useState(null);
 // A failed business list is tracked apart from save errors, so it can be retried on its own.
 const [listError,setListError]=useState('');
 const loadList=useCallback(async()=>{try{const data=await entitiesCall();setEntities(data.entities || []);setListError('');}catch(e){setListError(entityError(e));}},[]);
 // The form and the saved baseline belong to one business. A response that
 // arrives after the route or a newer read has moved on is dropped.
 const route=useRef(entityId);route.current=entityId;
 const loadSeq=useRef(0);
 const [loadedId,setLoadedId]=useState(null),[detailError,setDetailError]=useState('');
 const ready=!existing || loadedId===entityId;
 const load=useCallback(async()=>{if(route.current!==entityId)return;const mine=++loadSeq.current,stale=()=>mine!==loadSeq.current || route.current!==entityId;setError('');setDetailError('');await loadList();if(!existing || stale())return;let detail;try{detail=await entitiesCall(`/${entityId}`);}catch(e){if(!stale())setDetailError(entityError(e));return;}if(stale())return;const stored={...blank,...detail.entity,reason:''};setForm(stored);setSaved(stored);setAliases(detail.aliases);setLoadedId(entityId);try{const url=detail.entity.logo_key?(await entitiesCall(`/${entityId}/logo`)).dataUrl:'';if(!stale())setLogo(url);}catch(e){if(!stale())setError(entityError(e));}},[entityId,existing,loadList]);
 // Initialize a new route before the user can type. A late list response must
 // never replace a new business draft with blank fields.
 useEffect(()=>{setFlagChanges(null);setLoadedId(null);setForm(blank);setSaved(blank);setAliases([]);setAlias('');setLogo('');if(admin)load();else loadList();return()=>{loadSeq.current+=1;};},[admin,load,loadList]);
 const [feedbackSection,setFeedbackSection]=useState('business');
 const action=async (fn,section='business')=>{if(gate.current || !ready)return;gate.current=true;setFeedbackSection(section);setBusy(true);setError('');setMessage('');const target=entityId,left=()=>route.current!==target;try{await fn(left);}catch(e){if(!left())setError(entityError(e));}finally{gate.current=false;setBusy(false);}};
 // Read-only view: each business and its billing increment, from the list managers may read.
 if(!admin)return <Box sx={pageSx}><PageHeader title='Billing businesses'/><Stack spacing={2}><Alert severity='info'>Only admins can manage billing businesses. You can view each business’s billing increment.</Alert>{listError && <LoadError message={listError} onRetry={loadList}/>}
 {!editing?!listError && <Paper variant='outlined' sx={tableSx}><Table><TableHead><TableRow>{['Billing business','Status','Billing increment',''].map((v,i)=><TableCell key={i}>{v}</TableCell>)}</TableRow></TableHead><TableBody>{entities.map(e=><TableRow key={e.billing_entity_id}><TableCell>{e.name}</TableCell><TableCell>{e.active?'Active':'Inactive'}</TableCell><TableCell>{billingIncrementLabel(e.billing_increment_minutes)}</TableCell><TableCell><Button component={Link} to={`/settings/entities/${e.billing_entity_id}`}>View {e.name}</Button></TableCell></TableRow>)}</TableBody></Table></Paper>:<><Button component={Link} to='/settings/entities' sx={{alignSelf:'start'}}>All businesses</Button>{existing && <><Typography variant='h5'>{entities.find(e=>Number(e.billing_entity_id)===Number(entityId))?.name}</Typography><BillingIncrementSetting key={entityId} entityId={entityId}/></>}</>}</Stack></Box>;
 const save=()=>action(async left=>{const body={...form,expectedVersion:form.version};const data=await entitiesCall(existing?`/${entityId}`:'',existing?'patch':'post',body);if(left())return;const stored={...blank,...data.entity,reason:''};setForm(stored);setSaved(stored);setMessage('Business saved.');navigate(`/settings/entities/${data.entity.billing_entity_id}`);});
 const requestSave=()=>{if(!ready)return;const name=form.name || 'this business',changes=[];if(Boolean(form.active)!==Boolean(saved.active))changes.push(form.active?`Make ${name} active.`:`Make ${name} inactive.`);if(Boolean(form.is_default)!==Boolean(saved.is_default))changes.push(form.is_default?`Make ${name} the default business for new entries.`:`Stop using ${name} as the default business for new entries.`);if(changes.length)setFlagChanges(changes);else save();};
 // The confirmation stays open (busy) until the save settles; a second click while it runs is ignored.
 const confirmFlagChanges=()=>{if(gate.current)return;save().finally(()=>setFlagChanges(null));};
 const upload=file=>action(async left=>{if(!file)return;if(!form.reason.trim())throw new Error('Enter a reason before changing the logo.');if(file.size>750000)throw new Error('Choose a PNG or JPEG smaller than 750 KB.');const base64=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});const data=await entitiesCall(`/${entityId}/logo`,'post',{base64,reason:form.reason,expectedVersion:form.version});if(left())return;const stored={...blank,...data.entity,reason:''};setForm(stored);setSaved(stored);const url=(await entitiesCall(`/${entityId}/logo`)).dataUrl;if(left())return;setLogo(url);setMessage('Logo saved.');},'logo');
 const feedback = <>{error && <Alert severity='error'>{error}</Alert>}{message && <Alert severity='success'>{message}</Alert>}</>;
 const resetBusiness = () => {
  setForm(saved);
  setFlagChanges(null);
  if (feedbackSection === 'business') { setError(''); setMessage(''); }
 };
 const resetAlias = () => {
  setAlias('');
  if (feedbackSection === 'alias') { setError(''); setMessage(''); }
 };
 const inputs = keys => (
  <Grid container spacing={2}>
   {keys.map(key => (
    <Grid item xs={12} sm={6} key={key}>
     <TextField fullWidth variant='outlined' size='small' label={labels[key]}
      required={companyFields.includes(key)} value={form[key] || ''} disabled={busy || !ready}
      onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
      inputProps={{ maxLength: key === 'invoice_prefix' ? 12 : 200 }}
     />
    </Grid>
   ))}
  </Grid>
 );
 // The chips show the stored flags, not the unsaved checkboxes.
 const statusChips=existing && ready && <><Chip size='small' color={saved.active?'success':'default'} label={saved.active?'Active':'Inactive'}/>{saved.is_default && <Chip size='small' color='primary' label='Default'/>}</>;
 return <Box sx={pageSx}><PageHeader title='Billing businesses' subtitle='Keep each company’s invoices, payments and credits separate.'
  actions={!editing && <><Button component={Link} to='/settings/entities/new' variant='contained' size='small' startIcon={<AddIcon/>}>Add business</Button><Button component={Link} to='/settings/entities/cutover' variant='outlined' size='small'>Opening balances</Button></>}/>
 <Stack spacing={2}>
 {!editing?(listError?<LoadError message={listError} onRetry={loadList}/>:<Paper variant='outlined' sx={tableSx}><Table><TableHead><TableRow>{['Billing business','Invoice prefix','Status','Default',''].map((v,i)=><TableCell key={i}>{v}</TableCell>)}</TableRow></TableHead><TableBody>{entities.map(e=><TableRow key={e.billing_entity_id}><TableCell>{e.name}</TableCell><TableCell>{e.invoice_prefix}</TableCell><TableCell>{e.active?'Active':'Inactive'}</TableCell><TableCell>{e.is_default?'Default':''}</TableCell><TableCell><Button component={Link} to={`/settings/entities/${e.billing_entity_id}`}>Edit {e.name}</Button></TableCell></TableRow>)}</TableBody></Table></Paper>):<>
 <Button component={Link} to='/settings/entities' sx={{alignSelf:'start'}}>All businesses</Button>{detailError && <LoadError message={detailError} onRetry={load}/>}{existing && <BillUnlistedSetting entityId={entityId}/>}{existing && <BusinessDefaultJobType entityId={entityId}/>}
 <Box component='form' onSubmit={e=>{e.preventDefault();requestSave();}}><Stack spacing={2}>
  <SummaryCard label='Company' sx={cardSx} header={cardTitle('Company',statusChips)}>{inputs(companyFields)}</SummaryCard>
  <SummaryCard label='Contact and address' sx={cardSx} header={cardTitle('Contact and address')}>{inputs(Object.keys(labels).filter(key=>!companyFields.includes(key)))}</SummaryCard>
  <SummaryCard label='Status and save' sx={cardSx} header={cardTitle('Status and save')}>
   <Stack><FormControlLabel label='Active business' control={<Checkbox checked={form.active} onChange={e=>setForm(f=>({...f,active:e.target.checked}))} disabled={busy || !ready}/>}/><FormControlLabel label='Default business for new entries' control={<Checkbox checked={form.is_default} onChange={e=>setForm(f=>({...f,is_default:e.target.checked}))} disabled={busy || !ready}/>}/></Stack>
   <Grid container spacing={2}><Grid item xs={12}>
    <TextField fullWidth variant='outlined' size='small' label='Reason for change' required multiline value={form.reason} onChange={e=>setForm(f=>({...f,reason:e.target.value}))} disabled={!ready} inputProps={{maxLength:2000}}/>
   </Grid></Grid>
   {feedbackSection === 'business' && feedback}
   <FormActions onCancel={resetBusiness} primaryLabel='Save business' busy={busy} primaryDisabled={!ready}/>
  </SummaryCard>
 </Stack></Box>
 {existing && <BillingIncrementSetting key={entityId} entityId={entityId} reason={form.reason} disabled={busy || !ready}/>}
 <SummaryCard label='Letterhead preview' sx={cardSx} header={cardTitle('Letterhead preview')}>
  <Box>{logo && <Box component='img' src={logo} alt='Business logo' sx={{maxWidth:240,maxHeight:120,objectFit:'contain'}} />}<Typography sx={{mt:2,fontWeight:700}}>{form.legal_name || 'Legal name'}</Typography>{[form.address_line1,form.address_line2,[form.city,form.state,form.postal_code].filter(Boolean).join(' '),form.email,form.phone].filter(Boolean).map((v,i)=><Typography key={i}>{v}</Typography>)}<Typography sx={{mt:2}}>Invoice {form.invoice_prefix || 'PREFIX'}-{new Date().getFullYear()}-00001</Typography></Box>
  {feedbackSection === 'logo' && feedback}
  {existing && <Button component='label' variant='outlined' disabled={busy || !ready} sx={{alignSelf:'flex-start'}}>Upload PNG or JPEG logo<input hidden type='file' accept='image/png,image/jpeg' onChange={e=>upload(e.target.files[0])}/></Button>}
 </SummaryCard>
 {existing && <SummaryCard label='Tracker spellings' sx={cardSx} header={cardTitle('Tracker spellings')}><Typography>Only exact names and these spellings match. Misspellings stay in review.</Typography>{aliases.map(a=><Stack key={a.alias_id} direction='row' spacing={2} alignItems='center'><Typography>{a.alias}</Typography><Button variant='outlined' color='error' size='small' disabled={busy || !form.reason.trim()} onClick={()=>action(async left=>{await entitiesCall(`/${entityId}/aliases/${a.alias_id}`,'delete',{reason:form.reason});if(!left())await load();},'alias')}>Delete unused spelling</Button></Stack>)}
  <Grid container spacing={2}><Grid item xs={12} sm={6}>
   <TextField fullWidth variant='outlined' size='small' label='Tracker spelling' value={alias} onChange={e=>setAlias(e.target.value)}/>
  </Grid></Grid>
  {feedbackSection === 'alias' && feedback}
  <FormActions primaryLabel='Add tracker spelling' primaryType='button' busy={busy} primaryDisabled={!alias.trim() || !form.reason.trim()} onCancel={resetAlias} onPrimary={()=>action(async left=>{await entitiesCall(`/${entityId}/aliases`,'post',{alias,reason:form.reason});if(left())return;setAlias('');await load();if(!left())setMessage('Tracker spelling saved.');},'alias')} /></SummaryCard>}
 </> }</Stack>{flagChanges && <ConfirmDialog title='Change active or default business' description={flagChanges.join(' ')} confirmLabel='Confirm change' confirmColor='primary' busy={busy} onCancel={()=>setFlagChanges(null)} onConfirm={confirmFlagChanges}/>}</Box>;
}
