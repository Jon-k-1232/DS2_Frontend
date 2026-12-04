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
let mockGridProps=[];
jest.mock('../../Components/DataGrids/PaginationGrid',()=>function MockGrid(props){const {tableData}=props;const [clientPage,setClientPage]=require('react').useState(0);mockGridColumns.push(tableData.columns);mockGridProps.push(props);const shown=props.useClientPagination && props.pageSize?tableData.rows.slice(clientPage*props.pageSize,(clientPage+1)*props.pageSize):tableData.rows;return <div>{props.useClientPagination && props.pageSize && <button onClick={()=>setClientPage(p=>p+1)}>Local next {props.title}</button>}<span data-testid={`rows-${props.title}`}>{JSON.stringify(shown)}</span>{props.onPaginationModelChange && <><button onClick={()=>props.onPaginationModelChange({page:props.paginationModel.page+1,pageSize:props.paginationModel.pageSize})}>Next {props.title}</button><button onClick={()=>props.onPaginationModelChange({page:props.paginationModel.page,pageSize:100})}>Size {props.title}</button></>}</div>;});
const lastGrid=title=>mockGridProps.filter(p=>p.title===title).slice(-1)[0];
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

const pageOf=(section,totalItems)=>({page:1,limit:50,totalItems,totalPages:Math.ceil(totalItems/50)});
const pagedData=()=>({...data(),cohorts:[{invoice_id:1}],attribution:[{invoice_id:1}],work:[{work_id:1}],events:[],pagination:{cohorts:pageOf('cohorts',120),attribution:pageOf('attribution',75),work:pageOf('work',500),events:pageOf('events',3)}});

it('shows tiles from full-period totals, not from the rows on the page',async()=>{
 fetchBillingPerformance.mockResolvedValue({billingPerformance:pagedData()});
 mount();
 expect(await screen.findByText('$160.00')).toBeInTheDocument();
 expect(screen.getByText('$300.00')).toBeInTheDocument();
});

const GRIDS=['Issued cohorts','Worked for and billed by','Work and cost details','Events'];

it('sizes all four detail grids from their own pagination totals',async()=>{
 mockGridProps=[];
 fetchBillingPerformance.mockResolvedValue({billingPerformance:pagedData()});
 mount();
 await screen.findByText('Cost basis: estimated');
 expect(GRIDS.map(t=>lastGrid(t).tableData.totalCount)).toEqual([120,75,500,3]);
 expect(fetchBillingPerformance).toHaveBeenCalledWith(9001,90013,expect.objectContaining({page:1,limit:50}));
});

it('shows the events rows and pages them',async()=>{
 const r=pagedData();
 const event={event_id:7,event_date:'2026-09-25',event_type:'receipt',customer:'Acme',invoice_number:'INV-7',amount:'1200.50',description:'Check 1042'};
 r.events=[event];
 fetchBillingPerformance.mockResolvedValue({billingPerformance:r});
 mount();
 await screen.findByText('Cost basis: estimated');
 const grid=lastGrid('Events');
 expect(grid.tableData.rows).toEqual([event]);
 expect(screen.getByRole('heading',{name:'Events'})).toBeInTheDocument();
 // The columns read the backend event's own fields, and the row identifier is its event_id.
 const col=field=>grid.tableData.columns.find(c=>c.field===field);
 expect(grid.tableData.columns.map(c=>c.field)).toEqual(expect.arrayContaining(['event_date','event_type','amount']));
 expect(event[col('event_date').field]).toBe('2026-09-25');
 expect(event[col('event_type').field]).toBe('receipt');
 expect(col('amount').renderCell({value:event.amount})).toBe('$1,200.50');
 expect(grid.getRowId(event)).toBe(7);
});

it('pages legacy rows locally when the response has no pagination metadata',async()=>{
 const r=data();
 r.events=Array.from({length:75},(_,i)=>({event_id:i+1}));
 fetchBillingPerformance.mockResolvedValue({billingPerformance:r});
 mount();
 await screen.findByText('Cost basis: estimated');
 const grid=lastGrid('Events');
 expect(grid.useClientPagination).toBe(true);
 expect(grid.onPaginationModelChange).toBeUndefined();
 expect(JSON.parse(screen.getByTestId('rows-Events').textContent)).toHaveLength(50);
 const calls=fetchBillingPerformance.mock.calls.length;
 fireEvent.click(screen.getByText('Local next Events'));
 const rows=JSON.parse(screen.getByTestId('rows-Events').textContent);
 expect(rows.map(e=>e.event_id)).toEqual(Array.from({length:25},(_,i)=>i+51));
 expect(fetchBillingPerformance.mock.calls.length).toBe(calls);
});

describe('empty state',()=>{
 const quiet=eventsTotal=>{
  const r=pagedData();
  r.totals={...r.totals,entries:0,issued_statements:0,gross_cash_received:0,collected:0,net_billed:0};
  r.cohorts=[];r.attribution=[];r.work=[];r.events=[];
  r.pagination={cohorts:pageOf('cohorts',0),attribution:pageOf('attribution',0),work:pageOf('work',0),events:pageOf('events',eventsTotal)};
  return r;
 };
 it('is not shown while only pagination.events has items',async()=>{
  fetchBillingPerformance.mockResolvedValue({billingPerformance:quiet(3)});
  mount();
  await screen.findByText('Cost basis: estimated');
  expect(screen.queryByText('No activity in this period.')).not.toBeInTheDocument();
 });
 it('is not shown when events have rows but the report has no pagination metadata',async()=>{
  const r=quiet(0);
  delete r.pagination;
  r.events=[{event_id:7,event_type:'receipt'}];
  fetchBillingPerformance.mockResolvedValue({billingPerformance:r});
  mount();
  await screen.findByText('Cost basis: estimated');
  expect(screen.queryByText('No activity in this period.')).not.toBeInTheDocument();
 });
 it('appears once pagination.events is also zero',async()=>{
  fetchBillingPerformance.mockResolvedValue({billingPerformance:quiet(0)});
  mount();
  expect(await screen.findByText('No activity in this period.')).toBeInTheDocument();
 });
});

it('refetches the next page with the first response recordedThrough',async()=>{
 fetchBillingPerformance.mockResolvedValueOnce({billingPerformance:pagedData()});
 const second=pagedData();
 second.period.recordedThrough='2026-09-27T09:00:00Z';
 fetchBillingPerformance.mockResolvedValue({billingPerformance:second});
 mount();
 await screen.findByText('Cost basis: estimated');
 expect(fetchBillingPerformance.mock.calls[0][2].recordedThrough).toBeUndefined();
 fireEvent.click(screen.getByRole('button',{name:'Next Work and cost details'}));
 await waitFor(()=>expect(fetchBillingPerformance).toHaveBeenCalledTimes(2));
 expect(fetchBillingPerformance).toHaveBeenLastCalledWith(9001,90013,expect.objectContaining({page:2,limit:50,recordedThrough:'2026-09-26T17:00:00Z'}));
 await waitFor(()=>expect(lastGrid('Work and cost details').paginationModel.page).toBe(1));
 fireEvent.click(screen.getByRole('button',{name:'Next Work and cost details'}));
 await waitFor(()=>expect(fetchBillingPerformance).toHaveBeenCalledTimes(3));
 expect(fetchBillingPerformance).toHaveBeenLastCalledWith(9001,90013,expect.objectContaining({page:3,recordedThrough:'2026-09-26T17:00:00Z'}));
});

it('pages and resizes each grid without moving the others',async()=>{
 mockGridProps=[];
 fetchBillingPerformance.mockResolvedValueOnce({billingPerformance:pagedData()});
 // Each successive request returns its own rows, so an earlier response cannot satisfy a later assertion.
 fetchBillingPerformance.mockImplementation(async(a,u,{page,limit})=>{const r=pagedData();r.work=[{work_id:50+page}];r.cohorts=[{invoice_id:99}];r.attribution=[{invoice_id:98}];return {billingPerformance:r};});
 mount();
 await screen.findByText('Cost basis: estimated');
 fireEvent.click(screen.getByRole('button',{name:'Next Work and cost details'}));
 await waitFor(()=>expect(lastGrid('Work and cost details').tableData.rows).toEqual([{work_id:52}]));
 expect(lastGrid('Work and cost details').paginationModel.page).toBe(1);
 fireEvent.click(screen.getByRole('button',{name:'Next Work and cost details'}));
 await waitFor(()=>expect(lastGrid('Work and cost details').tableData.rows).toEqual([{work_id:53}]));
 expect(lastGrid('Work and cost details').paginationModel.page).toBe(2);
 for(const title of ['Issued cohorts','Worked for and billed by','Events'])expect(lastGrid(title).paginationModel).toEqual({page:0,pageSize:50});
 expect(lastGrid('Worked for and billed by').tableData.rows).toEqual([{invoice_id:1}]);
 expect(lastGrid('Worked for and billed by').tableData.totalCount).toBe(75);
 fireEvent.click(screen.getByRole('button',{name:'Size Issued cohorts'}));
 await waitFor(()=>expect(lastGrid('Issued cohorts').tableData.rows).toEqual([{invoice_id:99}]));
 expect(lastGrid('Issued cohorts').paginationModel).toEqual({page:0,pageSize:100});
 expect(fetchBillingPerformance).toHaveBeenLastCalledWith(9001,90013,expect.objectContaining({page:1,limit:100,recordedThrough:'2026-09-26T17:00:00Z'}));
 expect(lastGrid('Work and cost details').paginationModel).toEqual({page:2,pageSize:50});
 expect(lastGrid('Work and cost details').tableData.rows).toEqual([{work_id:53}]);
 expect(lastGrid('Worked for and billed by').tableData.rows).toEqual([{invoice_id:1}]);
});

it('refuses paging while a filter change is loading, then pages with the new filters and cutoff',async()=>{
 mockGridProps=[];
 fetchBillingPerformance.mockResolvedValueOnce({billingPerformance:pagedData()});
 let release;
 const fresh=pagedData();
 fresh.period.recordedThrough='2026-10-01T08:00:00Z';
 fresh.work=[{work_id:700}];
 fetchBillingPerformance.mockImplementationOnce(()=>new Promise(resolve=>{release=()=>resolve({billingPerformance:fresh});}));
 mount();
 await screen.findByText('Cost basis: estimated');
 fireEvent.change(screen.getByLabelText('Billing business'),{target:{value:'2'}});
 await waitFor(()=>expect(fetchBillingPerformance).toHaveBeenCalledTimes(2));
 // Paging now would pair entity 2 with the old report's cutoff.
 fireEvent.click(screen.getByRole('button',{name:'Next Work and cost details'}));
 expect(fetchBillingPerformance).toHaveBeenCalledTimes(2);
 expect(lastGrid('Work and cost details').paginationModel.page).toBe(0);
 fetchBillingPerformance.mockResolvedValue({billingPerformance:{...fresh,work:[{work_id:701}]}});
 release();
 await waitFor(()=>expect(lastGrid('Work and cost details').tableData.rows).toEqual([{work_id:700}]));
 await waitFor(()=>expect(screen.queryByRole('progressbar')).not.toBeInTheDocument());
 fireEvent.click(screen.getByRole('button',{name:'Next Work and cost details'}));
 await waitFor(()=>expect(lastGrid('Work and cost details').tableData.rows).toEqual([{work_id:701}]));
 expect(fetchBillingPerformance).toHaveBeenLastCalledWith(9001,90013,expect.objectContaining({entityId:2,page:2,recordedThrough:'2026-10-01T08:00:00Z'}));
});

it('restores the last loaded page when the latest of overlapping requests fails',async()=>{
 mockGridProps=[];
 fetchBillingPerformance.mockResolvedValueOnce({billingPerformance:pagedData()});
 let releaseTwo,failThree;
 fetchBillingPerformance.mockImplementationOnce(()=>new Promise(resolve=>{releaseTwo=()=>resolve({billingPerformance:{...pagedData(),work:[{work_id:52}]}});}));
 fetchBillingPerformance.mockImplementationOnce(()=>new Promise((resolve,reject)=>{failThree=()=>reject(Error('Page 3 unavailable'));}));
 mount();
 await screen.findByText('Cost basis: estimated');
 fireEvent.click(screen.getByRole('button',{name:'Next Work and cost details'}));
 await waitFor(()=>expect(lastGrid('Work and cost details').paginationModel.page).toBe(1));
 fireEvent.click(screen.getByRole('button',{name:'Next Work and cost details'}));
 await waitFor(()=>expect(fetchBillingPerformance).toHaveBeenCalledTimes(3));
 releaseTwo();
 failThree();
 expect(await screen.findByText('Page 3 unavailable')).toBeInTheDocument();
 await waitFor(()=>expect(lastGrid('Work and cost details').loading).toBe(false));
 // Page 2 was superseded and discarded, so the rows on screen are still page 1's.
 expect(lastGrid('Work and cost details').paginationModel).toEqual({page:0,pageSize:50});
 expect(lastGrid('Work and cost details').tableData.rows).toEqual([{work_id:1}]);
});

it('clears a section paging error once its retry succeeds',async()=>{
 fetchBillingPerformance.mockResolvedValueOnce({billingPerformance:pagedData()});
 fetchBillingPerformance.mockRejectedValueOnce(Error('Page 2 unavailable'));
 mount();
 await screen.findByText('Cost basis: estimated');
 fireEvent.click(screen.getByRole('button',{name:'Next Work and cost details'}));
 expect(await screen.findByText('Page 2 unavailable')).toBeInTheDocument();
 fetchBillingPerformance.mockResolvedValue({billingPerformance:pagedData()});
 fireEvent.click(screen.getByRole('button',{name:'Next Work and cost details'}));
 await waitFor(()=>expect(screen.queryByText('Page 2 unavailable')).not.toBeInTheDocument());
 await waitFor(()=>expect(lastGrid('Work and cost details').paginationModel.page).toBe(1));
});

it('sends the history filter on the first request, then the cutoff the server returned',async()=>{
 const first=pagedData();
 first.period.recordedThrough='2026-09-26T17:00:05Z';
 fetchBillingPerformance.mockResolvedValue({billingPerformance:first});
 mount();
 await screen.findByText('Cost basis: estimated');
 fetchBillingPerformance.mockClear();
 fireEvent.change(screen.getByLabelText('Include records saved through'),{target:{value:'2026-09-26T17:00:00Z'}});
 await waitFor(()=>expect(fetchBillingPerformance).toHaveBeenCalledTimes(1));
 expect(fetchBillingPerformance).toHaveBeenLastCalledWith(9001,90013,expect.objectContaining({page:1,recordedThrough:'2026-09-26T17:00:00Z'}));
 await waitFor(()=>expect(screen.queryByRole('progressbar')).not.toBeInTheDocument());
 fireEvent.click(screen.getByRole('button',{name:'Next Events'}));
 await waitFor(()=>expect(fetchBillingPerformance).toHaveBeenCalledTimes(2));
 expect(fetchBillingPerformance).toHaveBeenLastCalledWith(9001,90013,expect.objectContaining({page:2,recordedThrough:'2026-09-26T17:00:05Z'}));
});

it('labels search and sort on the detail grids as current-page only',async()=>{
 fetchBillingPerformance.mockResolvedValue({billingPerformance:pagedData()});
 mount();
 await screen.findByText('Cost basis: estimated');
 expect(screen.getAllByText('Search, filter and sort apply to the rows on this page only.')).toHaveLength(4);
});

it('shows the current-page caption only for sections the server pages, not for legacy sections in the same response',async()=>{
 const r=pagedData();
 delete r.pagination.attribution;
 delete r.pagination.events;
 fetchBillingPerformance.mockResolvedValue({billingPerformance:r});
 mount();
 await screen.findByText('Cost basis: estimated');
 const note='Search, filter and sort apply to the rows on this page only.';
 expect(screen.getAllByText(note)).toHaveLength(2);
 const noteAfter=name=>screen.getByRole('heading',{name}).nextElementSibling?.textContent;
 expect(noteAfter('Work and cost details')).toBe(note);
 expect(noteAfter('Worked for and billed by')).not.toBe(note);
 expect(noteAfter('Events')).not.toBe(note);
 expect(lastGrid('Events').useClientPagination).toBe(true);
 expect(lastGrid('Issued cohorts').useClientPagination).toBeUndefined();
});

it('shows no current-page caption when the response has no pagination metadata',async()=>{
 fetchBillingPerformance.mockResolvedValue({billingPerformance:data()});
 mount();
 await screen.findByText('Cost basis: estimated');
 expect(screen.queryByText('Search, filter and sort apply to the rows on this page only.')).not.toBeInTheDocument();
});

it('exports the full period without page or limit',async()=>{
 fetchBillingPerformance.mockResolvedValue({billingPerformance:pagedData()});
 mount();
 await screen.findByText('Cost basis: estimated');
 await waitFor(()=>expect(screen.getByRole('button',{name:'CSV',exact:true})).toBeEnabled());
 fireEvent.click(screen.getByRole('button',{name:'CSV',exact:true}));
 await waitFor(()=>expect(downloadBillingPerformance).toHaveBeenCalled());
 const opts=downloadBillingPerformance.mock.calls[0][2];
 expect(opts).not.toHaveProperty('page');
 expect(opts).not.toHaveProperty('limit');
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

const withReconciliation = (rec, extra = {}) => {
 const report = data();
 report.totals = {...report.totals, gross_billed: 180, unused_retainer_cash: '250.00', reconciliation: rec, ...extra};
 fetchBillingPerformance.mockResolvedValue({billingPerformance: report});
 return report;
};

it('itemizes retainer movement, unapplied cash, other legs and a zero Difference in the reconciliation', async () => {
 withReconciliation({gross_billed: 180, unused_retainer_cash_movement: '40.00', unapplied_cash: '15.50', refund_holds: '7.25', difference: '0.00'});
 mount();
 expect(await screen.findByRole('definition', {name: 'Unused retainer cash (change in period)'})).toHaveTextContent('$40.00');
 expect(screen.getByRole('definition', {name: 'Unapplied cash'})).toHaveTextContent('$15.50');
 expect(screen.getByRole('definition', {name: 'Refund holds'})).toHaveTextContent('$7.25');
 // a leg the panel already shows from totals is not repeated
 expect(screen.getAllByRole('definition', {name: 'Gross issued'})).toHaveLength(1);
 const difference = screen.getByRole('definition', {name: 'Difference'});
 expect(difference).toHaveTextContent('$0.00');
 expect(difference).not.toHaveTextContent('needs review');
 const labels = screen.getAllByRole('term').map(t => t.textContent);
 expect(labels[labels.length - 1]).toMatch(/^Open retainer balance at /);
 expect(labels.indexOf('Difference')).toBeGreaterThan(labels.indexOf('Refund holds'));
});

it('highlights a nonzero Difference as needing review', async () => {
 withReconciliation({unused_retainer_cash_movement: '40.00', unapplied_cash: '15.50', difference: '-12.34'});
 mount();
 const difference = await screen.findByRole('definition', {name: 'Difference'});
 expect(difference).toHaveTextContent('-$12.34');
 expect(difference).toHaveTextContent('needs review');
 expect(difference.querySelector('strong')).toBeInTheDocument();
});

it.each([[0.004], [-0.004], ['0.004']])('flags a sub-cent Difference of %s for review', async difference => {
 withReconciliation({difference});
 mount();
 expect(await screen.findByRole('definition', {name: 'Difference'})).toHaveTextContent('needs review');
});

it.each([[0], ['0'], ['0.00'], [-0]])('does not flag an exactly zero Difference of %s', async difference => {
 withReconciliation({difference});
 mount();
 const row = await screen.findByRole('definition', {name: 'Difference'});
 expect(row).toHaveTextContent('$0.00');
 expect(row).not.toHaveTextContent('needs review');
});

it('fills a known row from its reconciliation field when the legacy total is absent', async () => {
 const report = withReconciliation({gross_cash_received: 80, difference: '0.00'});
 delete report.totals.gross_cash_received;
 mount();
 expect(await screen.findByRole('definition', {name: 'Cash received'})).toHaveTextContent('$80.00');
 expect(screen.getAllByRole('definition', {name: 'Cash received'})).toHaveLength(1);
 expect(screen.getAllByText('$80.00')).toHaveLength(1);
});

it('does not call a period empty when only an additional reconciliation leg moved', async () => {
 const report = withReconciliation({refund_holds: 7.25, difference: '0.00'});
 report.totals = {...report.totals, entries: 0, issued_statements: 0, gross_cash_received: 0, collected: 0, net_billed: 0};
 mount();
 expect(await screen.findByRole('definition', {name: 'Refund holds'})).toHaveTextContent('$7.25');
 expect(screen.queryByText('No activity in this period.')).not.toBeInTheDocument();
});

it('omits non-amount reconciliation fields but keeps a numeric zero', async () => {
 withReconciliation({flagged: true, notes: '  ', tags: [], refund_holds: 0, difference: '0.00'});
 mount();
 expect(await screen.findByRole('definition', {name: 'Refund holds'})).toHaveTextContent('$0.00');
 for (const name of ['Flagged', 'Notes', 'Tags']) expect(screen.queryByRole('definition', {name})).not.toBeInTheDocument();
});

it('shows the open retainer balance separately, labeled with the As of date', async () => {
 withReconciliation({unused_retainer_cash_movement: '40.00', difference: '0.00'});
 mount();
 const balance = await screen.findByRole('definition', {name: 'Open retainer balance at Sep 26, 2026'});
 expect(balance).toHaveTextContent('$250.00');
 expect(screen.getByRole('heading', {level: 2, name: 'Retainer balance'})).toBeVisible();
 expect(screen.getByRole('definition', {name: 'Unused retainer cash (change in period)'})).toHaveTextContent('$40.00');
 expect(screen.queryByRole('definition', {name: 'Unused retainer cash (change in period)'})).not.toHaveTextContent('$250.00');
});

it('hides the new lines when the server does not send them', async () => {
 const report = data();
 report.totals.gross_billed = 180;
 fetchBillingPerformance.mockResolvedValue({billingPerformance: report});
 mount();
 expect(await screen.findByRole('definition', {name: 'Gross issued'})).toHaveTextContent('$180.00');
 for (const name of ['Unused retainer cash (change in period)', 'Unapplied cash', 'Difference']) expect(screen.queryByRole('definition', {name})).not.toBeInTheDocument();
 expect(screen.queryByRole('heading', {name: 'Retainer balance'})).not.toBeInTheDocument();
});

it('adds an open retainer balance column to the business totals only when entities carry it', async () => {
 mockGridColumns = [];
 const report = withReconciliation({difference: '0.00'});
 report.byEntity = [{entity_id: 1, name: 'Advisory', unused_retainer_cash: '90.00'}];
 mount();
 await screen.findByText('Cost basis: estimated');
 expect(mockGridColumns.flat().find(c => c.field === 'unused_retainer_cash')).toEqual(expect.objectContaining({headerName: 'Open retainer balance'}));
 mockGridColumns = [];
 report.byEntity = [{entity_id: 1, name: 'Advisory'}];
 fireEvent.click(screen.getByRole('button', {name: 'Refresh'}));
 await waitFor(() => expect(fetchBillingPerformance).toHaveBeenCalledTimes(2));
 await screen.findByText('Cost basis: estimated');
 await waitFor(() => expect(mockGridColumns.length).toBeGreaterThan(0));
 expect(mockGridColumns.flat().find(c => c.field === 'unused_retainer_cash')).toBeUndefined();
});

it('shows an em dash, not an invented balance, for a business whose open retainer balance is not an amount', async () => {
 mockGridProps = [];
 const report = withReconciliation({difference: '0.00'});
 report.byEntity = [{entity_id: 1, name: 'Advisory', unused_retainer_cash: 90}, {entity_id: 3, name: 'Legal', unused_retainer_cash: true}];
 mount();
 await screen.findByText('Cost basis: estimated');
 const grid = mockGridProps.filter(p => p.tableData.columns.some(c => c.field === 'unused_retainer_cash')).slice(-1)[0];
 const column = grid.tableData.columns.find(c => c.field === 'unused_retainer_cash');
 const [advisory, legal] = grid.tableData.rows;
 expect(column.renderCell({value: advisory.unused_retainer_cash})).toBe('$90.00');
 expect(legal.unused_retainer_cash).toBeNull();
 expect(column.renderCell({value: legal.unused_retainer_cash})).toBe('—');
});

it('does not call a period with only retainer movement empty', async () => {
 const report = withReconciliation({unused_retainer_cash_movement: '40.00', difference: '0.00'});
 report.totals = {...report.totals, entries: 0, issued_statements: 0, gross_cash_received: 0, collected: 0, net_billed: 0};
 mount();
 await screen.findByText('Cost basis: estimated');
 expect(screen.queryByText('No activity in this period.')).not.toBeInTheDocument();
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
 await screen.findByText('Cost basis: estimated');
 const rows = lastGrid('Work and cost details').tableData.rows;
 expect(rows.map(row => row.employee)).toEqual(['Not applicable','Unknown staff','Pat']);
});
