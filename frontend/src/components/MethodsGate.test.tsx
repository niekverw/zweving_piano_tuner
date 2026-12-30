import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import MethodsGate from './MethodsGate';
import { useMethodCatalogue } from '../methods';
import { methodsFixture } from '../test/fixtures';

// The test setup has already loaded the method list module, so the network (fetch) is what is replaced here.
const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

afterEach(() => {
  fetchMock.mockReset();
  useMethodCatalogue.setState({ entries: methodsFixture.methods, status: 'ready' });
});

describe('MethodsGate', () => {
  it('shows its children once the method list is there, and loads it once', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify(methodsFixture), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    useMethodCatalogue.setState({ entries: [], status: 'idle' });
    render(<MethodsGate><p>page</p></MethodsGate>);
    expect(screen.queryByText('page')).toBeNull();
    await act(async () => { await Promise.resolve(); });
    expect(await screen.findByText('page')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/api\/methods$/);
  });

  it('says so, with a retry, when the list cannot be loaded', async () => {
    fetchMock.mockRejectedValue(new Error('down'));
    useMethodCatalogue.setState({ entries: [], status: 'idle' });
    render(<MethodsGate><p>page</p></MethodsGate>);
    expect(await screen.findByText(/list of methods couldn’t be loaded/i)).toBeInTheDocument();
    expect(screen.queryByText('page')).toBeNull();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });
});
