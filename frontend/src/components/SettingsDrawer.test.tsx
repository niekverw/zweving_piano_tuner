import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import AppHeader from './AppHeader';
import SettingsDrawer from './SettingsDrawer';
import { DEFAULT_SETTINGS, useSettings } from '../stores/settings';
import { useSettingsPanel, type SettingsSection } from '../stores/settingsPanel';
import { useInputStore } from '../stores/input';
import { DEFAULT_SELECTION, type ChannelChoice } from '../audio/mic';

const Shell = () => { const open = useSettingsPanel((s) => s.open); return open && <SettingsDrawer request={open} />; };
const show = (at: SettingsSection | null) => { render(<Shell />); act(() => useSettingsPanel.getState().show(at)); };
const panel = () => screen.queryByRole('complementary', { name: 'Settings' });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => { useSettings.setState({ ...DEFAULT_SETTINGS }); vi.stubGlobal('navigator', { mediaDevices: undefined }); });
afterEach(() => { useSettingsPanel.getState().close(); vi.unstubAllGlobals(); });

describe('settings', () => {
  it('takes and stores a chosen microphone and channel at once, without opening the microphone; Close closes', async () => {
    const getUserMedia = vi.fn();
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia, enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'usb', label: 'USB input' }] } });
    useInputStore.setState({ active: { label: 'Built-in', deviceId: 'built-in', channels: 2, chosen: DEFAULT_SELECTION, processingOn: [] } });
    show(null);
    await screen.findByRole('option', { name: 'USB input' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Input' }), { target: { value: 'usb' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Channel' }), { target: { value: '2' } });
    expect(JSON.parse(localStorage.getItem('pianotuner.input')!)).toEqual({ deviceId: 'usb', channel: '2', label: 'USB input' });
    const later = () => screen.queryByText('This input is used the next time you press Start mic.');
    expect(later()).toBeInTheDocument();
    const choose = (deviceId: string | null, channel: ChannelChoice) => act(() => useInputStore.getState().select({ deviceId, channel }));
    choose(null, 'mix');
    expect(later()).toBeNull();
    choose(null, '1');
    expect(later()).toBeInTheDocument();
    act(() => useInputStore.setState((s) => ({ active: { ...s.active!, chosen: { deviceId: 'built-in', channel: '1' } } })));
    expect(later()).toBeInTheDocument();
    expect(getUserMedia).not.toHaveBeenCalled();
    press('Close');
    expect(panel()).toBeNull();
  });

  it('open at the section that is asked for, also when they are open already, and keep what was changed', () => {
    show('tuning');
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Microphone', 'Tuning', 'Recording', 'Keyboard']);
    expect(screen.getByRole('heading', { name: 'Tuning' })).toHaveFocus();
    fireEvent.click(screen.getByRole('checkbox', { name: /^Single-key shortcuts/ }));
    act(() => useSettingsPanel.getState().show('microphone'));
    expect(screen.getByRole('heading', { name: 'Microphone' })).toHaveFocus();
    expect(screen.getByRole('checkbox', { name: /^Single-key shortcuts/ })).not.toBeChecked();
  });

  it('beside the page are closed by the header button, which is on meanwhile, or by Escape, not by a Close of their own', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('min-width: 1280px'), addEventListener: () => {}, removeEventListener: () => {} }));
    render(<MemoryRouter><AppHeader /><Shell /></MemoryRouter>);
    const button = screen.getByRole('button', { name: 'Settings' });
    const click = () => { button.focus(); fireEvent.click(button); };
    click();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveAttribute('data-on');
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    // Asking for a section from elsewhere goes there and leaves them open.
    fireEvent.click(screen.getByRole('button', { name: /open settings$/ }));
    expect(screen.getByRole('heading', { name: 'Microphone' })).toHaveFocus();
    click();
    expect(panel()).toBeNull();
    expect(button).not.toHaveAttribute('data-on');
    click();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(panel()).toBeNull();
    expect(button).toHaveFocus();
  });

  it('leave out the single-key shortcuts on a phone', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    show(null);
    expect(screen.queryByRole('checkbox', { name: /shortcuts/ })).toBeNull();
  });
});
