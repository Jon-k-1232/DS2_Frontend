import {useContext,useEffect,useRef,useState} from 'react';
import axios from 'axios';
import {context} from '../../App';
import config from '../../config';
import {gridFor} from '../../Services/listViews';
const PAGE_SIZE=100;
const initial={rows:[],total:0,page:0,stalled:false,loading:true,loadingMore:false,error:''};
// Appends the jobs not listed yet, once each, including repeats within one page.
const withNewJobs=(rows,incoming)=>{
 const jobs=new Map(rows.map(r=>[r.customer_job_id,r]));
 incoming.forEach(r=>{if(!jobs.has(r.customer_job_id))jobs.set(r.customer_job_id,r);});
 return [...jobs.values()];
};
export default function useJobDependencies(kind,id){
 const {accountID,userID}=useContext(context).loggedInUser;
 const [state,setState]=useState(initial);
 const request=useRef(null);
 const read=async(page,signal)=>{
  const {data}=await axios.get(`${config.API_ENDPOINT}/jobs/getJobs/${accountID}/${userID}`,{signal,params:{[kind]:id,page,limit:PAGE_SIZE}});
  return data.accountJobsList.activeJobData;
 };
 useEffect(()=>{if(!id)return;const controller=new AbortController();request.current={controller,busy:false};setState(initial);
  read(1,controller.signal).then(block=>{
   if(controller.signal.aborted)return;
   const rows=withNewJobs([],block.activeJobs),total=block.pagination.totalItems;
   // An empty first page short of its total is not counted as read, so Retry asks for it again.
   const stalled=!rows.length && total>0;
   setState({...initial,rows,total,page:stalled?0:1,stalled,loading:false});
  }).catch(()=>{if(!controller.signal.aborted)setState({...initial,loading:false,error:'Unable to load linked jobs. All links will still be checked before deletion.'});});
  return()=>controller.abort();
 // `read` changes only with these values.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[accountID,userID,kind,id]);
 // A failed page, or one that adds nothing, keeps the rows already shown and can be
 // requested again.
 const loadMore=async()=>{
  const current=request.current;
  if(!current || current.busy)return;
  current.busy=true;setState(s=>({...s,loadingMore:true,error:''}));
  try{
   const block=await read(state.page+1,current.controller.signal);
   if(current.controller.signal.aborted)return;
   setState(s=>{
    const rows=withNewJobs(s.rows,block.activeJobs);
    const grew=rows.length>s.rows.length;
    // A page that reports no total leaves the known one in force.
    return {...s,rows,total:block.pagination?.totalItems ?? s.total,page:grew?s.page+1:s.page,stalled:!grew,loadingMore:false};
   });
  }catch(e){if(!current.controller.signal.aborted)setState(s=>({...s,loadingMore:false,error:'Unable to load more linked jobs. Try again.'}));}
  finally{current.busy=false;}
 };
 return {...state,hasMore:state.rows.length<state.total,loadMore,grid:gridFor(state.rows)};
}
