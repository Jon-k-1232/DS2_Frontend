import { fireEvent, render, screen, within } from '@testing-library/react';
import { AccessDeniedNotice, DetailRows, DetailSection, EmptyState, FilterToolbar, LoadError, PageHeader, SectionSkeleton, StatTile, StatTileGroup, SummaryCard } from '..';
import SharedLoadError from '../../LoadError';

jest.mock('../../../App', () => ({ context: require('react').createContext({}) }));

it('shows the page title, subtitle, badges, business picker and actions', () => {
   render(<PageHeader title='Receipts' subtitle='All payments' badges={<span>Open</span>}
      businessPicker={<span>Picker</span>} actions={<button>Receive payment</button>} />);
   expect(screen.getByRole('heading', { level: 1, name: 'Receipts' })).toBeVisible();
   for (const text of ['All payments', 'Open', 'Picker']) expect(screen.getByText(text)).toBeVisible();
   expect(screen.getAllByRole('button')).toHaveLength(1);
   expect(screen.queryByRole('link')).not.toBeInTheDocument();
});

it('names the summary card region after its label', () => {
   render(<SummaryCard label='Client summary' header={<h2>Fixture</h2>}><p>Body</p></SummaryCard>);
   expect(screen.getByRole('region', { name: 'Client summary' })).toHaveStyle({ padding: '20px' });
   const card = within(screen.getByRole('region', { name: 'Client summary' }));
   expect(card.getByRole('heading', { name: 'Fixture' })).toBeVisible();
   expect(card.getByText('Body')).toBeVisible();
});

it('makes the hero value larger and explains a focusable tile in a tooltip', async () => {
   render(
      <StatTileGroup>
         <StatTile hero title='Current balance' value='$290.00' note='Due soon' explanation='What is owed.' />
         <StatTile title='Outstanding' value='$10.00' explanation='Unpaid invoices.' />
      </StatTileGroup>
   );
   const hero = screen.getByRole('group', { name: 'Current balance' });
   expect(hero).toHaveAttribute('tabindex', '0');
   expect(hero).toHaveTextContent('Due soon');
   expect(within(hero).getByText('$290.00')).toHaveStyle({ fontSize: '25px' });
   expect(screen.getByText('$10.00')).toHaveStyle({ fontSize: '19px' });
   fireEvent.mouseOver(hero);
   expect(await screen.findByRole('tooltip')).toHaveTextContent('What is owed.');
});

it('pairs detail labels with values and explains a derived amount', async () => {
   render(<DetailSection title='Balances'><DetailRows rows={[['Billable', 'Yes'], ['Total', '$5.00', 'Invoices less payments.']]} /></DetailSection>);
   expect(screen.getByRole('heading', { name: 'Balances' })).toBeVisible();
   expect(screen.getByRole('definition', { name: 'Billable' })).toHaveTextContent('Yes');
   expect(screen.getByText('Yes')).not.toHaveAttribute('tabindex');
   const total = screen.getByText('$5.00');
   expect(total).toHaveAttribute('tabindex', '0');
   fireEvent.mouseOver(total);
   expect(await screen.findByRole('tooltip')).toHaveTextContent('Invoices less payments.');
});

it('drops a trailing colon from detail labels and shows flags as Yes, No or an em dash', () => {
   render(<DetailRows rows={[['Client name:', 'Local client'], ['Active', true], ['Billable :', false], ['Complete', null], ['Count', 0]]} />);
   expect(screen.getAllByRole('term').map(term => term.textContent)).toEqual(['Client name', 'Active', 'Billable', 'Complete', 'Count']);
   expect(screen.getByRole('definition', { name: 'Client name' })).toHaveTextContent(/^Local client$/);
   expect(screen.getByRole('definition', { name: 'Active' })).toHaveTextContent(/^Yes$/);
   expect(screen.getByRole('definition', { name: 'Billable' })).toHaveTextContent(/^No$/);
   expect(screen.getByRole('definition', { name: 'Complete' })).toHaveTextContent(/^—$/);
   expect(screen.getByRole('definition', { name: 'Count' })).toHaveTextContent(/^0$/);
});

it('shows one access-denied notice with a way back to the user’s landing page', () => {
   render(<AccessDeniedNotice accessLevel='Manager'>Only super admins can open this page.</AccessDeniedNotice>);
   expect(screen.getByRole('alert')).toHaveTextContent(/^Only super admins can open this page\.$/);
   expect(screen.getByRole('alert')).toHaveClass('MuiAlert-standardWarning');
   expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/clients');
   expect(screen.getByRole('link', { name: 'Back to home' })).toHaveClass('MuiButton-outlined');
});

it('counts the active filters and clears them', () => {
   const clear = jest.fn();
   const { rerender } = render(<FilterToolbar activeCount={2} onClear={clear}><input aria-label='Search' /></FilterToolbar>);
   expect(screen.getByRole('textbox', { name: 'Search' })).toBeVisible();
   expect(screen.getByText('2 active')).toBeVisible();
   fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
   expect(clear).toHaveBeenCalledTimes(1);

   rerender(<FilterToolbar activeCount={0} onClear={clear} />);
   expect(screen.queryByText(/active/)).not.toBeInTheDocument();
   expect(screen.getByRole('button', { name: 'Clear filters' })).toBeDisabled();

   expect(screen.getByRole('group', { name: 'Filters' })).toHaveClass('MuiPaper-outlined');
   rerender(<FilterToolbar embedded />);
   expect(screen.getByRole('group', { name: 'Filters' })).not.toHaveClass('MuiPaper-root');
   expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('holds the shape of a loading section', () => {
   const { container, rerender } = render(<SectionSkeleton />);
   const skeletons = () => container.querySelectorAll('.MuiSkeleton-rounded');
   expect(screen.getByRole('status', { name: 'Loading' })).toBeVisible();
   expect(skeletons()).toHaveLength(6);

   rerender(<SectionSkeleton tiles={3} rows={2} label='Loading receipts' />);
   expect(screen.getByRole('status', { name: 'Loading receipts' })).toBeVisible();
   expect(skeletons()).toHaveLength(5);
});

it('says why a section is empty and shares the load error', () => {
   render(<EmptyState title='No receipts' hint='Choose another business.' />);
   expect(screen.getByText('No receipts')).toBeVisible();
   expect(screen.getByText('Choose another business.')).toBeVisible();
   expect(LoadError).toBe(SharedLoadError);
});
