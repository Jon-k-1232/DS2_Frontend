import {deriveViews} from '../Services/listViews';
import { useContext, useEffect, useState, lazy, Suspense } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { Alert, Button, Stack, Typography } from '@mui/material';
import axios from 'axios';
import config from '../config';
import { context } from '../App';
import { validId } from './routePaths';
import { canOpenPage } from './SidebarRoutes';
import SelectionRecovery from '../Components/Workspace/SelectionRecovery';
import PageNavigationHeader from '../Components/PageNavigationHeader/PageNavigationHeader';
import PageHeader from '../Components/Design/PageHeader';
import { SectionSkeleton } from '../Components/Design/AsyncState';
import AccessDeniedNotice from '../Components/Design/AccessDeniedNotice';

















import RouteLoading from './RouteLoading';
const EditTransaction=lazy(()=>import('../Pages/Transactions/TransactionForms/EditTransaction/EditTransaction'));
const DeleteTimeOrCharge=lazy(()=>import('../Pages/Transactions/TransactionForms/DeleteTransaction/DeleteTimeOrCharge'));
const DeletePayment=lazy(()=>import('../Pages/Transactions/TransactionForms/DeleteTransaction/DeletePayment'));
const ReversePayment=lazy(()=>import('../Pages/Transactions/TransactionForms/ReversePayment/ReversePayment'));
const DeleteRetainer=lazy(()=>import('../Pages/Transactions/TransactionForms/DeleteTransaction/DeleteRetainer'));
const EditWriteOff=lazy(()=>import('../Pages/Transactions/TransactionForms/EditTransaction/EditWriteOff'));
const DeleteWriteOff=lazy(()=>import('../Pages/Transactions/TransactionForms/DeleteTransaction/DeleteWriteOff'));
const EditJob=lazy(()=>import('../Pages/Jobs/JobForms/EditJob/EditJob'));
const DeleteJob=lazy(()=>import('../Pages/Jobs/JobForms/DeleteJob/DeleteJob'));
const EditJobTypes=lazy(()=>import('../Pages/Jobs/JobForms/EditJob/EditJobTypes'));
const DeleteJobTypes=lazy(()=>import('../Pages/Jobs/JobForms/DeleteJob/DeleteJobTypes'));
const EditJobCategory=lazy(()=>import('../Pages/Jobs/JobForms/EditJob/EditJobCategory'));
const DeleteJobCategory=lazy(()=>import('../Pages/Jobs/JobForms/DeleteJob/DeleteJobCategory'));
const EditWorkDescription=lazy(()=>import('../Pages/WorkDescriptions/WorkDescriptionForms/EditWorkDescription/EditWorkDescription'));
const DeleteWorkDescription=lazy(()=>import('../Pages/WorkDescriptions/WorkDescriptionForms/DeleteWorkDescription/DeleteWorkDescription'));
const EditUser=lazy(()=>import('../Pages/Account/AccountForms/EditAccount/EditUser'));
const DeleteUser=lazy(()=>import('../Pages/Account/AccountForms/DeleteUser/DeleteUser'));

const types = {
 transaction: {base:'/work/entries', label:'work entry', title:'Work entry', prop:'transactionData', key:'transaction_id', url:(a,u,id,c)=>`/transactions/getSingleTransaction/${c}/${id}/${a}/${u}`, pick:d=>d.activeTransactionsData?.transactionData?.[0], edit:EditTransaction, delete:DeleteTimeOrCharge},
 payment: {base:'/payments/receipts/legacy', label:'payment', title:'Payment', prop:'paymentData', key:'payment_id', url:(a,u,id)=>`/payments/getSinglePayment/${id}/${a}/${u}`, pick:d=>d.activePaymentData?.activePayments?.[0], view:DeletePayment, delete:DeletePayment, reverse:ReversePayment},
 retainer: {base:'/payments/retainers', label:'retainer', title:'Retainer', prop:'retainerData', key:'retainer_id', url:(a,u,id)=>`/retainers/getSingleRetainer/${id}/${a}/${u}`, pick:d=>d.activeRetainerData?.activeRetainer?.[0], view:DeleteRetainer, delete:DeleteRetainer},
 writeoff: {base:'/receivables/write-offs', label:'write-off', title:'Write-off', prop:'writeOffData', key:'writeoff_id', url:(a,u,id)=>`/writeOffs/getSingleWriteOff/${id}/${a}/${u}`, pick:d=>d.activeWriteOffsData?.activeWriteOffs?.[0], edit:EditWriteOff, delete:DeleteWriteOff},
 job: {base:'/work/jobs', label:'job', title:'Job', prop:'jobData', key:'customer_job_id', url:(a,u,id)=>`/jobs/getSingleJob/${id}/${a}/${u}`, pick:d=>d.activeJobData?.activeJobs?.[0], edit:EditJob, delete:DeleteJob},
 jobType: {base:'/settings/job-types', label:'job type', title:'Job type', prop:'jobTypeData', key:'job_type_id', url:(a,u,id)=>`/jobTypes/getSingleJobType/${id}/${a}/${u}`, pick:d=>d.activeJobData?.activeJobs?.[0], edit:EditJobTypes, delete:DeleteJobTypes},
 jobCategory: {base:'/settings/job-categories', label:'job category', title:'Job category', prop:'jobCategoryData', key:'customer_job_category_id', url:(a,u,id)=>`/jobCategories/getSingleJobCategory/${id}/${a}/${u}`, pick:d=>d.activeJobCategoriesData?.activeJobCategory?.[0], edit:EditJobCategory, delete:DeleteJobCategory},
 workDescription: {base:'/settings/work-descriptions', label:'work description', title:'Work description', prop:'workDescriptionData', key:'general_work_description_id', url:(a,u,id)=>`/workDescriptions/getSingleWorkDescription/${id}/${a}/${u}`, pick:d=>d.activeWorkDescriptionData?.workDescriptionData?.[0], edit:EditWorkDescription, delete:DeleteWorkDescription},
 user: {base:'/settings/users', label:'user', title:'User', prop:'userData', key:'user_id', url:(a,u,id)=>`/user/fetchSingleUser/${a}/${id}`, pick:d=>d.activeUserData?.activeUser, edit:EditUser, delete:DeleteUser}
};

const actionLabels = {
   view: 'View', edit: 'Edit', delete: 'Delete', reverse: 'Reverse'
};

// Who may open the record, matching the permission RecordPage checks for it.
const deniedNotice = (kind, action) => {
   if (kind === 'user') return 'Only super admins can open user records.';
   if (kind === 'writeoff') return 'Only admins and super admins can open write-off records.';
   if (kind === 'payment' && action === 'reverse') return 'Only admins and super admins can reverse a payment (NSF).';
   return 'Only managers, admins and super admins can open this record.';
};

export default function RecordPage({ kind, customerData, setCustomerData }) {
 const {recordId, customerId, action} = useParams();
 const [searchParams] = useSearchParams();
 const historicalView = kind === 'payment' && action === 'view' && searchParams.get('historical') === '1';
 const {loggedInUser} = useContext(context);
 const {accountID,userID} = loggedInUser;
 const spec = types[kind];
 const [result,setResult] = useState(null), [retry,setRetry] = useState(0);
 // The job form stays open after saving, so each job tab re-reads the record.
 const requestKey = `${kind}:${accountID}:${userID}:${customerId}:${recordId}${kind==='job'?`:${action}`:''}`;
 const permitted = canOpenPage(loggedInUser, kind==='user'?'super':kind==='writeoff' || (kind==='payment' && action==='reverse')?'admin':'manager');
 const validAction = Object.keys(actionLabels).includes(action) && Boolean(spec[action]);
 const valid = validAction && validId(recordId) && (kind!=='transaction' || validId(customerId));
 useEffect(()=>{
  if(!valid || !permitted) return;
  const controller = new AbortController();
  setResult(null);
  const load=async()=>{
   try {
    const {data} = await axios.get(config.API_ENDPOINT+spec.url(accountID,userID,recordId,customerId),{signal:controller.signal});
    const row=spec.pick(data);
    if((data.status && data.status!==200) || !row || Number(row[spec.key])!==Number(recordId)) throw new Error(data.message || 'Record not found. It may have been removed or is outside your account.');
    let profile, references={};
    if(row.customer_id){
      const {data:client}=await axios.get(`${config.API_ENDPOINT}/customer/lookup/${accountID}/${userID}`,{signal:controller.signal,params:{customerId:row.customer_id}});
      references.customers=client.customers || [];
    }
    const jobId=row.customer_job_id;
    if(jobId && kind!=='job'){
      const {data:job}=await axios.get(`${config.API_ENDPOINT}/jobs/getSingleJob/${jobId}/${accountID}/${userID}`,{signal:controller.signal});
      references.jobs=job.activeJobData?.activeJobs || [];
    }
    if(kind==='job')references.jobs=[row];
    if(row.retainer_id && kind!=='retainer'){const {data:retainer}=await axios.get(`${config.API_ENDPOINT}/retainers/getSingleRetainer/${row.retainer_id}/${accountID}/${userID}`,{signal:controller.signal});references.retainers=retainer.activeRetainerData?.activeRetainer || [];}

    if(kind==='payment'){
      const {data:invoices}=await axios.get(`${config.API_ENDPOINT}/customer/activeCustomers/customerByID/${accountID}/${userID}/${row.customer_id}`,{signal:controller.signal,params:{section:'invoices',...(row.billing_entity_id?{entityId:row.billing_entity_id}:{})}});
      if(invoices.status && invoices.status!==200)throw new Error(invoices.message || 'Unable to load invoice choices.');
      profile={...invoices,customerJobData:{customerJobs:references.jobs || []},customerRetainerData:{customerRetainers:references.retainers || []}};
    }
    if(!controller.signal.aborted)setResult({key:requestKey,row,profile,references});
   } catch(e) { if(!controller.signal.aborted)setResult({key:requestKey,error:e.response?.data?.message || e.message || 'Unable to load this record. Try again.'}); }
  };
  load();return()=>controller.abort();
 },[valid,permitted,spec,accountID,userID,recordId,customerId,kind,requestKey,retry]);
 const reversalNotice = 'Reversing a payment (NSF) requires an admin.';
 if(!permitted)return <AccessDeniedNotice accessLevel={loggedInUser.accessLevel}>{deniedNotice(kind, action)}</AccessDeniedNotice>;
 if(!valid)return <SelectionRecovery/>;
 const header = <PageHeader title={`${spec.title} #${recordId}`}/>;
 if(!result || result.key!==requestKey)return <Stack spacing={2}>{header}<SectionSkeleton label='Loading record'/></Stack>;
 if(result.error)return <Stack spacing={2}><Alert severity='error'>{result.error}</Alert><Button onClick={()=>setRetry(x=>x+1)}>Try again</Button><Button component={Link} to={spec.base}>Back to list</Button></Stack>;
 if(kind==='payment' && result.row.receipt_id && !historicalView)return <Navigate replace to={`/payments/receipts/${result.row.receipt_id}`}/>;
 const base=`${spec.base}/${kind==='transaction'?customerId+'/':''}${recordId}`;
 const locked = kind==='transaction' && (result.row.sent_locked || result.row.recurring_plan_id);
 // A sent record keeps only its View tab; the tabs that would change it are hidden.
 const menuOptions=Object.keys(actionLabels).filter(a=>spec[a] && (a!=='reverse' || canOpenPage(loggedInUser,'admin')) && (a==='view' || !result.row.sent_locked)).map(a=>({value:a,display:a==='reverse'?'Reverse payment (NSF)':`${actionLabels[a]} ${spec.label}`,route:`${base}/${a}`}));
 const Form=locked ? DeleteTimeOrCharge : spec[action];
 const references=result.references||{};
 const recordData=deriveViews({...customerData,
   customersList:{activeCustomerData:{...customerData?.customersList?.activeCustomerData,scope:'record',activeCustomers:[...(references.customers||[]),...(customerData?.customersList?.activeCustomerData?.activeCustomers||[]).filter(c=>!references.customers?.some(r=>r.customer_id===c.customer_id))]}},
   accountJobsList:{activeJobData:{activeJobs:references.jobs||[]}},
   accountRetainersList:{activeRetainerData:{activeRetainers:[...(references.retainers||[]),...(customerData?.accountRetainersList?.activeRetainerData?.activeRetainers||[]).filter(r=>!references.retainers?.some(t=>t.retainer_id===r.retainer_id))]}}
 });
 return <Stack spacing={2}>
  {header}
  {historicalView && result.row.receipt_id
    ? <Link to={`/payments/receipts/${result.row.receipt_id}`}>Back to receipt #{result.row.receipt_id}</Link>
    : !locked && <PageNavigationHeader menuOptions={menuOptions}/>}
  {kind === 'payment' && !canOpenPage(loggedInUser, 'admin') && <Typography>{reversalNotice}</Typography>}
  <Suspense fallback={<RouteLoading/>}><Form readOnly={action === 'view'} key={`${requestKey}:${action}`} {...{customerData:recordData,setCustomerData,[spec.prop]:result.row,customerProfileData:result.profile}}/></Suspense></Stack>;
}
