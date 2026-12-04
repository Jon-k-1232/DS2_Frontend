import { Link as RouterLink } from 'react-router-dom';
import { withSentLockColumn } from './sentLockColumn';
it('leaves unlocked grids alone',()=> { const cols=[{field:'name'}]; expect(withSentLockColumn(cols,[])).toBe(cols); });
it('keeps a visible status after feature column filtering',()=> {
 const row={sent_locked:true,locked_invoice_number:'INV-1'};
 const cols=withSentLockColumn([{field:'name'}],[row]);
 expect(cols[0].headerName).toBe('Statement status'); expect(cols[0].valueGetter({row})).toBe('Sent — locked · INV-1');
 expect(cols[0].valueGetter({row:{}})).toBe('Not on a statement yet');
});
it('says a row that is not on a statement is not on one yet, never an empty cell',()=> {
 const cols=withSentLockColumn([{field:'name'}],[{sent_locked:true,locked_invoice_number:'INV-1'},{sent_locked:false}]);
 expect(cols[0].valueGetter({row:{sent_locked:false}})).toBe('Not on a statement yet');
 expect(cols[0].valueGetter({row:{sent_locked:null}})).toBe('Not on a statement yet');
});
it('adds the status column for all-unlocked rows only when the register asks for it',()=> {
 const rows=[{sent_locked:false},{}];
 expect(withSentLockColumn([{field:'name'}],rows).map(c=>c.field)).toEqual(['name']);
 const cols=withSentLockColumn([{field:'name'}],rows,{alwaysShowSentLock:true});
 expect(cols[0].headerName).toBe('Statement status'); expect(cols[0].valueGetter({row:rows[0]})).toBe('Not on a statement yet');
});
it('shows a plain lock status, with no trailing separator, when the invoice number is absent',()=> {
 const cols=withSentLockColumn([{field:'name'}],[{sent_locked:true}]);
 expect(cols[0].valueGetter({row:{sent_locked:true}})).toBe('Sent — locked');
 expect(cols[0].valueGetter({row:{sent_locked:true,locked_invoice_number:null}})).toBe('Sent — locked');
});
it('keeps the 230 px default and widens long lock labels when requested',()=> {
 const options={fitSentLockLabels:true};
 const longRows=[{sent_locked:true,locked_invoice_number:'ABCDEFGHIJKL-2024-000123456789'}];
 const defaultColumn=withSentLockColumn([],longRows)[0];
 expect(defaultColumn.width).toBe(230);
 expect(defaultColumn.minWidth).toBeUndefined();
 const short=withSentLockColumn([],[{sent_locked:true,locked_invoice_number:'INV-1'}],options)[0];
 const long=withSentLockColumn([],longRows,options)[0];
 expect(short.width).toBeGreaterThanOrEqual(300);
 expect(long.width).toBeGreaterThan(short.width);
 expect(long.minWidth).toBe(long.width);
});
it('adds a visible duplicate badge linking to its review after grid filtering',()=>{
 const row={possible_duplicate:true,duplicate_ids:[8]};const cols=withSentLockColumn([{field:'name'}],[row]);
 expect(cols[0].headerName).toBe('Duplicate review');const chip=cols[0].renderCell({row});expect(chip.props.label).toBe('Possible duplicate');expect(chip.props.to).toBe('/work/duplicates?duplicateId=8');expect(chip.props.component).toBe(RouterLink);expect(chip.props.href).toBeUndefined();expect(cols[0].renderCell({row:{}})).toBe(null);
});
