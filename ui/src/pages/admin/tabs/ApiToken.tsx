import {
  Alert,
  Button,
  Card,
  Form,
  Input,
  Modal,
  message,
  Popconfirm,
  Space,
  Spin,
  Table,
  Tag,
  Typography,
} from "antd";
import { useCallback, useMemo, useState } from "react";
import { fetchAddApiToken, fetchDeleteApiToken } from "../../../utils/api";
import { useData } from "../hooks/useData";

export interface ApiTokenProps {}

const MCP_TOOLS = [
  "list_tools",
  "search_tools",
  "add_tool",
  "update_tool",
  "delete_tool",
  "list_catelogs",
  "manage_catelog",
  "check_dead_links",
];

export const ApiToken: React.FC<ApiTokenProps> = () => {
  const [addForm] = Form.useForm();
  const [showAddModel, setShowAddModel] = useState(false);
  const { store, loading, reload } = useData();

  const handleDelete = useCallback(
    async (id: number) => {
      try {
        await fetchDeleteApiToken(id);
        message.success("删除成功!");
      } catch (err) {
        message.warning("删除失败!");
      } finally {
        reload();
      }
    },
    [reload]
  );

  const handleCreate = useCallback(
    async (record: any) => {
      try {
        await fetchAddApiToken(record);
        message.success("添加成功!");
        addForm.resetFields();
      } catch (err) {
        message.warning("添加失败!");
      } finally {
        setShowAddModel(false);
        reload();
      }
    },
    [reload, addForm]
  );

  const mcpEndpoint = `${window.location.origin}/mcp`;
  const sampleToken = store?.tokens?.[0]?.value || "<YOUR_API_TOKEN>";

  const mcpConfigJson = useMemo(() => {
    return JSON.stringify(
      {
        mcpServers: {
          "van-nav": {
            type: "http",
            url: mcpEndpoint,
            headers: {
              Authorization: `Bearer ${sampleToken}`,
            },
          },
        },
      },
      null,
      2
    );
  }, [mcpEndpoint, sampleToken]);

  return (
    <Space direction="vertical" size="large" style={{ width: "100%" }}>
      <Card
        title={`API Token（当前共 ${store?.tokens?.length ?? 0} 条）`}
        extra={
          <Space>
            <Button
              type="primary"
              onClick={() => {
                addForm.resetFields();
                setShowAddModel(true);
              }}
            >
              添加
            </Button>
            <Button onClick={() => reload()}>刷新</Button>
          </Space>
        }
      >
        <Spin spinning={loading}>
          <Table dataSource={store?.tokens || []} rowKey="id" size="small">
            <Table.Column
              title="序号"
              width={60}
              render={(_, __, index) => index + 1}
            />
            <Table.Column title="名称" dataIndex="name" width={160} />
            <Table.Column
              title="Token 值"
              dataIndex="value"
              render={(val) => (
                <div style={{ maxWidth: 360 }}>
                  <Typography.Text copyable ellipsis>
                    {val}
                  </Typography.Text>
                </div>
              )}
            />
            <Table.Column
              title="操作"
              width={80}
              key="action"
              render={(_, record: any) => (
                <Popconfirm
                  onConfirm={() => handleDelete(record.id)}
                  title={`确定要删除 Token ${record.name} 吗？`}
                >
                  <Button type="link" danger>
                    删除
                  </Button>
                </Popconfirm>
              )}
            />
          </Table>
        </Spin>
      </Card>

      <Card title="MCP Server 接入指引（AI Agent 直连）">
        <Space direction="vertical" size="middle" style={{ width: "100%" }}>
          <Alert
            type="info"
            showIcon
            message="Van Nav 原生内置 MCP Server（Streamable HTTP + stdio），复用上方 API Token 鉴权"
            description="接入 Claude Code、Cursor、Antigravity 等 AI Agent 后，可直接对话查询、增删改书签、管理分类或批量检测死链。"
          />
          <div>
            <Typography.Text strong>Streamable HTTP 端点：</Typography.Text>
            <Typography.Text code copyable>
              {mcpEndpoint}
            </Typography.Text>
          </div>
          <div>
            <Typography.Text strong>内置工具（{MCP_TOOLS.length} 个）：</Typography.Text>
            <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
              {MCP_TOOLS.map((t) => (
                <Tag key={t} color="blue">
                  {t}
                </Tag>
              ))}
            </div>
          </div>
          <div>
            <Typography.Text strong>
              客户端配置示例（Claude Code / Cursor / Antigravity）：
            </Typography.Text>
            <Typography.Paragraph
              copyable={{ text: mcpConfigJson }}
              style={{
                marginTop: 8,
                background: "#f6f8fa",
                padding: 12,
                borderRadius: 6,
                fontFamily: "monospace",
                fontSize: 12,
                whiteSpace: "pre-wrap",
                marginBottom: 0,
              }}
            >
              {mcpConfigJson}
            </Typography.Paragraph>
          </div>
          <div>
            <Typography.Text type="secondary">
              本地直连 SQLite（stdio 模式）：
              <Typography.Text code>van-nav --mcp-stdio --db ./data/nav.db</Typography.Text>
            </Typography.Text>
          </div>
        </Space>
      </Card>

      <Modal
        open={showAddModel}
        title="新建 API Token"
        onCancel={() => setShowAddModel(false)}
        onOk={async () => {
          try {
            const values = await addForm.validateFields();
            handleCreate(values);
          } catch {}
        }}
      >
        <Form form={addForm}>
          <Form.Item
            name="name"
            required
            rules={[{ required: true, message: "请输入 API Token 名称" }]}
            label="名称"
            labelCol={{ span: 4 }}
          >
            <Input placeholder="例如：claude-mcp" />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  );
};
