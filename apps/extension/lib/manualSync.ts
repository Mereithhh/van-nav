import type { SyncRunResult } from './bookmarkSync.ts';

interface Reply {
  ok: boolean;
  error?: string;
  data?: SyncRunResult;
}

// A manual run asks again only if the worker finds pending deletions.
// It recomputes the plan after confirmation and verifies the same IDs.
export async function manualSync(dryRun = false) {
  const request = async (confirmedDeletes?: string) => {
    const reply = await browser.runtime.sendMessage({
      type: dryRun ? 'SYNC_PREVIEW' : 'SYNC_NOW',
      confirmedDeletes,
    }) as Reply;
    if (!reply?.ok || !reply.data) throw new Error(reply?.error || '同步失败');
    return reply.data;
  };
  const result = await request();
  if (dryRun || result.applied) return result;
  const { toDeleteLocal, toDeleteRemote } = result.plan.summary;
  if (!window.confirm(`本次同步将删除浏览器中的 ${toDeleteLocal} 项、Van Nav 中的 ${toDeleteRemote} 项。确定继续？`)) {
    return;
  }
  const confirmed = await request(result.pendingDeletes);
  if (!confirmed.applied) throw new Error('待删除的项目已变化，请重新预览');
  return confirmed;
}
