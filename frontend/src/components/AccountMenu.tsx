import React from 'react';
import Menu from './Menu';
import { IconAccount } from '../assets/icons';
import { useAccountActions } from '../shared/useAccountActions';
import { useAccount } from '../stores/account';

/** Who is signed in, with what they can do about it; otherwise the way to sign in. */
const AccountMenu: React.FC = () => {
  const username = useAccount((s) => s.username);
  const actions = useAccountActions();
  if (username) {
    return (
      <Menu
        label={`Account of ${username}`}
        trigger={<><IconAccount size={20} className="shrink-0" /><span className="hidden sm:inline truncate max-w-28 2xl:max-w-40">{username}</span></>}
        items={actions}
      />
    );
  }
  return (
    <button type="button" className="btn btn-quiet px-2!" aria-label="Sign in" onClick={() => actions[0].onSelect()}>
      <IconAccount size={20} className="shrink-0" />
      <span className="hidden sm:inline">Sign in</span>
    </button>
  );
};

export default AccountMenu;
