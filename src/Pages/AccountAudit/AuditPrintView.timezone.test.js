/**
 * @jest-environment ./test-support/phoenixEnvironment.js
 */
import { render, screen } from '@testing-library/react';
import AuditPrintView from './AuditPrintView';

test('a retainer prints when it was established, in local time', () => {
   // 7:30 PM on Nov 19 in Phoenix, which is already Nov 20 in UTC.
   const breakdown = [{ retainer_id: 1, display_name: 'Evening retainer', created_at: '2026-11-20T02:30:00.000Z' }];
   render(<AuditPrintView audit={{ summary: { totals: {}, retainers: { total_chains: 1, breakdown } } }} />);
   expect(screen.getByRole('row', { name: /Evening retainer/ })).toHaveTextContent('November 19, 2026 07:30 PM');
});
