import { fireEvent, render, screen } from '@testing-library/react';
import ActorName from './ActorName';

test('shows the creator as name and ID, keeping the tooltip', async () => {
   const { container } = render(<ActorName id={90013} name='Admin Person' />);
   expect(container).toHaveTextContent('Admin Person (ID 90013)');
   fireEvent.mouseOver(screen.getByText('Admin Person'));
   expect(await screen.findByRole('tooltip')).toHaveTextContent('User ID: 90013');
});

test.each([
   [{ id: 7 }, 'Name not recorded (ID 7)'],
   [{ name: 'Admin Person' }, 'Admin Person'],
   [{ id: '' }, 'System']
])('with %j it reads "%s"', (props, text) => {
   const { container } = render(<ActorName {...props} />);
   expect(container.textContent).toBe(text);
});
