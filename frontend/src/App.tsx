import React, { useEffect } from 'react';
import { Link, Navigate, Outlet, Route, Routes } from 'react-router';
import AppHeader from './components/AppHeader';
import AccountDialog from './components/AccountDialog';
import PianoDialogs from './components/PianoDialogs';
import SettingsDrawer from './components/SettingsDrawer';
import FailureToast from './components/FailureToast';
import PianosPage from './features/pianos/PianosPage';
import PianoRoute from './features/pianos/PianoRoute';
import RecordingPanel from './features/record/RecordingPanel';
import AnalysisPanel from './features/analysis/AnalysisPanel';
import TunePage from './features/tune/TunePage';
import HowToTune from './features/tune/howto/HowToTune';
import HelpWindow from './features/help/HelpWindow';
import MethodsGate from './components/MethodsGate';
import { Block } from './components/Block';
import { useAccount } from './stores/account';
import { useInputStore } from './stores/input';
import { useSettingsPanel } from './stores/settingsPanel';
import { useHelp } from './shared/useHelp';
import { useWakeLock } from './shared/useWakeLock';

const Shell: React.FC = () => {
  const loadAccount = useAccount((s) => s.load);
  useEffect(() => { void loadAccount(); }, [loadAccount]);
  const settings = useSettingsPanel((s) => s.open);
  const { open: help } = useHelp();
  useWakeLock(useInputStore((s) => s.active !== null));
  return (
  <div className="shell min-h-dvh flex flex-col">
    <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-page focus:p-3 focus:underline">Skip to content</a>
    <AppHeader />
    <div id="main" tabIndex={-1} className={`flex-1 min-h-0 flex flex-col outline-none! ${settings ? 'beside-settings' : ''}`}>
      <Outlet />
    </div>
    {settings && <SettingsDrawer request={settings} />}
    {help && <HelpWindow open={help} Guide={HowToTune} />}
    <PianoDialogs />
    <AccountDialog />
    <FailureToast />
  </div>
  );
};

const NotFound: React.FC = () => (
  <div className="px-(--size-gutter) py-8">
    <Block title="This page doesn’t exist" heading="h1" className="max-w-xl" actions={<Link to="/" className="btn btn-primary">All pianos</Link>}>
      Check the address for typos.
    </Block>
  </div>
);

const App: React.FC = () => (
  <Routes>
    <Route element={<Shell />}>
      <Route index element={<PianosPage />} />
      <Route path="pianos" element={<Navigate to="/" replace />} />
      <Route path="pianos/:id" element={<PianoRoute />}>
        <Route index element={<Navigate to="record" replace />} />
        <Route path="record" element={<RecordingPanel />} />
        <Route path="analysis" element={<MethodsGate><AnalysisPanel /></MethodsGate>} />
        <Route path="tune" element={<MethodsGate><TunePage /></MethodsGate>} />
      </Route>
      <Route path="*" element={<NotFound />} />
    </Route>
  </Routes>
);

export default App;
