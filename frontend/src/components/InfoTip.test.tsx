import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import InfoTip from './InfoTip';

describe('InfoTip', () => {
  it('shows nothing until asked, then the text, by tap, and hides it on Escape', () => {
    render(<InfoTip text="Because the strings are stiff." label="Why" />);
    expect(screen.queryByRole('tooltip')).toBeNull();
    const b = screen.getByRole('button', { name: 'Why' });
    fireEvent.click(b);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Because the strings are stiff.');
    expect(b).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(b, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('opens on keyboard focus and closes on blur', () => {
    render(<InfoTip text="Hello" />);
    const b = screen.getByRole('button');
    fireEvent.focus(b);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.blur(b);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
  it('a tap opens it although hover and focus arrive before the click, and a second tap closes it', () => {
    render(<InfoTip text="Hello" />);
    const b = screen.getByRole('button');
    const tap = () => { fireEvent.pointerDown(b, { pointerType: 'touch' }); fireEvent.mouseEnter(b.parentElement!); fireEvent.focus(b); fireEvent.click(b); };
    tap();
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    tap();
    expect(screen.queryByRole('tooltip')).toBeNull();
  });
});
