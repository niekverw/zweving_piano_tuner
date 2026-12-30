import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import PartialZoomStrip from './PartialZoomStrip';

describe('PartialZoomStrip', () => {
  it('says what it needs when the note has no stored partials or no target', () => {
    render(<PartialZoomStrip analyser={null} storedPartialsHz={null} targetHz={null} f0Hz={null} />);
    expect(screen.getByText(/Needs a recording of this note/)).toBeInTheDocument();
  });
});
