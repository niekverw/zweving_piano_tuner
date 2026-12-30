import { describe, it, expect, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import AppearanceMenu from './AppearanceMenu';
import { useSettings } from '../stores/settings';

afterEach(() => useSettings.getState().set('theme', 'system'));

const open = () => fireEvent.click(screen.getByRole('button', { name: 'Appearance' }));

describe('Appearance in the header', () => {
  it('offers system, light and dark, and keeps the choice', () => {
    render(<AppearanceMenu />);
    open();
    expect(screen.getByRole('radio', { name: 'System' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(useSettings.getState().theme).toBe('dark');
  });

  it('closes on Escape, giving the focus back to its button, and on a press elsewhere', () => {
    render(<><AppearanceMenu /><p>elsewhere</p></>);
    open();
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Light' }), { key: 'Escape' });
    expect(screen.queryByRole('group', { name: 'Appearance' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Appearance' })).toHaveFocus();
    open();
    fireEvent.pointerDown(screen.getByText('elsewhere'));
    expect(screen.queryByRole('group', { name: 'Appearance' })).toBeNull();
  });
});
