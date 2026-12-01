import { fireEvent, render, screen } from '@testing-library/react';
import BillingReviewPage from './BillingReviewPage';

jest.mock('./tabs/NeedsReviewTab', () => () => <div>Needs review content</div>);
jest.mock('./tabs/GroupedTab', () => () => <div>Grouped content</div>);
jest.mock('./tabs/ConsolidatedTab', () => ({ period }) => <div>Consolidated content: {period}</div>);

test('shows the Work review header and switches between its three tabs', () => {
   const setPageTitle = jest.fn();
   render(<BillingReviewPage setPageTitle={setPageTitle} />);
   expect(screen.getByRole('heading', { level: 1, name: 'Work review' })).toBeInTheDocument();
   expect(setPageTitle).toHaveBeenCalledWith('Work review');
   expect(screen.getByText('Needs review content')).toBeInTheDocument();
   // The header carries no shortcuts to other pages.
   expect(screen.queryByRole('link')).not.toBeInTheDocument();

   fireEvent.click(screen.getByRole('tab', { name: 'Grouped' }));
   expect(screen.getByText('Grouped content')).toBeInTheDocument();
   fireEvent.click(screen.getByRole('tab', { name: 'Processed & not billed' }));
   expect(screen.getByText('Consolidated content: unbilled')).toBeInTheDocument();
});
