import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { useShortcuts, type Shortcuts } from './shortcuts';
import { useSettings, DEFAULT_SETTINGS } from '../stores/settings';

function Probe({ keys }: { keys: Shortcuts }) {
  useShortcuts(keys);
  return (
    <>
      <input aria-label="field" />
      <select aria-label="list"><option>a</option></select>
      <button type="button">press</button>
    </>
  );
}
const press = (key: string, over: object = {}, on: Element = document.body) => fireEvent.keyDown(on, { key, ...over });

beforeEach(() => useSettings.setState({ ...DEFAULT_SETTINGS }));

describe('keyboard shortcuts', () => {
  it('run the action of the key, a letter in either case', () => {
    const next = vi.fn();
    render(<Probe keys={{ n: next }} />);
    press('n');
    press('N');   // caps lock
    press('x');
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('are on unless switched off; off leaves only the named keys', () => {
    const next = vi.fn(), end = vi.fn();
    render(<Probe keys={{ n: next, End: end }} />);
    expect(DEFAULT_SETTINGS.singleKeyShortcuts).toBe(true);
    useSettings.setState({ singleKeyShortcuts: false });
    press('n');
    press('End');
    expect(next).not.toHaveBeenCalled();
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('leave modifier keys, held keys and fields alone', () => {
    const next = vi.fn();
    const { getByLabelText } = render(<Probe keys={{ n: next }} />);
    for (const over of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { repeat: true }]) press('n', over);
    press('n', {}, getByLabelText('field'));
    press('n', {}, getByLabelText('list'));
    expect(next).not.toHaveBeenCalled();
  });

  it('leave Space and Enter to a focused button', () => {
    const go = vi.fn();
    const { getByRole } = render(<Probe keys={{ ' ': go, Enter: go }} />);
    press(' ', {}, getByRole('button'));
    press('Enter', {}, getByRole('button'));
    expect(go).not.toHaveBeenCalled();
    press(' ');
    expect(go).toHaveBeenCalledTimes(1);
  });

  it.each([['dialog', { 'aria-modal': true }], ['menu', { role: 'menu' }]] as const)('do nothing while a %s is open', (_, attributes) => {
    const next = vi.fn();
    render(<><Probe keys={{ n: next }} /><div {...attributes} /></>);
    press('n');
    expect(next).not.toHaveBeenCalled();
  });

  it('give a key to the part that appeared last, and hand it back afterwards', () => {
    const page = vi.fn(), panel = vi.fn();
    const Both = ({ open }: { open: boolean }) => <><Probe keys={{ n: page }} />{open && <Probe keys={{ n: panel }} />}</>;
    const { rerender, unmount } = render(<Both open />);
    press('n');
    rerender(<Both open={false} />);
    press('n');
    expect([panel.mock.calls.length, page.mock.calls.length]).toEqual([1, 1]);
    unmount();
    press('n');
    expect(page).toHaveBeenCalledTimes(1);
  });
});
