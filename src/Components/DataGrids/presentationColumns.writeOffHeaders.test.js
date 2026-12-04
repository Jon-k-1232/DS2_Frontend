import { presentationColumns } from './presentationColumns';

const header = field => presentationColumns([{ field }])[0].headerName;

it('spells write-off with a hyphen in every generated header', () => {
   expect(header('writeoff_amount')).toBe('Write-off amount');
   expect(header('writeoff_date')).toBe('Write-off date');
   expect(header('writeoff_reason')).toBe('Write-off reason');
   expect(header('total_write_offs')).toBe('Total write-offs');
   expect(header('writeoffs_against')).toBe('Write-offs against');
});

it('leaves other headers alone', () => {
   expect(header('customer_name')).toBe('Client name');
   expect(header('note')).toBe('Note');
});
