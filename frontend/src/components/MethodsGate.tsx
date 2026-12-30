import React, { useEffect } from 'react';
import { useMethodCatalogue } from '../methods';
import { Block, Loading } from './Block';

/**
 * Shows its children once the method list (names, texts, order, flags) has arrived from the backend, so
 * every page can read it synchronously. If it cannot be loaded the pages would show nothing useful: say so.
 */
const MethodsGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const status = useMethodCatalogue((s) => s.status);
  const load = useMethodCatalogue((s) => s.load);
  useEffect(() => { void load(); }, [load]);

  if (status === 'ready') return <>{children}</>;
  if (status === 'failed') {
    return (
      <div className="px-(--size-gutter) py-8">
        <Block
          title="The list of methods couldn’t be loaded"
          failed
          heading="h1"
          className="max-w-xl"
          actions={<button type="button" className="btn btn-primary" onClick={() => { useMethodCatalogue.setState({ status: 'idle' }); void load(); }}>Try again</button>}
        >
          Check your connection, then try again.
        </Block>
      </div>
    );
  }
  return <Loading label="Loading…" className="px-(--size-gutter) py-8" />;
};

export default MethodsGate;
