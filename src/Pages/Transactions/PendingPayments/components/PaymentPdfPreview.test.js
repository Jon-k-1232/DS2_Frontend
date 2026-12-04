import { render, screen } from '@testing-library/react';
import PaymentPdfPreview from './PaymentPdfPreview';
import { fetchPaymentFilePreview } from '../../../../Services/ApiCalls/PendingPaymentsCalls';

jest.mock('../../../../App', () => ({ context: require('react').createContext({ loggedInUser: {} }) }));
jest.mock('../../../../Services/ApiCalls/PendingPaymentsCalls', () => ({ fetchPaymentFilePreview: jest.fn() }));

test('a payment without a source file shows the attachment status', () => {
   render(<PaymentPdfPreview />);
   expect(screen.getByText('No source document attached')).toBeVisible();
   expect(screen.queryByRole('status', { name: 'Loading PDF preview' })).not.toBeInTheDocument();
   expect(fetchPaymentFilePreview).not.toHaveBeenCalled();
});
