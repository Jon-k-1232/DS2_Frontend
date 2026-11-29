import React from 'react';
import {render,screen,fireEvent,waitFor} from '@testing-library/react';
import TimeOptions from './TimeOptions';
import {entitiesCall} from '../../../../../Services/ApiCalls/BillingEntitiesCalls';
import {hoursToMinutes,incrementHours} from './TimeTrackingIncrements';
const member={user_id:3,billing_rate:137.5};
function Harness({initial={}}){
 const [value,setValue]=React.useState({selectedTeamMember:member,isTransactionBillable:true,selectedCustomer:{},quantity:1,unitCost:137.5,detailedJobDescription:'',...initial});
 return <><TimeOptions customerData={{}} selectedItems={value} setSelectedItems={setValue}/><output data-testid='values'>{JSON.stringify(value)}</output></>;
}
it('uses a six-minute spinner and bills a typed quarter hour as 0.3h while retaining15 raw minutes',()=>{
 render(<Harness/>);const input=screen.getByLabelText('Time (hours)');expect(input).toHaveAttribute('step','0.1');
 fireEvent.change(input,{target:{value:'0.25'}});const value=JSON.parse(screen.getByTestId('values').textContent);expect(value.quantity).toBe(.3);expect(value.minutes).toBe(15);expect(value.unitCost).toBe(137.5);
});
it('opening historical explicit hours preserves its loaded quantity/rate until the user changes time',()=>{
 render(<Harness initial={{transactionID:17,quantity:.25,unitCost:75}}/>);
 expect(screen.getByLabelText('Time (hours)')).toHaveValue(.25);const value=JSON.parse(screen.getByTestId('values').textContent);expect(value.quantity).toBe(.25);expect(value.unitCost).toBe(75);
 fireEvent.change(screen.getByLabelText('Time (hours)'),{target:{value:'0.3'}});
 expect(JSON.parse(screen.getByTestId('values').textContent).quantity).toBe(.3);
});
describe('a five-minute business',()=>{
 const values=()=>JSON.parse(screen.getByTestId('values').textContent);
 const input=()=>screen.getByLabelText('Time (hours)');
 const loaded=()=>waitFor(()=>expect(input()).toHaveAttribute('step',String(5/60)));
 beforeEach(()=>entitiesCall.mockResolvedValue({entities:[{billing_entity_id:2,billing_increment_minutes:5}]}));
 it('bills typed time in five-minute steps and keeps the typed text and raw minutes',async()=>{
  render(<Harness initial={{entityId:2}}/>);await loaded();
  expect(screen.getByText(/next 0\.0833 hour \(5-minute increments\)/)).toBeInTheDocument();
  fireEvent.change(input(),{target:{value:'0.1167'}});
  expect(values()).toEqual(expect.objectContaining({minutes:7.002,quantity:.1667}));expect(input()).toHaveValue(.1167);
 });
 // 0.09 h is 5.4 minutes: rounding to 5 whole minutes first billed 0.0833 h.
 it('keeps the fraction of a minute in typed hours: 0.09 h bills 0.1667 h',async()=>{
  render(<Harness initial={{entityId:2}}/>);await loaded();
  fireEvent.change(input(),{target:{value:'0.09'}});
  expect(values()).toEqual(expect.objectContaining({minutes:5.4,quantity:.1667,unitCost:137.5}));expect(input()).toHaveValue(.09);
 });
 // 0.083334 h is 5.00004 minutes; four-decimal rounding made it 5 and billed 0.0833 h.
 it('keeps a small fraction past the boundary: 0.083334 h bills 0.1667 h',async()=>{
  render(<Harness initial={{entityId:2}}/>);await loaded();
  fireEvent.change(input(),{target:{value:'0.083334'}});
  expect(values()).toEqual(expect.objectContaining({minutes:5.00004,quantity:.1667}));expect(input()).toHaveValue(.083334);
 });
 it('spinner steps and quick choices keep exact minutes',async()=>{
  render(<Harness initial={{entityId:2}}/>);await loaded();
  fireEvent.change(input(),{target:{value:String(2*5/60)}});
  expect(values()).toEqual(expect.objectContaining({minutes:10,quantity:.1667}));
  fireEvent.mouseDown(screen.getByLabelText(/Minutes \(quick choice\)/));
  fireEvent.click(screen.getByRole('option',{name:'25 min (0.4167 h)'}));
  expect(values()).toEqual(expect.objectContaining({minutes:25,quantity:.4167}));expect(input()).toHaveValue(25/60);
 });
 // A spinner click: the input's own stepUp()/stepDown() moves the value by its
 // step attribute, then the browser fires an input event.
 const spin=dir=>{const el=input();if(dir>0)el.stepUp();else el.stepDown();fireEvent.input(el);};
 const choose=name=>{fireEvent.mouseDown(screen.getByLabelText(/Minutes \(quick choice\)/));fireEvent.click(screen.getByRole('option',{name}));};
 // A quick choice gave the spinner 0.0833 h for 5 minutes, below the 5-minute
 // step, so one step up landed on 5 minutes again.
 it('quick choices give the spinner step-aligned hours: 5 min steps up to 10, 10 min steps down to 5',async()=>{
  const {unmount}=render(<Harness initial={{entityId:2}}/>);await loaded();
  choose('5 min (0.0833 h)');expect(values().minutes).toBe(5);
  spin(1);expect(values()).toEqual(expect.objectContaining({minutes:10,quantity:.1667}));
  unmount();
  render(<Harness initial={{entityId:2}}/>);await loaded();
  choose('10 min (0.1667 h)');expect(values().minutes).toBe(10);
  spin(-1);expect(values()).toEqual(expect.objectContaining({minutes:5,quantity:.0833}));
 });
 it('reprices prefilled minutes once the increment is known',async()=>{
  render(<Harness initial={{entityId:2,minutes:7}}/>);
  await waitFor(()=>expect(values().quantity).toBe(.1667));expect(values().minutes).toBe(7);
 });
 // Two decimals showed 15.1 tracker minutes as 0.25 h, which is 15 minutes and
 // bills 0.25 h if entered again, while the form bills 0.3333 h.
 it('shows prefilled 15.1 minutes as hours that give back 15.1 minutes',async()=>{
  render(<Harness initial={{entityId:2,minutes:15.1}}/>);await loaded();
  await waitFor(()=>expect(values().quantity).toBe(.3333));expect(values().minutes).toBe(15.1);
  expect(input()).not.toHaveValue(.25);expect(Number(input().value).toFixed(4)).toBe('0.2517');
  expect(hoursToMinutes(input().value)).toBe(15.1);expect(incrementHours(hoursToMinutes(input().value),5)).toBe(.3333);
 });
 it('leaves a saved line alone until its time changes',async()=>{
  render(<Harness initial={{entityId:2,transactionID:17,quantity:.3,unitCost:75}}/>);await loaded();
  expect(values()).toEqual(expect.objectContaining({quantity:.3,unitCost:75}));expect(values()).not.toHaveProperty('minutes');expect(input()).toHaveValue(.3);
 });
});
// 1.05 * 60 is 63.00000000000001 in floating point, which would bill 64 minutes.
it('typed hours drop float noise: 1.05 h is 63 minutes at a one-minute business',async()=>{
 entitiesCall.mockResolvedValue({entities:[{billing_entity_id:4,billing_increment_minutes:1}]});
 render(<Harness initial={{entityId:4}}/>);
 await waitFor(()=>expect(screen.getByLabelText('Time (hours)')).toHaveAttribute('step',String(1/60)));
 fireEvent.change(screen.getByLabelText('Time (hours)'),{target:{value:'1.05'}});
 const value=JSON.parse(screen.getByTestId('values').textContent);expect(value.minutes).toBe(63);expect(value.quantity).toBe(1.05);
});
it('says when the increment cannot be loaded, and Retry applies it',async()=>{
 entitiesCall.mockRejectedValueOnce(new Error('Businesses unavailable')).mockResolvedValue({entities:[{billing_entity_id:2,billing_increment_minutes:15}]});
 render(<Harness initial={{entityId:2}}/>);
 expect(await screen.findByRole('alert')).toHaveTextContent('Businesses unavailable');expect(screen.getByLabelText('Time (hours)')).toHaveAttribute('step','0.1');
 fireEvent.click(screen.getByRole('button',{name:'Retry'}));
 await waitFor(()=>expect(screen.getByLabelText('Time (hours)')).toHaveAttribute('step','0.25'));expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
it('a form reset after a save clears the typed hours; typing a leading zero does not',()=>{
 const blank={selectedTeamMember:member,isTransactionBillable:true,selectedCustomer:{},quantity:1,unitCost:0,detailedJobDescription:'',minutes:''};
 function ResetHarness(){const [value,setValue]=React.useState(blank);return <><TimeOptions customerData={{}} selectedItems={value} setSelectedItems={setValue}/><button onClick={()=>setValue(blank)}>Reset</button><output data-testid='values'>{JSON.stringify(value)}</output></>;}
 render(<ResetHarness/>);const input=()=>screen.getByLabelText('Time (hours)');
 fireEvent.change(input(),{target:{value:'0'}});expect(input()).toHaveValue(0);
 fireEvent.change(input(),{target:{value:'1.25'}});expect(input()).toHaveValue(1.25);expect(JSON.parse(screen.getByTestId('values').textContent).minutes).toBe(75);
 fireEvent.click(screen.getByText('Reset'));expect(input()).toHaveValue(null);
});
