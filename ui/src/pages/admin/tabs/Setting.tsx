import { Button, Card, Divider, Form, Input, message, Select, Spin, Switch } from "antd";
import { useCallback, useEffect } from "react";
import { fetchUpdateSetting, fetchUpdateSiteConfig, fetchUpdateUser } from "../../../utils/api";
import { useData } from "../hooks/useData";

export interface SettingProps {}

export const Setting: React.FC<SettingProps> = () => {
  const { store, loading, reload } = useData();
  const [userForm] = Form.useForm();
  const [settingForm] = Form.useForm();

  useEffect(() => {
    if (store?.user) {
      userForm.setFieldsValue(store.user);
    }
    if (store?.setting) {
      settingForm.setFieldsValue({
        defaultTheme: "auto",
        enableSearchEngine: true,
        jumpTargetBlank: true,
        ...store.setting,
        noImageMode: Boolean(store?.siteConfig?.noImageMode),
        compactMode: Boolean(store?.siteConfig?.compactMode),
      });
    }
  }, [store, userForm, settingForm]);

  const handleUpdateUser = useCallback(
    async (values: any) => {
      try {
        await fetchUpdateUser({ ...values, id: store?.user?.id });
        message.success("修改成功!");
      } catch (err) {
        message.warning("修改失败!");
      } finally {
        reload();
      }
    },
    [reload, store]
  );

  const handleUpdateWebSite = useCallback(
    async (values: any) => {
      try {
        const { noImageMode, compactMode, ...settingValues } = values;
        await Promise.all([
          fetchUpdateSetting(settingValues),
          fetchUpdateSiteConfig({
            noImageMode: Boolean(noImageMode),
            compactMode: Boolean(compactMode),
          }),
        ]);
        message.success("保存成功!");
      } catch (err) {
        message.warning("保存失败!");
      } finally {
        reload();
      }
    },
    [reload]
  );

  return (
    <div className="overflow-auto">
      <Card title="修改用户信息" style={{ marginBottom: 24 }}>
        <Spin spinning={loading}>
          <Form
            onFinish={handleUpdateUser}
            initialValues={store?.user ?? {}}
            form={userForm}
            labelCol={{ span: 6 }}
          >
            <Form.Item
              label="用户名"
              name="name"
              required
              rules={[{ required: true, message: "请输入用户名" }]}
            >
              <Input placeholder="请输入新用户名" />
            </Form.Item>
            <Form.Item
              label="密码"
              name="password"
              required
              rules={[{ required: true, message: "请输入密码" }]}
            >
              <Input.Password placeholder="请输入新密码" />
            </Form.Item>
            <Form.Item wrapperCol={{ offset: 6, span: 16 }}>
              <Button type="primary" htmlType="submit">
                提交
              </Button>
            </Form.Item>
          </Form>
        </Spin>
      </Card>

      <Card title="网站与功能设置">
        <Spin spinning={loading}>
          <Form
            onFinish={handleUpdateWebSite}
            initialValues={{
              defaultTheme: "auto",
              enableSearchEngine: true,
              jumpTargetBlank: true,
              ...(store?.setting ?? {}),
            }}
            labelCol={{ span: 6 }}
            form={settingForm}
          >
            <Form.Item
              label="网站标题"
              name="title"
              required
              rules={[{ required: true, message: "请输入网站标题" }]}
            >
              <Input placeholder="请输入网站标题" />
            </Form.Item>
            <Form.Item
              label="网站 Favicon"
              name="favicon"
              tooltip="输入 logo 的 URL，支持 png / svg / ico"
              required
              rules={[{ required: true, message: "请输入网站 logo 链接" }]}
            >
              <Input placeholder="请输入网站 logo 链接" />
            </Form.Item>
            <Form.Item label="备案信息" name="govRecord">
              <Input placeholder="可选，公信部备案号" />
            </Form.Item>
            <Form.Item
              label="默认跳转方式"
              name="jumpTargetBlank"
              tooltip="选择点击卡片后默认的打开方式"
            >
              <Select
                options={[
                  { label: "新标签页打开", value: true },
                  { label: "当前页打开", value: false },
                ]}
              />
            </Form.Item>

            <Divider orientation="left" plain>
              外观与主题
            </Divider>

            <Form.Item
              label="默认主题"
              name="defaultTheme"
              tooltip="访客首次访问时使用的主题模式"
            >
              <Select
                options={[
                  { label: "自动（跟随系统）", value: "auto" },
                  { label: "浅色模式", value: "light" },
                  { label: "深色模式", value: "dark" },
                ]}
              />
            </Form.Item>
            <Form.Item
              label="仅跟随系统主题"
              name="disableTimeBasedTheme"
              valuePropName="checked"
              tooltip="关闭 18:00-08:00 定时切换暗色，自动模式仅跟随操作系统 prefers-color-scheme"
            >
              <Switch checkedChildren="开" unCheckedChildren="关" />
            </Form.Item>
            <Form.Item
              label="隐藏主题切换按钮"
              name="hideThemeSwitch"
              valuePropName="checked"
              tooltip="开启后前台右下角不再显示主题切换按钮"
            >
              <Switch checkedChildren="开" unCheckedChildren="关" />
            </Form.Item>
            <Form.Item
              label="隐藏管理员后台卡片"
              name="hideAdmin"
              valuePropName="checked"
              tooltip="开启后前台隐藏管理后台卡片，可直接访问 /admin 进入"
            >
              <Switch checkedChildren="开" unCheckedChildren="关" />
            </Form.Item>
            <Form.Item
              label="隐藏 Github 按钮"
              name="hideGithub"
              valuePropName="checked"
              tooltip="开启后前台右下角隐藏 Github 图标"
            >
              <Switch checkedChildren="开" unCheckedChildren="关" />
            </Form.Item>
            <Form.Item
              label="隐藏跳转方式切换卡片"
              name="hideToggleJumpTarget"
              valuePropName="checked"
              tooltip="开启后前台不再展示“新建窗口/原地跳转”偏好卡片"
            >
              <Switch checkedChildren="开" unCheckedChildren="关" />
            </Form.Item>
            <Form.Item
              label="无图模式"
              name="noImageMode"
              valuePropName="checked"
              tooltip="开启后首页卡片不显示左侧图标"
            >
              <Switch checkedChildren="开" unCheckedChildren="关" />
            </Form.Item>
            <Form.Item
              label="精简模式"
              name="compactMode"
              valuePropName="checked"
              tooltip="开启后卡片收紧内边距并隐藏描述文字"
            >
              <Switch checkedChildren="开" unCheckedChildren="关" />
            </Form.Item>

            <Divider orientation="left" plain>
              搜索、隐私与图标
            </Divider>

            <Form.Item
              label="显示搜索引擎卡片"
              name="enableSearchEngine"
              valuePropName="checked"
              tooltip="在主页搜索时展示百度/Bing/Google 快捷搜索卡片"
            >
              <Switch checkedChildren="开" unCheckedChildren="关" />
            </Form.Item>
            <Form.Item
              label="隐私模式（需登录访问）"
              name="privateMode"
              valuePropName="checked"
              tooltip="开启后未登录访客访问首页会自动跳转到登录页，不会暴露任何工具数据"
            >
              <Switch checkedChildren="开" unCheckedChildren="关" />
            </Form.Item>
            <Form.Item
              label="图标回退模板"
              name="faviconFallback"
              tooltip="抓取网站图标失败时的回退 URL 模板，支持 {host} 占位符，例如 https://icon.horse/icon/{host}；留空默认使用目标站 /favicon.ico"
            >
              <Input placeholder="留空默认 /favicon.ico，或填 https://icon.horse/icon/{host}" />
            </Form.Item>

            <Divider orientation="left" plain>
              PWA 与自定义内容
            </Divider>

            <Form.Item
              label="logo 192x192"
              name="logo192"
              tooltip="192x192 大小的 logo，用于 PWA 安装"
            >
              <Input placeholder="192x192 大小的 logo 链接" />
            </Form.Item>
            <Form.Item
              label="logo 512x512"
              name="logo512"
              tooltip="512x512 大小的 logo，用于 PWA 安装"
            >
              <Input placeholder="512x512 大小的 logo 链接" />
            </Form.Item>
            <Form.Item label="顶部公告文本" name="customHeader">
              <Input placeholder="可选，展示在搜索框上方的一行公告" />
            </Form.Item>
            <Form.Item label="底部版权文本" name="customFooter">
              <Input placeholder="可选，展示在卡片列表底部" />
            </Form.Item>
            <Form.Item
              label="自定义 CSS"
              name="customCSS"
              tooltip="注入到首页 <style> 标签，用于自定义背景、卡片圆角、字体等样式"
            >
              <Input.TextArea
                rows={4}
                placeholder="例如：body { background-size: cover; }"
              />
            </Form.Item>

            <Form.Item wrapperCol={{ offset: 6, span: 16 }}>
              <Button type="primary" htmlType="submit">
                保存设置
              </Button>
            </Form.Item>
          </Form>
        </Spin>
      </Card>
    </div>
  );
};
