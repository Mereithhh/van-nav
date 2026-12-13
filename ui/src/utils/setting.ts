export type JumpTarget = 'blank' | 'self';
export type NetworkMode = 'external' | 'internal';

export const toggleJumpTarget = (): JumpTarget => {
  const current = getJumpTarget();
  const next: JumpTarget = current === 'blank' ? 'self' : 'blank';
  setJumpTarget(next);
  window.localStorage.setItem('userSetJumpTarget', 'true');
  return next;
};

export const setJumpTarget = (target: JumpTarget) => {
  window.localStorage.setItem('jumpTarget', target);
};

export const getJumpTarget = (): JumpTarget => {
  const saved = window.localStorage.getItem('jumpTarget');
  if (saved === 'self' || saved === 'blank') {
    return saved;
  }
  return 'blank';
};

export const initServerJumpTargetConfig = (setting: any) => {
  if (!setting) return;
  const serverTarget: JumpTarget =
    setting.jumpTargetBlank === false ? 'self' : 'blank';
  const prevServerTarget = window.localStorage.getItem('serverJumpTarget');
  const userOverrode = window.localStorage.getItem('userSetJumpTarget') === 'true';

  if (!userOverrode || prevServerTarget !== serverTarget) {
    setJumpTarget(serverTarget);
    window.localStorage.setItem('serverJumpTarget', serverTarget);
    if (prevServerTarget && prevServerTarget !== serverTarget) {
      window.localStorage.removeItem('userSetJumpTarget');
    }
  }
};

export const getNetworkMode = (): NetworkMode => {
  const saved = window.localStorage.getItem('networkMode');
  return saved === 'internal' ? 'internal' : 'external';
};

export const setNetworkMode = (mode: NetworkMode) => {
  window.localStorage.setItem('networkMode', mode);
};
