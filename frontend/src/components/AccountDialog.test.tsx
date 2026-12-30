import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  signIn: vi.fn(), signUp: vi.fn(), changePassword: vi.fn(), getSessions: vi.fn(async () => []),
}));

import * as api from '../api/client';
import { useAccount } from '../stores/account';
import AccountDialog from './AccountDialog';
import Dialog from './Dialog';

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = (name: string) => fireEvent.submit(screen.getByRole('button', { name }).closest('form')!);

describe('the account dialog', () => {
  beforeEach(() => { useAccount.setState({ username: null, dialog: null }); vi.clearAllMocks(); });

  it('signs in and goes on with what was asked; a refusal is said and what was typed stays', async () => {
    const then = vi.fn();
    useAccount.getState().askToSignIn('Why.', then);
    render(<AccountDialog />);
    expect(screen.getByText('Why.')).toBeInTheDocument();
    expect(screen.getByLabelText('Username')).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'current-password');
    type('Username', 'anna');
    type('Password', 'secret1');
    vi.mocked(api.signIn).mockRejectedValueOnce(new api.ApiError(429, 'Too many tries. Wait a while and try again.'));
    submit('Sign in');
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many tries. Wait a while and try again.');
    expect(screen.getByLabelText('Username')).toHaveValue('anna');
    vi.mocked(api.signIn).mockResolvedValueOnce({ username: 'anna' });
    submit('Sign in');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(useAccount.getState().username).toBe('anna');
    expect(then).toHaveBeenCalledTimes(1);
  });

  it('creates an account from the same form', async () => {
    useAccount.getState().askToSignIn();
    render(<AccountDialog />);
    type('Username', 'anna');
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByLabelText('Username')).toHaveValue('anna');
    expect(screen.getByLabelText('Password')).toHaveAttribute('autocomplete', 'new-password');
    type('Password', 'secret1');
    vi.mocked(api.signUp).mockRejectedValueOnce(new api.ApiError(409, 'That username is taken.'));
    submit('Create account');
    expect(await screen.findByRole('alert')).toHaveTextContent('That username is taken.');
    expect(api.signUp).toHaveBeenCalledWith('anna', 'secret1');
  });

  it('changes the password, and names the account to password managers', async () => {
    useAccount.setState({ username: 'anna', dialog: { kind: 'password' } });
    render(<AccountDialog />);
    expect(document.querySelector('input[autocomplete=username]')).toHaveValue('anna');
    type('Current password', 'old one');
    type('New password', 'new one');
    vi.mocked(api.changePassword).mockResolvedValueOnce(undefined);
    submit('Change password');
    expect(await screen.findByRole('status')).toHaveTextContent('You’re signed out in every other browser.');
    expect(api.changePassword).toHaveBeenCalledWith('old one', 'new one');
  });

  it('opens over another dialog, and Escape closes only the one on top', () => {
    const closeBelow = vi.fn();
    useAccount.getState().askToSignIn();
    render(<><Dialog title="Below" onClose={closeBelow}>x</Dialog><AccountDialog /></>);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Sign in' })).toBeNull();
    expect(closeBelow).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(closeBelow).toHaveBeenCalledTimes(1);
  });
});
