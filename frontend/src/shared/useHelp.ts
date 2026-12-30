import { useLocation, useNavigate } from 'react-router';

export const HELP_TABS = ['guide', 'about'] as const;
export type HelpTab = (typeof HELP_TABS)[number];

/**
 * The one Help window: the tab it shows, or null while it is closed. Kept in the URL of the page under it (`?help=about`),
 * so that a tab can be linked to. Links to other pages leave it out, so changing page closes it.
 */
export function useHelp() {
  const { search } = useLocation();
  const navigate = useNavigate();
  const asked = new URLSearchParams(search).get('help');
  const put = (tab: HelpTab | null) => {
    const params = new URLSearchParams(search);
    if (tab) params.set('help', tab); else params.delete('help');
    void navigate({ search: params.toString() }, { replace: true });
  };
  return { open: HELP_TABS.find((tab) => tab === asked) ?? null, show: (tab: HelpTab) => put(tab), close: () => put(null) };
}
