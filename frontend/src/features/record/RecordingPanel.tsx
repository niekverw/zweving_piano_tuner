import React, { useState } from 'react';
import Dialog from '../../components/Dialog';
import { usePhone } from '../../shared/usePhone';
import TakeField from './TakeField';
import LastResult from './LastResult';
import { useRecordPage } from './useRecordPage';

/** The Record page: the take in the field, and under it the last result. */
const RecordingPanel: React.FC = () => {
  const page = useRecordPage();
  const phone = usePhone();
  const [details, setDetails] = useState(false);

  if (!page.piano) return <p className="px-(--size-gutter) py-6 text-ink-soft">Choose a piano to start recording.</p>;

  const result = <LastResult {...page.last} />;

  return (
    <>
      <TakeField page={page} onDetails={() => setDetails(true)} />
      {!phone && result}
      {phone && details && <Dialog title="Details" onClose={() => setDetails(false)} closeButton><div className="-mx-5 [--size-gutter:20px]">{result}</div></Dialog>}
    </>
  );
};

export default RecordingPanel;
