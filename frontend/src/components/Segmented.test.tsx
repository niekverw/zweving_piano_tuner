import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import Segmented from './Segmented';

const options = [
  { value: 'a', label: 'Alpha', title: 'The first' },
  { value: 'b', label: 'Beta' },
  { value: 'c', label: 'Gamma' },
] as const;

const Host = ({ onChange, disabled }: { onChange?: (v: string) => void; disabled?: boolean }) => {
  const [value, setValue] = useState<'a' | 'b' | 'c'>('a');
  return <Segmented label="Letter" options={options} value={value} disabled={disabled} onChange={(v) => { setValue(v); onChange?.(v); }} />;
};

const radio = (name: string) => screen.getByRole('radio', { name });

describe('Segmented', () => {
  it('is a named radio group with one checked radio and one Tab stop', () => {
    render(<Host />);
    expect(screen.getByRole('radiogroup', { name: 'Letter' })).toBeInTheDocument();
    expect(radio('Alpha')).toHaveAttribute('aria-checked', 'true');
    expect(radio('Alpha')).toHaveAttribute('tabindex', '0');
    expect(radio('Alpha')).toHaveAttribute('title', 'The first');
    expect(radio('Beta')).toHaveAttribute('tabindex', '-1');
  });

  it('a click and the arrow keys move the choice, wrapping round, with the focus', () => {
    const onChange = vi.fn();
    render(<Host onChange={onChange} />);
    fireEvent.click(radio('Beta'));
    expect(radio('Beta')).toHaveAttribute('aria-checked', 'true');
    fireEvent.keyDown(radio('Beta'), { key: 'ArrowRight' });
    fireEvent.keyDown(radio('Gamma'), { key: 'ArrowDown' });
    expect(radio('Alpha')).toHaveAttribute('aria-checked', 'true');
    expect(radio('Alpha')).toHaveFocus();
    fireEvent.keyDown(radio('Alpha'), { key: 'ArrowLeft' });
    expect(onChange.mock.calls.map((c) => c[0])).toEqual(['b', 'c', 'a', 'c']);
  });
});
