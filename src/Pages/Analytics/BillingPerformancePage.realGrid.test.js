import React from 'react';
import {render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {context} from '../../App';
import BillingPerformancePage from './BillingPerformancePage';
import {fetchBillingPerformance} from '../../Services/ApiCalls/AnalyticsCalls';
jest.mock('../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../Services/ApiCalls/AnalyticsCalls',()=>({fetchBillingPerformance:jest.fn(),downloadBillingPerformance:jest.fn()}));
jest.mock('./useExcludedCustomers',()=>{const state={ready:true,excludedIds:[],filter:null};return()=>state;});
jest.mock('../../Components/BillingEntities/EntityPicker',()=>()=>null);
const NOTE='Search, filter and sort apply to the rows on this page only.';
const pageOf=total=>({page:1,limit:50,totalItems:total});
const report=()=>({version:2,period:{start:'2026-01-01',end:'2026-09-26',asOf:'2026-09-26',recordedThrough:'2026-09-26T17:00:00Z',entityId:null},totals:{work_entered_value:300,wip:100,net_billed:160,collected:120,margin:100,cost_status:'estimated',estimated_cost_count:1,unknown_cost_count:0,entries:2,issued_statements:1},definitions:{},byEntity:[],unattributed_legacy_work:{value:0,hours:0},
 cohorts:[{invoice_id:1}],attribution:[{invoice_id:1}],work:[{work_id:1}],events:[{event_id:1}],
 pagination:{cohorts:pageOf(120),attribution:pageOf(75),work:pageOf(500),events:pageOf(60)}});

it('shows the current-page caption once per server-paged section with the real grid',async()=>{
 fetchBillingPerformance.mockResolvedValue({billingPerformance:report()});
 render(<MemoryRouter><context.Provider value={{loggedInUser:{accountID:9001,userID:90013}}}><BillingPerformancePage/></context.Provider></MemoryRouter>);
 await screen.findByText('Cost basis: estimated');
 expect(await screen.findAllByText(NOTE)).toHaveLength(4);
 const names=['Issued cohorts','Worked for and billed by','Work and cost details','Events'];
 const captions=screen.getAllByText(NOTE);
 const after=(a,b)=>Boolean(a.compareDocumentPosition(b)&Node.DOCUMENT_POSITION_FOLLOWING);
 names.forEach((name,i)=>{
  const heading=screen.getByRole('heading',{name});
  const next=names[i+1]?screen.getByRole('heading',{name:names[i+1]}):null;
  const inSection=captions.filter(c=>after(heading,c)&&(!next||after(c,next)));
  expect(inSection).toHaveLength(1);
 });
});
