import { normalizeBaseUrl, VanNavApiError } from '@van-nav/contracts';
import { createClientFromConfig, saveExtensionConfig, validateServer, type ExtensionConfig } from './storage.ts';

class PairingError extends Error {}

function serverAddress(value: string) {
  const baseUrl = normalizeBaseUrl(value);
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new PairingError('请填写完整的 Van Nav 服务地址');
  }
  if (!/^https?:\/\//i.test(baseUrl) || url.username || url.password || url.search || url.hash) {
    throw new PairingError('请填写完整的 Van Nav 服务地址');
  }
  try {
    validateServer(baseUrl);
  } catch (error) {
    throw new PairingError((error as Error).message);
  }
  return baseUrl;
}

export function parsePairing(raw: string) {
  let data: { baseUrl?: unknown; token?: unknown } | null;
  try {
    data = JSON.parse(raw);
  } catch {
    // A JSON parser error can contain the pasted token.
    throw new PairingError('配对 JSON 格式有误，请从后台重新复制完整内容');
  }
  if (typeof data?.baseUrl !== 'string' || !data.baseUrl.trim() ||
      typeof data.token !== 'string' || !data.token.trim()) {
    throw new PairingError('配对 JSON 需要非空的 baseUrl 和 token 字符串');
  }
  return { baseUrl: serverAddress(data.baseUrl), token: data.token.trim() };
}

export function pairingMessage(error: unknown) {
  if (error instanceof PairingError) return error.message;
  if (error instanceof VanNavApiError && [401, 403].includes(error.status)) {
    return '认证失败，请检查 API Token 是否有效';
  }
  return '无法连接，请检查服务地址、令牌、证书和网络';
}

// Only commit credentials after the authenticated endpoint returns a valid payload.
export async function connectAndSave(config: ExtensionConfig) {
  const candidate = {
    ...config, baseUrl: serverAddress(config.baseUrl), token: config.token.trim(),
    syncRootFolderName: config.syncRootFolderName.trim(),
  };
  if (!candidate.token) throw new PairingError('请填写 API 令牌');
  if (!candidate.syncRootFolderName) throw new PairingError('请填写同步目录名');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  const all = await createClientFromConfig(candidate, controller.signal)
    .getAdminAll().finally(() => clearTimeout(timeout));
  if (!all?.setting || !Array.isArray(all.catelogs) || !Array.isArray(all.tools)) {
    throw new PairingError('服务未返回有效的 Van Nav 数据');
  }
  const saved = await saveExtensionConfig(candidate);
  return { saved, all };
}
