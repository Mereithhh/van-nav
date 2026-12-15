import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Compass, Lock } from 'lucide-react';
import { Button, Field, Input } from '@van-nav/ui';
import { api, setAuthToken, setCachedAdminPath } from '../lib/api.ts';
import { useToast } from '../lib/toast.tsx';

export function LoginPage() {
  const navigate = useNavigate();
  const returnTo = useLocation().state?.returnTo;
  const toast = useToast();
  const [name, setName] = useState('admin');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const res = (await api.login(name.trim(), password)) as {
        token: string;
        adminPath?: string;
      };
      setAuthToken(res.token);
      const adminPath = res.adminPath || '/admin';
      setCachedAdminPath(adminPath);
      toast.success('登录成功');
      const resume = typeof returnTo === 'string' &&
        (returnTo === '/' || returnTo.startsWith(`${adminPath}/`));
      navigate(resume ? returnTo : `${adminPath}/tools`, { replace: true });
    } catch (err) {
      toast.error((err as Error).message || '用户名或密码错误');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="vn-surface w-full max-w-sm p-6 sm:p-7 space-y-6">
        <div className="space-y-2 text-center">
          <div className="h-11 w-11 mx-auto rounded-[var(--vn-radius-md)] bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] flex items-center justify-center shadow-[var(--vn-shadow-sm)]">
            <Compass className="h-5 w-5" />
          </div>
          <h1 className="vn-display text-xl font-semibold text-[var(--vn-fg)]">登录 Van Nav</h1>
          <p className="text-xs text-[var(--vn-fg-muted)]">管理书签、多级分类、同步协议与站点外观</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="用户名">
            <Input
              data-testid="login-username"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoComplete="username"
              required
            />
          </Field>
          <Field label="密码">
            <Input
              data-testid="login-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="默认密码为 admin"
              required
            />
          </Field>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={submitting}
            data-testid="login-submit"
            className="w-full"
          >
            <Lock className="h-4 w-4" />
            进入管理后台
          </Button>
        </form>

        <div className="text-center">
          <Link to="/" className="text-xs text-[var(--vn-fg-muted)] hover:text-[var(--vn-accent)]">
            ← 返回导航首页
          </Link>
        </div>
      </div>
    </div>
  );
}
