import { useEffect, useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import GeneralDialog from './GeneralDialog';
import ConfirmDialog from './ConfirmDialog';
import FormActions from '../Design/FormActions';

const dialogButtons = dialog => within(dialog).getAllByRole('button').map(button => button.textContent);

describe('GeneralDialog', () => {
   it('keeps its legacy Cancel row for a form without FormActions', async () => {
      const close = jest.fn();
      render(<GeneralDialog dialogTitle='Add client' openDialogWindow onClose={close}><label>Name<input /></label></GeneralDialog>);
      const dialog = await screen.findByRole('dialog', { name: 'Add client' });
      expect(dialogButtons(dialog)).toEqual(['Cancel']);
      const cancel = within(dialog).getByRole('button', { name: 'Cancel' });
      expect(cancel.closest('.MuiDialogActions-root')).not.toBeNull();
      expect(cancel).toHaveClass('MuiButton-text');
      fireEvent.click(cancel);
      expect(close).toHaveBeenCalledTimes(1);
   });

   it('drops its legacy Cancel row while a FormActions is mounted, and FormActions cancels through it', async () => {
      const close = jest.fn();
      const migrated = <GeneralDialog dialogTitle='Add client' openDialogWindow onClose={close}><FormActions primaryLabel='Save client' /></GeneralDialog>;
      const { rerender } = render(migrated);
      expect(dialogButtons(await screen.findByRole('dialog', { name: 'Add client' }))).toEqual(['Cancel', 'Save client']);

      // Once the FormActions unmounts (an unmigrated form takes its place), the legacy row comes back.
      rerender(<GeneralDialog dialogTitle='Add client' openDialogWindow onClose={close}><p>Plain form</p></GeneralDialog>);
      expect(dialogButtons(screen.getByRole('dialog', { name: 'Add client' }))).toEqual(['Cancel']);

      rerender(migrated);
      const dialog = screen.getByRole('dialog', { name: 'Add client' });
      expect(dialogButtons(dialog)).toEqual(['Cancel', 'Save client']);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      expect(close).toHaveBeenCalledTimes(1);
   });

   it('renders a registered FormActions in DialogActions, outside the scrolling content, and still submits the form', async () => {
      const save = jest.fn(event => event.preventDefault());
      render(
         <GeneralDialog dialogTitle='Add client' openDialogWindow>
            <form onSubmit={save}>
               <label>Name<input /></label>
               <FormActions primaryLabel='Save client' />
            </form>
         </GeneralDialog>
      );
      const dialog = await screen.findByRole('dialog', { name: 'Add client' });
      const form = dialog.querySelector('form');
      const saveButton = within(dialog).getByRole('button', { name: 'Save client' });
      const cancelButton = within(dialog).getByRole('button', { name: 'Cancel' });
      for (const button of [saveButton, cancelButton]) {
         expect(button.closest('.MuiDialogActions-root')).not.toBeNull();
         expect(button.closest('.MuiDialogContent-root')).toBeNull();
      }
      expect(form).toContainElement(screen.getByLabelText('Name'));
      expect(form).not.toContainElement(saveButton);
      expect(saveButton.form).toBe(form);

      fireEvent.click(saveButton);
      expect(save).toHaveBeenCalledTimes(1);
   });

   it('shows the buttons once, only in DialogActions, and mounts a stateful extra once', async () => {
      const save = jest.fn(event => event.preventDefault());
      const mounts = jest.fn();
      const Extra = () => {
         const [count] = useState(0);
         useEffect(() => { mounts(); }, []);
         return <span>Extra {count}</span>;
      };
      render(
         <GeneralDialog dialogTitle='Add client' openDialogWindow>
            <form onSubmit={save}><FormActions primaryLabel='Save client' extra={<Extra />} /></form>
         </GeneralDialog>
      );
      const dialog = screen.getByRole('dialog', { name: 'Add client' });
      expect(dialogButtons(dialog)).toEqual(['Cancel', 'Save client']);
      const actions = dialog.querySelector('.MuiDialogActions-root');
      expect(within(actions).getAllByRole('button')).toHaveLength(2);
      expect(dialog.querySelector('.MuiDialogContent-root').querySelectorAll('button')).toHaveLength(0);
      expect(within(dialog).getAllByText('Extra 0')).toHaveLength(1);
      expect(mounts).toHaveBeenCalledTimes(1);

      fireEvent.click(within(dialog).getByRole('button', { name: 'Save client' }));
      expect(save).toHaveBeenCalledTimes(1);
      expect(mounts).toHaveBeenCalledTimes(1);
   });

   it('keeps a form\'s own id when tying the footer to it', async () => {
      const save = jest.fn(event => event.preventDefault());
      render(
         <GeneralDialog dialogTitle='Add client' openDialogWindow>
            <form id='client-form' onSubmit={save}><FormActions primaryLabel='Save client' /></form>
         </GeneralDialog>
      );
      const saveButton = within(await screen.findByRole('dialog', { name: 'Add client' })).getByRole('button', { name: 'Save client' });
      expect(saveButton).toHaveAttribute('form', 'client-form');
      fireEvent.click(saveButton);
      expect(save).toHaveBeenCalledTimes(1);
   });

   it('follows the form when its id changes while the dialog stays open', async () => {
      const save = jest.fn(event => event.preventDefault());
      const hosted = formId => (
         <GeneralDialog dialogTitle='Add client' openDialogWindow>
            <form id={formId} onSubmit={save}><label>Name<input /></label><FormActions primaryLabel='Save client' /></form>
         </GeneralDialog>
      );
      const { rerender } = render(hosted('client-form-1'));
      const dialog = await screen.findByRole('dialog', { name: 'Add client' });
      expect(within(dialog).getByRole('button', { name: 'Save client' })).toHaveAttribute('form', 'client-form-1');

      rerender(hosted('client-form-2'));
      const saveButton = within(screen.getByRole('dialog', { name: 'Add client' })).getByRole('button', { name: 'Save client' });
      expect(saveButton).toHaveAttribute('form', 'client-form-2');
      expect(saveButton.form).toBe(dialog.querySelector('form'));
      fireEvent.click(saveButton);
      expect(save).toHaveBeenCalledTimes(1);
   });

   it('follows a form id change even when the FormActions itself does not rerender', async () => {
      const save = jest.fn(event => event.preventDefault());
      const actions = <FormActions primaryLabel='Save client' />;
      const hosted = formId => (
         <GeneralDialog dialogTitle='Add client' openDialogWindow>
            <form id={formId} onSubmit={save}>{actions}</form>
         </GeneralDialog>
      );
      const { rerender } = render(hosted('first'));
      await screen.findByRole('dialog', { name: 'Add client' });
      rerender(hosted('second'));
      // The id change is picked up by an observer callback, which runs as a microtask after the commit.
      await waitFor(() => expect(screen.getByRole('button', { name: 'Save client' })).toHaveAttribute('form', 'second'));
      fireEvent.click(screen.getByRole('button', { name: 'Save client' }));
      expect(save).toHaveBeenCalledTimes(1);
   });

   it('is full width by default and honours fullWidth={false}', async () => {
      const { rerender } = render(<GeneralDialog dialogTitle='Wide' openDialogWindow><p>Body</p></GeneralDialog>);
      expect(await screen.findByRole('dialog', { name: 'Wide' })).toHaveClass('MuiDialog-paperFullWidth');
      rerender(<GeneralDialog dialogTitle='Wide' openDialogWindow fullWidth={false}><p>Body</p></GeneralDialog>);
      expect(screen.getByRole('dialog', { name: 'Wide' })).not.toHaveClass('MuiDialog-paperFullWidth');
   });
});

describe('ConfirmDialog', () => {
   const props = { title: 'Delete payment', description: 'Delete the $40.00 payment from Acme?', confirmLabel: 'Delete payment' };

   it('puts Cancel first and a red contained confirm second by default', () => {
      render(<ConfirmDialog {...props} onCancel={() => {}} onConfirm={() => {}} />);
      const dialog = screen.getByRole('dialog', { name: 'Delete payment' });
      expect(dialogButtons(dialog)).toEqual(['Cancel', 'Delete payment']);
      expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveClass('MuiButton-text');
      expect(within(dialog).getByRole('button', { name: 'Delete payment' })).toHaveClass('MuiButton-containedError');
   });

   it('uses confirmColor for a non-destructive confirmation', () => {
      render(<ConfirmDialog title='Finalize invoice' description='Finalize invoice 12 for Acme?' confirmLabel='Finalize' confirmColor='primary' onCancel={() => {}} onConfirm={() => {}} />);
      const confirm = screen.getByRole('button', { name: 'Finalize' });
      expect(confirm).toHaveClass('MuiButton-containedPrimary');
      expect(confirm).not.toHaveClass('MuiButton-containedError');
   });

   it('disables both buttons and ignores Escape while busy', () => {
      const cancel = jest.fn();
      const confirm = jest.fn();
      render(<ConfirmDialog {...props} busy onCancel={cancel} onConfirm={confirm} />);
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Delete payment' })).toBeDisabled();
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      expect(cancel).not.toHaveBeenCalled();
      expect(confirm).not.toHaveBeenCalled();
   });

   it('confirmDisabled disables only the confirm; Cancel and Escape still cancel', () => {
      const cancel = jest.fn();
      const confirm = jest.fn();
      render(<ConfirmDialog {...props} confirmDisabled onCancel={cancel} onConfirm={confirm} />);
      const confirmButton = screen.getByRole('button', { name: 'Delete payment' });
      expect(confirmButton).toBeDisabled();
      expect(confirmButton).not.toHaveAttribute('aria-busy');
      fireEvent.click(confirmButton);
      expect(confirm).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
      expect(cancel).toHaveBeenCalledTimes(2);
   });

   it('busy still disables both buttons when confirmDisabled is false', () => {
      render(<ConfirmDialog {...props} busy confirmDisabled={false} onCancel={() => {}} onConfirm={() => {}} />);
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Delete payment' })).toBeDisabled();
   });

   it('calls back from both buttons when not busy', () => {
      const cancel = jest.fn();
      const confirm = jest.fn();
      render(<ConfirmDialog {...props} onCancel={cancel} onConfirm={confirm} />);
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete payment' }));
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(confirm).toHaveBeenCalledTimes(1);
   });

   it('cancelLabel renames the dismiss button, which keeps its tier, place and callback', () => {
      const cancel = jest.fn();
      render(<ConfirmDialog title='Cancel unissued receipt' description='Cancel receipt #9?' confirmLabel='Yes, cancel receipt' cancelLabel='Keep receipt' onCancel={cancel} onConfirm={() => {}} />);
      const dialog = screen.getByRole('dialog', { name: 'Cancel unissued receipt' });
      expect(dialogButtons(dialog)).toEqual(['Keep receipt', 'Yes, cancel receipt']);
      const keep = within(dialog).getByRole('button', { name: 'Keep receipt' });
      expect(keep).toHaveClass('MuiButton-text');
      fireEvent.click(keep);
      expect(cancel).toHaveBeenCalledTimes(1);
   });
});
