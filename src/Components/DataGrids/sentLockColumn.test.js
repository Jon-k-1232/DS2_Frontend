import { Link as RouterLink } from 'react-router-dom';
import { withSentLockColumn } from './sentLockColumn';
it('leaves unlocked grids alone',()=> { const cols=[{field:'name'}]; expect(withSentLockColumn(cols,[])).toBe(cols); });
it('keeps a visible status after feature column filtering',()=> {
 const row={sent_locked:true,locked_invoice_number:'INV-1'};
 const cols=withSentLockColumn([{field:'name'}],[row]);
 expect(cols[0].headerName).toBe('Statement status'); expect(cols[0].valueGetter({row})).toBe('Sent — locked · INV-1');
 expect(cols[0].valueGetter({row:{}})).toBe('');
});
it('shows a plain lock status, with no trailing separator, when the invoice number is absent',()=> {
 const cols=withSentLockColumn([{field:'name'}],[{sent_locked:true}]);
 expect(cols[0].valueGetter({row:{sent_locked:true}})).toBe('Sent — locked');
 expect(cols[0].valueGetter({row:{sent_locked:true,locked_invoice_number:null}})).toBe('Sent — locked');
});
it('adds a visible duplicate badge linking to its review after grid filtering',()=>{
 const row={possible_duplicate:true,duplicate_ids:[8]};const cols=withSentLockColumn([{field:'name'}],[row]);
 expect(cols[0].headerName).toBe('Duplicate review');const chip=cols[0].renderCell({row});expect(chip.props.label).toBe('Possible duplicate');expect(chip.props.to).toBe('/work/duplicates?duplicateId=8');expect(chip.props.component).toBe(RouterLink);expect(chip.props.href).toBeUndefined();expect(cols[0].renderCell({row:{}})).toBe(null);
});
