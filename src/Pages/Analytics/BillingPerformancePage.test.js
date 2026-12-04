import React from 'react';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import {context} from '../../App';
import BillingPerformancePage from './BillingPerformancePage';
import getDynamicColumnWidths from '../../Components/DataGrids/DynamicColumnSizing';
import {fetchBillingPerformance,downloadBillingPerformance} from '../../Services/ApiCalls/AnalyticsCalls';
jest.mock('../../App',()=>({context:require('react').createContext({})}));
jest.mock('../../Services/ApiCalls/AnalyticsCalls',()=>({fetchBillingPerformance:jest.fn(),downloadBillingPerformance:jest.fn()}));
jest.mock('./useExcludedCustomers',()=>{const state={ready:true,excludedIds:[],filter:null};return()=>state;});
jest.mock('../../Components/BillingEntities/EntityPicker',()=>({value,onChange})=><select aria-label='Billing business' value={value || ''} onChange={e=>onChange(Number(e.target.value)||null)}><option value=''>All businesses</option><option value='2'>Advisory</option></select>);
let mockGridColumns=[];
jest.mock('../../Components/DataGrids/PaginationGrid',()=>({tableData})=>{mockGridColumns.push(tableData.columns);return <div>{JSON.stringify(tableData.rows)}</div>;});
const data=()=>({version:2,period:{start:'2026-01-01',end:'2026-09-26',asOf:'2026-09-26',recordedThrough:'2026-09-26T17:00:00Z',entityId:null},totals:{work_entered_value:300,wip:100,net_billed:160,collected:120,margin:100,cost_status:'estimated',estimated_cost_count:1,unknown_cost_count:0,entries:2,issued_statements:1},definitions:{},byEntity:[],cohorts:[],attribution:[],work:[],unattributed_legacy_work:{value:0,hours:0}});
const mount=()=>render(<context.Provider value={{loggedInUser:{accountID:9001,userID:90013}}}><BillingPerformancePage/></context.Provider>);
beforeEach(()=>{jest.clearAllMocks();fetchBillingPerformance.mockResolvedValue({billingPerformance:data()});downloadBillingPerformance.mockResolvedValue();});
it('clearly separates work, WIP, issued revenue and applied receipts with estimated labels',async()=>{mount();expect(await screen.findByText('Cost basis: estimated')).toBeInTheDocument();for(const label of ['Work entered','Unbilled WIP','Net billed','Applied receipts','Cohort margin'])expect(screen.getByText(label)).toBeInTheDocument();expect(screen.getByText('$160.00')).toBeInTheDocument();});
it('sends selected entity and exports the displayed knowledge cutoff',async()=>{
 mount();
 await screen.findByText('Cost basis: estimated');
 fireEvent.change(screen.getByLabelText('Billing business'),{target:{value:'2'}});
 expect(screen.getByRole('progressbar',{name:'Refreshing billing performance'})).toBeVisible();
 expect(screen.getByText('$160.00')).toBeVisible();
 await waitFor(()=>expect(fetchBillingPerformance).toHaveBeenLastCalledWith(9001,90013,expect.objectContaining({entityId:2})));
 await waitFor(()=>expect(screen.getByRole('button',{name:'CSV',exact:true})).toBeEnabled());
 fireEvent.click(screen.getByRole('button',{name:'CSV',exact:true}));
 await waitFor(()=>expect(downloadBillingPerformance).toHaveBeenCalledWith(9001,90013,expect.objectContaining({recordedThrough:'2026-09-26T17:00:00Z',format:'csv'})));
});
it('rejects an inverted date range and hides stale totals',async()=>{mount();await screen.findByText('Cost basis: estimated');fireEvent.change(screen.getByLabelText('Start date'),{target:{value:'2099-01-01'}});expect(await screen.findByText('Choose valid dates with start on or before end.')).toBeInTheDocument();expect(screen.queryByText('$160.00')).not.toBeInTheDocument();expect(screen.getByRole('button',{name:'CSV',exact:true})).toBeDisabled();});
it('shows errors and permits refresh after failure',async()=>{fetchBillingPerformance.mockRejectedValueOnce(Error('Report unavailable'));mount();expect(await screen.findByText('Report unavailable')).toBeInTheDocument();fireEvent.click(screen.getByRole('button',{name:'Refresh'}));expect(await screen.findByText('Cost basis: estimated')).toBeInTheDocument();});
it('shows unknown cost and empty periods without a misleading margin',async()=>{const r=data();r.totals={...r.totals,cost_status:'unknown',unknown_cost_count:1,margin:null,entries:0,issued_statements:0,gross_cash_received:0,collected:0,net_billed:0};fetchBillingPerformance.mockResolvedValue({billingPerformance:r});mount();expect(await screen.findByText(/Margin is unavailable/)).toBeInTheDocument();expect(screen.getByText('No activity in this period.')).toBeInTheDocument();});
it('keeps the result available when a download fails',async()=>{downloadBillingPerformance.mockRejectedValue(Error('Download failed'));mount();await screen.findByText('Cost basis: estimated');fireEvent.click(screen.getByRole('button',{name:'PDF',exact:true}));expect(await screen.findByText('Download failed')).toBeInTheDocument();expect(screen.getByText('$160.00')).toBeInTheDocument();});

it('does not label a period empty when its only activity is held work',async()=>{const r=data();r.totals={...r.totals,entries:0,issued_statements:0,gross_cash_received:0,collected:0,net_billed:0,held_work_hours:1,held_work_value:100};fetchBillingPerformance.mockResolvedValue({billingPerformance:r});mount();await screen.findByText('Cost basis: estimated');expect(screen.queryByText('No activity in this period.')).not.toBeInTheDocument();});

it('explains held receipt credit as of the As of date, not as applied receipts', async () => {
 const report = data();
 report.definitions.collected = 'Receipt-backed applications by effective date.';
 report.totals.held_receipt_credit = 75;
 fetchBillingPerformance.mockResolvedValue({billingPerformance: report});
 mount();
 const tile = await screen.findByRole('group', {name: 'Held receipt credit'});
 expect(tile).toHaveTextContent('$75.00');
 fireEvent.mouseOver(tile);
 const tip = await screen.findByRole('tooltip');
 expect(tip).toHaveTextContent('Unused receipt money still held as client credit as of the As of date, regardless of the start date.');
 expect(tip).not.toHaveTextContent(report.definitions.collected);
 fireEvent.mouseLeave(tile);
 await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
 fireEvent.mouseOver(screen.getByRole('group', {name: 'Applied receipts'}));
 expect(await screen.findByRole('tooltip')).toHaveTextContent(report.definitions.collected);
});

it('builds money columns that sort numerically from text amounts and export the raw decimal',async()=>{
 mockGridColumns=[];
 mount();
 await screen.findByText('Cost basis: estimated');
 const net=mockGridColumns.flat().find(c=>c.field==='net_billed');
 expect(net).toEqual(expect.objectContaining({headerName:'Net billed',width:140,type:'number'}));
 expect(net.sortComparator('250.00','1200.00')).toBeLessThan(0);
 expect(net.sortComparator('1200.00','250.00')).toBeGreaterThan(0);
 expect(net.valueFormatter({value:'1200.50'})).toBe('1200.50');
});

it('sizes a populated money column from the raw value, as before',async()=>{
 mockGridColumns=[];
 mount();
 await screen.findByText('Cost basis: estimated');
 const net=mockGridColumns.flat().find(c=>c.field==='net_billed');
 const spy=jest.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({measureText:text=>({width:String(text).length*7})});
 try{
  const rows=[{net_billed:'1234567.89'}];
  const [sized]=getDynamicColumnWidths(rows,[net]);
  const [original]=getDynamicColumnWidths(rows,[{field:'net_billed',headerName:'Net billed',width:140}]);
  expect(net.measureValue).toBeUndefined();
  expect(sized.width).toBe(original.width);
 }finally{spy.mockRestore();}
});

it('shows an unknown amount as — in a money cell, like the summary does',async()=>{
 mockGridColumns=[];
 mount();
 await screen.findByText('Cost basis: estimated');
 const labor=mockGridColumns.flat().find(c=>c.field==='labor_cost');
 expect(labor.renderCell({value:null})).toBe('—');
 expect(labor.renderCell({value:'1200.5'})).toBe('$1,200.50');
});

it('finds an unknown labor cost by searching —, and keeps numeric sort and raw export',async()=>{
 mockGridColumns=[];
 mount();
 await screen.findByText('Cost basis: estimated');
 const labor=mockGridColumns.flat().find(c=>c.field==='labor_cost');
 const matches=(term,value)=>{const fn=labor.getApplyQuickFilterFn(term);return fn({value});};
 expect(matches('—',null)).toBe(true);
 expect(matches('—',undefined)).toBe(true);
 expect(matches('—','1200.50')).toBe(false);
 expect(matches('1200.5','1200.50')).toBe(true);
 expect(matches('$1,200','1200.50')).toBe(true);
 expect(labor.getApplyQuickFilterFn('')).toBeNull();
 expect(labor.sortComparator('250.00','1200.00')).toBeLessThan(0);
 expect(labor.valueFormatter({value:'1200.50'})).toBe('1200.50');
});

it('shows the billing definition on the formatted tile and itemizes reconciliation', async () => {
 const report = data();
 report.definitions.billed = 'Net issued for the statement cohort.';
 report.totals.gross_billed = 180;
 fetchBillingPerformance.mockResolvedValue({billingPerformance: report});
 mount();
 expect(screen.getByRole('heading', {level: 1, name: 'Billing performance'})).toBeVisible();
 const tile = await screen.findByRole('group', {name: 'Net billed'});
 expect(tile).toHaveTextContent('$160.00');
 fireEvent.mouseOver(tile);
 expect(await screen.findByRole('tooltip')).toHaveTextContent(report.definitions.billed);
 expect(screen.getByRole('definition', {name: 'Gross issued'})).toHaveTextContent('$180.00');
});

it('shows Not applicable only for charges without staff in the work detail', async () => {
 const report = data();
 report.work = [
  {work_id:1,transaction_type:'Charge',employee:'Unknown staff'},
  {work_id:2,transaction_type:'Time',employee:'Unknown staff'},
  {work_id:3,transaction_type:'Charge',employee:'Pat'}
 ];
 fetchBillingPerformance.mockResolvedValue({billingPerformance:report});
 mount();
 const rows = JSON.parse((await screen.findByText(/"work_id":1/)).textContent);
 expect(rows.map(row => row.employee)).toEqual(['Not applicable','Unknown staff','Pat']);
});
