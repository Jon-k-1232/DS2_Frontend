import {useState} from 'react';
import {fetchCustomerProfileInformation} from '../../Services/ApiCalls/FetchCalls';
import profileRows from '../../Services/profileRows';

const jobId=row=>Number(row.customer_job_id);
const isVersion=row=>row.parent_job_id!=null && Number(row.parent_job_id)!==jobId(row);

// Job families on one register page: each parent expands to its versions, newest
// first. A family opens at once with the versions on the page; the page may not
// hold them all, so expanding also reads the client's jobs.
// `page` is the register result; a new one collapses everything and drops old reads.
export default function useJobFamilies({page,accountID,userID,token,entityId}){
 const empty={page,open:{},versions:{},loading:{},errors:{}};
 const [stored,setStored]=useState(empty);
 const state=stored.page===page?stored:empty;
 // A user's action applies to the page on screen.
 const act=change=>setStored(current=>{const base=current.page===page?current:empty;return {...base,...change(base)};});
 // A reply for a page that has since been replaced is dropped.
 const settle=change=>setStored(current=>current.page===page?{...current,...change(current)}:current);

 const load=async parent=>{
  const id=jobId(parent);
  act(current=>({open:{...current.open,[id]:true},loading:{...current.loading,[id]:true},errors:{...current.errors,[id]:null}}));
  const data=parent.customer_id?await fetchCustomerProfileInformation(accountID,userID,parent.customer_id,token,entityId):null;
  const jobs=!data || (data.status && data.status!==200)?null:profileRows(data.customerJobData,'customerJobs');
  settle(current=>{
   const loading={...current.loading,[id]:false};
   if(!jobs)return {loading,errors:{...current.errors,[id]:`Unable to load the versions of job ${id}. ${data?.message || ''}`}};
   return {loading,versions:{...current.versions,[id]:jobs.filter(job=>Number(job.parent_job_id)===id && jobId(job)!==id)}};
  });
 };

 const toggle=parent=>{
  const id=jobId(parent);
  const open=!state.open[id];
  if(open && !state.versions[id] && !state.loading[id])load(parent);
  else act(current=>({open:{...current.open,[id]:open}}));
 };

 // Versions already on the page sit under their parent. A version whose parent is
 // on another page stays listed on its own.
 const rows=page.rows;
 const parents=new Set(rows.filter(row=>!isVersion(row)).map(jobId));
 const top=rows.filter(row=>!(isVersion(row) && parents.has(Number(row.parent_job_id))));
 const familyOf=id=>{
  const family=new Map((state.versions[id] || []).map(row=>[jobId(row),row]));
  rows.filter(row=>isVersion(row) && Number(row.parent_job_id)===id).forEach(row=>family.set(jobId(row),row));
  return [...family.values()].sort((a,b)=>jobId(b)-jobId(a));
 };
 const shown=new Set(top.map(jobId));
 const visibleRows=top.flatMap(row=>{
  const id=jobId(row);
  if(isVersion(row) || !state.open[id])return [row];
  const versions=familyOf(id).filter(version=>!shown.has(jobId(version)));
  versions.forEach(version=>shown.add(jobId(version)));
  return [row,...versions];
 });

 const describe=row=>{
  const id=jobId(row);
  return {isVersion:isVersion(row),open:Boolean(state.open[id]),loading:Boolean(state.loading[id]),empty:Boolean(state.versions[id]) && !familyOf(id).length};
 };

 const errors=top.filter(row=>!isVersion(row) && state.open[jobId(row)] && state.errors[jobId(row)])
  .map(row=>({id:jobId(row),message:state.errors[jobId(row)],retry:()=>load(row)}));

 return {rows:visibleRows,describe,toggle,errors};
}
