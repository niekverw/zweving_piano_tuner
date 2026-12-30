import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import PianoKeyboard, { computeLayout } from './PianoKeyboard';

describe('layout', () => {
  it('fits all 88 keys into 864 px, so nothing scrolls at 1024 px with the step buttons', () => {
    const l = computeLayout(21, 108, 864);
    expect(l.whites).toHaveLength(52);
    expect(l.blacks).toHaveLength(36);
    expect(l.totalWidth).toBeLessThanOrEqual(864 + 0.001);
    expect(l.whiteWidth).toBeGreaterThan(16);
  });

  it('scrolls instead of shrinking keys below 14 px', () => {
    const l = computeLayout(21, 108, 230);
    expect(l.whiteWidth).toBe(14);
    expect(l.totalWidth).toBeGreaterThan(230);
  });
});

describe('PianoKeyboard', () => {
  it('renders every key with its note name and state', () => {
    render(<PianoKeyboard keyStatuses={{ 60: 'done', 61: 'suspect' }} notMeasuredNotes={new Set([63])} />);
    expect(screen.getAllByRole('button', { name: /^[A-G]#?-?\d, / })).toHaveLength(88);
    expect(screen.getByRole('button', { name: 'C4, recording OK' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'C#4, recording doubtful' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'D#4, not measured' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'A0, not recorded' })).toBeInTheDocument();
  });

  it('marks the selected key with aria-pressed, a ring and a note tag, keeping its status fill', () => {
    const { container } = render(<PianoKeyboard keyStatuses={{ 60: 'suspect' }} selectedMidi={60} />);
    expect(container.querySelectorAll('.pkey-tag')).toHaveLength(1);
    expect(container.querySelector('.pkey-tag')).toHaveTextContent('C4');
    expect(screen.getByRole('button', { name: 'C4, recording doubtful' })).toHaveAttribute('title', 'C4: recording doubtful');
    expect(screen.getByRole('button', { name: 'C4, recording doubtful' }).className).toMatch(/pkey-doubtful/);
    const key = screen.getByRole('button', { name: 'C4, recording doubtful' });
    expect(key).toHaveAttribute('aria-pressed', 'true');
    expect(key).toHaveAttribute('data-state', 'doubtful');
    expect(key.className).toMatch(/pkey-selected/);
  });

  it('selects on click', () => {
    const onKeyClick = vi.fn();
    render(<PianoKeyboard onKeyClick={onKeyClick} />);
    fireEvent.click(screen.getByRole('button', { name: /^E4/ }));
    expect(onKeyClick).toHaveBeenCalledWith(64);
  });

  it('has previous and next buttons, as high as the keys, that step one note', () => {
    const onKeyClick = vi.fn();
    render(<PianoKeyboard selectedMidi={60} onKeyClick={onKeyClick} />);
    const prev = screen.getByRole('button', { name: 'Previous note, B3' });
    const next = screen.getByRole('button', { name: 'Next note, C#4' });
    fireEvent.click(prev);
    fireEvent.click(next);
    expect(onKeyClick.mock.calls).toEqual([[59], [61]]);
  });

  it('disables the buttons at the ends of the range', () => {
    const { rerender } = render(<PianoKeyboard selectedMidi={21} />);
    expect(screen.getByRole('button', { name: /^Previous note/ })).toBeDisabled();
    rerender(<PianoKeyboard selectedMidi={108} />);
    expect(screen.getByRole('button', { name: /^Next note/ })).toBeDisabled();
  });

  it('moves with the arrow keys, Page Up and Down, Home and End', () => {
    const onKeyClick = vi.fn();
    render(<PianoKeyboard selectedMidi={60} onKeyClick={onKeyClick} />);
    const key = screen.getByRole('button', { name: 'C4, not recorded' });
    fireEvent.keyDown(key, { key: 'ArrowRight' });
    fireEvent.keyDown(key, { key: 'ArrowLeft' });
    fireEvent.keyDown(key, { key: 'PageUp' });
    fireEvent.keyDown(key, { key: 'PageDown' });
    fireEvent.keyDown(key, { key: 'Home' });
    fireEvent.keyDown(key, { key: 'End' });
    expect(onKeyClick.mock.calls.map((c) => c[0])).toEqual([61, 59, 72, 48, 21, 108]);
  });

  it('keeps only the selected key in the tab order', () => {
    render(<PianoKeyboard selectedMidi={60} />);
    const tabbable = screen.getAllByRole('button').filter((b) => b.getAttribute('tabindex') === '0' && b.dataset.midi);
    expect(tabbable).toHaveLength(1);
    expect(tabbable[0]).toHaveAttribute('data-midi', '60');
  });
});

describe('marks: a state is never told by colour alone', () => {
  const mark = (name: string) => screen.getByRole('button', { name }).textContent;

  it('marks doubtful, not measured, estimated and analysing keys, and leaves plain and OK ones bare', () => {
    render(<PianoKeyboard keyStatuses={{ 60: 'done', 61: 'suspect', 62: 'done', 63: 'analyzing', 64: 'suspect' }}
      notMeasuredNotes={new Set([64])} estimatedNotes={new Set([62])} />);
    expect(mark('C4, recording OK')).toBe('');
    expect(mark('C#4, recording doubtful')).toBe('!');
    expect(mark('D4, recording OK, estimated')).toBe('≈');
    expect(mark('D#4, analyzing')).toBe('…');
    expect(mark('E4, not measured')).toBe('×');
    expect(mark('F4, not recorded')).toBe('');
  });

  it('puts a dot on the key being recorded', () => {
    render(<PianoKeyboard selectedMidi={60} recordingMidi={60} />);
    expect(screen.getByRole('button', { name: 'C4, not recorded, recording now' }).querySelector('.kmark-recording')).toBeInTheDocument();
  });

  it('on Tune shows the progress by string and nothing about the recordings', () => {
    const progress = { 60: { tuned: 1, total: 3 }, 61: { tuned: 3, total: 3 }, 62: { tuned: 3, total: 3 }, 63: { tuned: 0, total: 3 } };
    render(<PianoKeyboard progress={progress} keyStatuses={{ 60: 'done', 61: 'done', 62: 'suspect', 63: 'done' }} estimatedNotes={new Set([63])} />);
    const partly = screen.getByRole('button', { name: 'C4, 1 of 3 strings tuned' });
    expect(partly.style.getPropertyValue('--share')).toBe('33%');
    expect(screen.getByRole('button', { name: 'C#4, tuned' }).querySelector('.kmark-tick')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'D4, tuned' }).querySelector('.kmark-tick')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'D#4, not started' })).toBeEmptyDOMElement();
  });
});
