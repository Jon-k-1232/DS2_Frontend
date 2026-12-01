import {fireEvent,render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router-dom';
import DataGrid from './DataGrid';
import PaginationGrid from './PaginationGrid';
import {newIdFields,presentationColumns} from './presentationColumns';
// jsdom has no layout; render every row and column of the real grid.
jest.mock('@mui/x-data-grid',()=>{const actual=jest.requireActual('@mui/x-data-grid');return {...actual,DataGrid:props=><actual.DataGrid {...props} disableVirtualization/>};});
beforeAll(()=>{HTMLCanvasElement.prototype.getContext=()=>({measureText:text=>({width:String(text).length*7})});});
const columns=[{field:'customer_id',headerName:'Customer Id'},{field:'billing_entity_id',headerName:'Billing Entity Id'},{field:'created_by_user_id',headerName:'Created By User Id'},{field:'billing_entity_name'},{field:'display_name',headerName:'Display Name'},{field:'created_by_user_name',headerName:'Created By User Name'}];
const rows=[{id:1,customer_id:33,billing_entity_id:900101,created_by_user_id:44,billing_entity_name:'Named business',display_name:'Named client',created_by_user_name:'Named staff'}];
const headers=()=>screen.getAllByRole('columnheader').map(h=>h.textContent);

test('presentation keeps every column, puts names before IDs and keeps the header labels',()=>{
 const shown=presentationColumns(columns);
 expect(shown.map(c=>c.field)).toEqual(['display_name','billing_entity_name','created_by_user_name','customer_id','billing_entity_id','created_by_user_id']);
 expect(shown.map(c=>c.headerName)).toEqual(['Display name','Our business','Created by','Client ID','Billing entity ID','Created by user ID']);
 expect(columns[0].field).toBe('customer_id');
});
test('only ID columns added since June start hidden',()=>{
 const june=['customer_id','customer_job_id','parent_job_id','customer_invoice_id','parent_invoice_id','transaction_id','payment_id','writeoff_id','retainer_id','parent_retainer_id','job_type_id','customer_job_category_id','general_work_description_id','user_id'];
 expect(newIdFields([...june,'billing_entity_id','receipt_id','job_id','customer_name'].map(field=>({field})))).toEqual(['billing_entity_id','receipt_id','job_id']);
});
for(const [name,Grid] of [['simple',DataGrid],['paginated',PaginationGrid]]){
 // Rows arrive after the grid mounts, as they do from a server read.
 const mount=props=>{
  const view=render(<MemoryRouter><Grid tableData={{rows:[],columns:[]}} {...props}/></MemoryRouter>);
  view.rerender(<MemoryRouter><Grid tableData={{rows,columns}} {...props}/></MemoryRouter>);
  return view;
 };
 test(`${name} grid names clients and staff and shows the ID columns June showed`,async()=>{
  mount();
  expect(await screen.findByRole('columnheader',{name:'Client ID'})).toBeInTheDocument();
  expect(screen.getByRole('columnheader',{name:'Created by user ID'})).toBeInTheDocument();
  expect(headers().indexOf('Display name')).toBeLessThan(headers().indexOf('Client ID'));
  expect(screen.getByText('Named client')).toBeVisible();expect(screen.getByText('33')).toBeInTheDocument();
  expect(screen.queryByRole('columnheader',{name:'Billing entity ID'})).not.toBeInTheDocument();
  expect(screen.queryByText('900101')).not.toBeInTheDocument();
 });
 test(`${name} grid offers a newer ID column in the Columns menu`,async()=>{
  mount();
  await screen.findByRole('columnheader',{name:'Client ID'});
  fireEvent.click(screen.getByRole('button',{name:'Select columns'}));
  const toggle=screen.getByRole('checkbox',{name:'Billing entity ID'});
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  expect(await screen.findByRole('columnheader',{name:'Billing entity ID'})).toBeInTheDocument();
  expect(screen.getByText('900101')).toBeInTheDocument();
 });
}
