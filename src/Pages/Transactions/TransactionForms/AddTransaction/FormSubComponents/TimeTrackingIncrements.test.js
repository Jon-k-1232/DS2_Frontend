import dayjs from 'dayjs';
import { incrementTimeCalculation, incrementHours, billingIncrement, billingMinuteChoices, billingHoursStep, billingIncrementLabel, priceQuantity, priceTimeQuantity, priceTransaction, formatBilledHours, hoursToMinutes, minutesToHoursText } from './TimeTrackingIncrements';
import { handleTimeCalculation } from './SharedTransactionsFunctions';
describe('manual time increment boundaries',()=>{
   test.each([[1,.1,13.75],[6,.1,13.75],[7,.2,27.5],[14,.3,41.25],[15,.3,41.25],[16,.3,41.25],[59,1,137.5],[60,1,137.5],[61,1.1,151.25]])('%s minutes -> %sh -> $%s',(minutes,hours,dollars)=>{
      const start=dayjs('2026-09-25T09:00:00');const end=start.add(minutes,'minute');
      expect(incrementTimeCalculation(start,end,minutes)).toBe(hours);
      expect(incrementTimeCalculation(start,end)).toBe(hours);
      expect(priceTimeQuantity(hours,137.5)).toBe(dollars);
      const updates={};handleTimeCalculation(minutes,{billing_rate:137.5},start,end,(k,v)=>{updates[k]=v;});
      expect(updates).toEqual({quantity:hours,unitCost:137.5,minutes});
   });
   test('zero is zero; invalid or reversed timers refuse; half-cent prices round up',()=>{
      const start=dayjs('2026-09-25T09:00:00');
      expect(incrementTimeCalculation(start,start,0)).toBe(0);
      expect(incrementTimeCalculation(start,start.subtract(1,'minute'))).toBeNaN();
      expect(incrementTimeCalculation(start,start,'invalid')).toBeNaN();
      expect(priceTimeQuantity(.3,1.15)).toBe(.35);
   });
});

describe('six-minute businesses are unchanged',()=>{
   // First minute, last minute, billed hours.
   const table=[[1,6,.1],[7,12,.2],[13,18,.3],[19,24,.4],[25,30,.5],[31,36,.6],[37,42,.7],[43,48,.8],[49,54,.9],[55,60,1]];
   const rows=table.flatMap(([first,last,hours])=>Array.from({length:last-first+1},(_,i)=>[first+i,hours]));
   test('the table covers 1 to 60 minutes',()=>{
      expect(rows.map(([minutes])=>minutes)).toEqual(Array.from({length:60},(_,i)=>i+1));
   });
   test.each(rows)('%s minutes -> %sh',(minutes,hours)=>{
      expect(incrementHours(minutes,6)).toBe(hours);
      // The previous formulas for hours and price.
      expect(incrementHours(minutes,6)).toBe(Math.ceil(minutes/6)/10);
      for(const rate of [1.15,99.99,137.5,150.05])expect(priceTimeQuantity(hours,rate)).toBe(Math.round(Math.round(hours*100)*Math.round(rate*100)/100)/100);
   });
   test('choices, step and label are the six-minute ones, also when the value is missing or unsupported',()=>{
      for(const value of [6,'6',undefined,null,0,7]){
         expect(billingIncrement(value)).toBe(6);
         expect(billingMinuteChoices(value)).toEqual([6,12,18,24,30,36,42,48,54,60]);
         expect(String(billingHoursStep(value))).toBe('0.1');
         expect(billingIncrementLabel(value)).toBe('6 minutes (0.1 h)');
      }
   });
});

describe('other billing increments',()=>{
   test.each([[1,7,.1167],[5,7,.1667],[5,5,.0833],[5,60,1],[5,61,1.0833],[10,7,.1667],[10,11,.3333],[15,7,.25],[15,16,.5]])('increment %s: %s minutes -> %sh',(increment,minutes,hours)=>{
      expect(incrementHours(minutes,increment)).toBe(hours);
      const updates={};handleTimeCalculation(minutes,{billing_rate:150},dayjs(),dayjs(),(k,v)=>{updates[k]=v;},increment);
      expect(updates).toEqual({quantity:hours,unitCost:150,minutes});
   });
   test('time price uses ten-thousandths of an hour and rounds once to cents',()=>{
      expect(priceTimeQuantity(.1667,150)).toBe(25.01);
      expect(priceTimeQuantity(.1667,137.5)).toBe(22.92);
      expect(priceTimeQuantity(.1667,50)).toBe(8.34);
      expect(priceTimeQuantity('0.0833','100.00')).toBe(8.33);
   });
   test('charges keep counting the quantity in hundredths',()=>{
      expect(priceQuantity(1.234,100)).toBe(123);
      expect(priceTransaction('Charge',1.234,100)).toBe(123);
      expect(priceTransaction(undefined,1.234,100)).toBe(123);
      for(const type of ['Time','time'])expect(priceTransaction(type,.1667,50)).toBe(8.34);
   });
   test.each([[.1,'0.10'],[1,'1.00'],['1.25','1.25'],[.125,'0.125'],[.1667,'0.1667'],['0.0833','0.0833']])('shows %s billed hours as %s',(quantity,shown)=>{
      expect(formatBilledHours(quantity)).toBe(shown);
   });
   // Typed hours keep genuine fractions of a minute but not float noise.
   describe('typed decimal hours',()=>{
      test.each([
         // just past an increment: a genuine fraction bills the next one
         ['0.083334',5,5.00004,.1667],
         ['0.09',5,5.4,.1667],
         ['0.1667',5,10.002,.25],
         // twelve significant digits used to round this to exactly 15 minutes
         ['0.2500000000001',5,15.000000000006,.3333],
         // exact boundaries: 1.05 * 60 is 63.00000000000001 in floating point
         ['1.05',1,63,1.05],
         ['1.05',6,63,1.1],
         ['0.25',15,15,.25],
         [String(5/60),5,5,.0833],
         [String(2*5/60),5,10,.1667],
         [String(7/60),5,7,.1667]
      ])('%s h at %s minutes is %s minutes billed as %s h',(hours,increment,minutes,billed)=>{
         expect(hoursToMinutes(hours)).toBe(minutes);
         expect(incrementHours(hoursToMinutes(hours),increment)).toBe(billed);
      });
      test('0.083334 h and the exact 0.0833… h sit on either side of the five-minute boundary',()=>{
         expect(incrementHours(hoursToMinutes('0.083334'),5)).toBe(.1667);
         expect(incrementHours(hoursToMinutes(5/60),5)).toBe(.0833);
         expect(incrementHours(hoursToMinutes('1.05'),1)).toBe(1.05);
         expect(incrementHours(hoursToMinutes('1.0500001'),1)).toBe(1.0667);
         expect(incrementHours(hoursToMinutes('0.2500000000001'),5)).toBe(.3333);
         expect(incrementHours(hoursToMinutes(0.2500000000001),15)).toBe(.5);
         expect(incrementHours(hoursToMinutes('0.25'),5)).toBe(.25);
      });
      // Shown hours carry two to four decimals, never a raw float.
      test.each([[6,'0.10'],[10,'0.1667'],[12,'0.20'],[15,'0.25'],[63,'1.05'],[60,'1.00'],[7,'0.1167'],[7.002,'0.1167'],[5.4,'0.09'],[15.1,'0.2517'],[7.5,'0.125']])('%s minutes show as %s h',(minutes,shown)=>{
         expect(minutesToHoursText(minutes)).toBe(shown);
      });
      test('no duration shows more than four decimals',()=>{
         for (let minutes=0;minutes<=600;minutes+=0.5) expect(minutesToHoursText(minutes)).toMatch(/^\d+\.\d{2,4}$/);
         expect(minutesToHoursText('abc')).toBe('');
      });
      // TimeOptions keeps the box text when it matches the minutes to four decimals.
      test.each([10,7,15.1,5.00004,10.002,63])('%s minutes: the shown text matches them to four decimals',minutes=>{
         expect(Number(Number(minutesToHoursText(minutes)).toFixed(4))).toBe(Number((minutes/60).toFixed(4)));
      });
      test('15.1 minutes do not show as 0.25 h, which is 15 minutes and bills less',()=>{
         expect(minutesToHoursText(15.1)).toBe('0.2517');
      });
      // The shorter text changes no billing: durations and typed hours bill as before.
      test.each([[1,.1667,.1833],[5,.1667,.25],[6,.2,.2],[10,.1667,.3333],[15,.25,.25]])('at %s-minute increments 10 minutes bill %s h and typed 0.1667 h bills %s h',(increment,tenMinutes,typed)=>{
         expect(incrementHours(10,increment)).toBe(tenMinutes);
         expect(hoursToMinutes('0.1667')).toBe(10.002);
         expect(incrementHours(hoursToMinutes('0.1667'),increment)).toBe(typed);
      });
   });
   test('choices and step follow the increment',()=>{
      expect(billingMinuteChoices(15)).toEqual([15,30,45,60]);
      expect(billingMinuteChoices(5)).toHaveLength(12);
      expect(billingMinuteChoices(1)).toHaveLength(60);
      expect(billingHoursStep(15)).toBe(.25);
      expect(billingHoursStep(5)).toBe(5/60);
   });
});
