import React from 'react';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import {context} from '../../App';
import ClientRatesPage from './ClientRatesPage';
import TimeAllocationPage from './TimeAllocationPage';
import WipAgingPage from './WipAgingPage';
import JobBudgetsPage from './JobBudgetsPage';
import TaxSeasonCapacityPage from './TaxSeasonCapacityPage';
import * as api from '../../Services/ApiCalls/AnalyticsCalls';
jest.mock('../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../Services/ApiCalls/AnalyticsCalls',()=>Object.fromEntries(['fetchClientRates','fetchTimeAllocation','fetchWipAging','fetchJobBudgets','fetchTaxSeasonCapacity','downloadClientRatesCsv','downloadTimeAllocationCsv','downloadYearEndPacket','saveRateAgreement'].map(k=>[k,jest.fn()])));
jest.mock('./useExcludedCustomers',()=>{const value={ready:true,excludedIds:[],filter:null};return()=>value;});
jest.mock('../../Components/BillingEntities/EntityPicker',()=>({value,onChange,allowInactive})=><select aria-label='Billing business' value={value || ''} onChange={e=>onChange(Number(e.target.value)||null)}><option value=''>All businesses</option>{allowInactive && <option value='2'>Inactive advisory business</option>}</select>);
jest.mock('@mui/x-data-grid', () => ({
 ...jest.requireActual('@mui/x-data-grid'),
 DataGrid: ({rows, columns}) => <div>
  {columns.map(c => <span key={c.field}>{c.headerName}</span>)}
  {rows.map(row => <div key={row.id}>
   {columns.filter(c => c.renderCell).map(c => <div key={c.field}>{c.renderCell({row, value: row[c.field], tabIndex: 0})}</div>)}
  </div>)}
 </div>
}));
const cases=[
 ['rates',ClientRatesPage,'fetchClientRates',{clientRates:{clients:[],years:[],firm:{years:{}}}},/Rates and margins use issued/],
 ['time',TimeAllocationPage,'fetchTimeAllocation',{timeAllocation:{summary:{entries:0,total_hours:0,billable_hours:0,nonbillable_hours:0,work_entered_value:0,billed_amount:0},byWorkDescription:[],byCustomer:[],monthly:[],trackerByCategory:[]}},/Hours use service dates/],
 ['WIP',WipAgingPage,'fetchWipAging',{wipAging:[]},/WIP is billable work/],
 ['budgets',JobBudgetsPage,'fetchJobBudgets',{jobBudgets:[]},/Budget used means billable work/],
 ['capacity',TaxSeasonCapacityPage,'fetchTaxSeasonCapacity',{taxSeasonCapacity:{current:[{user_id:9,employee:'Former staff',is_active:false,week:3,hours:2}],prior:[]}},/Capacity includes actual service hours/]
];
const mount=Page=>render(<MemoryRouter><context.Provider value={{loggedInUser:{accountID:9001,userID:90013}}}><Page/></context.Provider></MemoryRouter>);
beforeEach(()=>{jest.clearAllMocks();for(const [, ,fn,data] of cases)api[fn].mockResolvedValue(data);});
for(const [name,Page,fn,,label] of cases){
 it(`${name} explains its measure and supports all or inactive businesses`,async()=>{mount(Page);expect(screen.getByText(label)).toBeInTheDocument();await waitFor(()=>expect(api[fn]).toHaveBeenCalled());fireEvent.change(screen.getByLabelText('Billing business'),{target:{value:'2'}});await waitFor(()=>expect(api[fn]).toHaveBeenLastCalledWith(9001,90013,expect.objectContaining({entityId:2})));fireEvent.change(screen.getByLabelText('Billing business'),{target:{value:''}});await waitFor(()=>expect(api[fn]).toHaveBeenLastCalledWith(9001,90013,expect.objectContaining({entityId:null})));});
 it(`${name} displays a server refusal instead of old results`,async()=>{api[fn].mockRejectedValueOnce(Error('Business unavailable'));mount(Page);expect(await screen.findByText('Business unavailable')).toBeInTheDocument();});
}
it('capacity retains inactive staff and their hours',async()=>{mount(TaxSeasonCapacityPage);expect(await screen.findByText('Former staff (#9) — inactive')).toBeInTheDocument();});
for(const [name,Page,fn] of cases.filter(([n])=>['WIP','budgets'].includes(n)))it(`${name} supplies service and knowledge cutoffs`,async()=>{mount(Page);await waitFor(()=>expect(api[fn]).toHaveBeenCalled());fireEvent.change(screen.getByLabelText('As of'),{target:{value:'2025-12-31'}});fireEvent.click(screen.getByRole('button',{name:'Advanced: reproduce an earlier report'}));fireEvent.change(screen.getByLabelText('Include records saved through'),{target:{value:'2026-01-31T00:00:00Z'}});await waitFor(()=>expect(api[fn]).toHaveBeenLastCalledWith(9001,90013,expect.objectContaining({asOf:'2025-12-31',recordedThrough:'2026-01-31T00:00:00Z'})));});

for(const [name,Page] of cases.filter(([n])=>['WIP','budgets'].includes(n)))it(`${name} keeps technical cutoff under clear advanced help`,async()=>{mount(Page);expect(screen.getByRole('button',{name:'Advanced: reproduce an earlier report'})).toHaveAttribute('aria-expanded','false');fireEvent.click(screen.getByRole('button',{name:'Advanced: reproduce an earlier report'}));expect(screen.getByLabelText('Include records saved through')).toBeVisible();});

it('shows WIP aging for the filtered clients and explains the oldest bucket', async () => {
 api.fetchWipAging.mockResolvedValue({wipAging: [{
  customer_id: 1, display_name: 'Acme', is_active: true, unbilled_amount: 1250.5, bucket_over_90: 45, oldest_date: '2025-01-03'
 }]});
 mount(WipAgingPage);
 expect(screen.getByRole('heading', {level: 1, name: 'WIP / unbilled aging'})).toBeVisible();
 expect(await screen.findByRole('group', {name: 'Total unbilled'})).toHaveTextContent('$1,250.50');
 expect(screen.getByText('Jan 3, 2025')).toBeVisible();
 const tile = screen.getByRole('group', {name: 'Over 90 Days'});
 expect(tile).toHaveTextContent('$45.00');
 fireEvent.mouseOver(tile);
 expect(await screen.findByRole('tooltip')).toHaveTextContent('Unbilled value aged more than 90 days');
});

it('shows the agreed job budget and explains the remaining amount', async () => {
 api.fetchJobBudgets.mockResolvedValue({jobBudgets: [{
  customer_job_id: 1, customer_name: 'Acme', job_description: 'Return', budget: 2500, actual: 1249.5, remaining: 1250.5
 }]});
 mount(JobBudgetsPage);
 expect(screen.getByRole('heading', {level: 1, name: 'Job budgets'})).toBeVisible();
 expect(await screen.findByRole('group', {name: 'Total budget'})).toHaveTextContent('$2,500.00');
 fireEvent.mouseOver(screen.getByText('$1,250.50'));
 expect(await screen.findByRole('tooltip')).toHaveTextContent('Budget − actual billable work entered.');
});
