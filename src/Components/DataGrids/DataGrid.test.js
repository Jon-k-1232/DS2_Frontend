import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import DataGrid from './DataGrid';
import { pageSizeOptionsWith } from './pageSizes';
beforeAll(()=>{HTMLCanvasElement.prototype.getContext=()=>({measureText:text=>({width:String(text).length*7})});});
function Form(){const[value,setValue]=useState('');return <><input aria-label='Draft note' value={value} onChange={e=>setValue(e.target.value)} /><div role='alert'>Saved successfully</div></>;}
function Harness(){const[tick,setTick]=useState(0);return <><button onClick={()=>setTick(n=>n+1)}>Refresh {tick}</button><DataGrid tableData={{rows:[{id:1,name:'Local'}],columns:[{field:'name'}]}} arrayOfButtons={[{dialogTitle:'Add receipt',tooltipText:'Add receipt',icon:()=> 'Add receipt',component:()=> <Form/>}]} /></>;}
test('the toolbar shows the title unless the page already shows it',()=>{
  const grid=props=><MemoryRouter><DataGrid tableData={{rows:[],columns:[]}} title='Receipts register' {...props}/></MemoryRouter>;
  const view=render(grid());
  expect(screen.getByText('Receipts register')).toBeInTheDocument();
  view.rerender(grid({hideTitle:true}));
  expect(screen.queryByText('Receipts register')).not.toBeInTheDocument();
});
const manyRows=n=>Array.from({length:n},(_,i)=>({id:i+1,name:`Row ${i+1}`}));
// Every grid row has role=row, and so does the one header row.
const rowCount=()=>screen.queryAllByRole('row').length-1;
test('extra page sizes stay within the Community DataGrid limit', () => {
  expect(pageSizeOptionsWith(20, 100, 101, 200)).toEqual([20, 25, 50, 100]);
});
test('a client grid pages at the size it intends, not the v6 default of 100, and keeps the usual choices',()=>{
  render(<MemoryRouter><DataGrid tableData={{rows:manyRows(60),columns:[{field:'name'}]}} pageSize={25} passedHeight={2000}/></MemoryRouter>);
  expect(screen.getByText(/1–25 of 60/)).toBeInTheDocument();
  expect(rowCount()).toBeLessThanOrEqual(25);
  fireEvent.mouseDown(screen.getByLabelText(/rows per page/i));
  expect(screen.getAllByRole('option').map(o=>o.textContent)).toEqual(['25','50','100']);
});
test('without a page size the grid shows 25 rows with the shared choices',()=>{
  render(<MemoryRouter><DataGrid tableData={{rows:manyRows(60),columns:[{field:'name'}]}} passedHeight={2000}/></MemoryRouter>);
  expect(screen.getByText(/1–25 of 60/)).toBeInTheDocument();
  fireEvent.mouseDown(screen.getByLabelText(/rows per page/i));
  expect(screen.getAllByRole('option').map(o=>o.textContent)).toEqual(['25','50','100']);
});
test('a smaller intended page size is offered with the shared choices',()=>{
  render(<MemoryRouter><DataGrid tableData={{rows:manyRows(60),columns:[{field:'name'}]}} pageSize={5} passedHeight={2000}/></MemoryRouter>);
  expect(screen.getByText(/1–5 of 60/)).toBeInTheDocument();
  fireEvent.mouseDown(screen.getByLabelText(/rows per page/i));
  expect(screen.getAllByRole('option').map(o=>o.textContent)).toEqual(['5','25','50','100']);
});
test('refresh preserves the open form, its draft and success message',()=>{
  render(<MemoryRouter><Harness/></MemoryRouter>);
  fireEvent.click(screen.getByRole('button',{name:'Add receipt'}));
  fireEvent.change(screen.getByLabelText('Draft note'),{target:{value:'In progress'}});
  fireEvent.click(screen.getByText('Refresh 0'));
  expect(screen.getByLabelText('Draft note')).toHaveValue('In progress');
  expect(screen.getByRole('alert')).toHaveTextContent('Saved successfully');
});
