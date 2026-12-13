import {
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  message,
  Popconfirm,
  Space,
  Spin,
  Table,
  Tooltip,
  Switch,
} from "antd";
import { QuestionCircleOutlined } from "@ant-design/icons";
import { useCallback, useState } from "react";
import {
  fetchAddCateLog,
  fetchDeleteCatelog,
  fetchUpdateCateLog,
} from "../../../utils/api";
import { useData } from "../hooks/useData";

export interface CatelogProps {}

export const Catelog: React.FC<CatelogProps> = () => {
  const { store, loading, reload } = useData();
  const [requestLoading, setRequestLoading] = useState(false);
  const [addForm] = Form.useForm();
  const [updateForm] = Form.useForm();
  const [showAddModel, setShowAddModel] = useState(false);
  const [showEdit, setShowEdit] = useState(false);

  const handleDelete = useCallback(
    async (id: number) => {
      try {
        await fetchDeleteCatelog(id);
        message.success("删除分类成功!");
      } catch (err) {
        message.warning("删除分类失败!");
      } finally {
        reload();
      }
    },
    [reload]
  );

  const handleCreate = useCallback(
    async (record: any) => {
      setRequestLoading(true);
      try {
        await fetchAddCateLog(record);
        message.success("添加成功!");
        setShowAddModel(false);
        addForm.resetFields();
      } catch (err) {
        message.warning("添加失败!");
      } finally {
        setRequestLoading(false);
        reload();
      }
    },
    [reload, addForm]
  );

  const handleUpdate = useCallback(
    async (record: any) => {
      setRequestLoading(true);
      try {
        await fetchUpdateCateLog(record);
        message.success("更新成功!");
        setShowEdit(false);
      } catch (err) {
        message.warning("更新失败!");
      } finally {
        setRequestLoading(false);
        reload();
      }
    },
    [reload]
  );

  return (
    <Card
      title={`当前共 ${store?.catelogs?.length ?? 0} 条`}
      extra={
        <Space>
          <Button
            type="primary"
            onClick={() => {
              addForm.resetFields();
              addForm.setFieldsValue({ sort: 1, hide: false });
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
        <Table dataSource={store?.catelogs || []} rowKey="id" size="small">
          <Table.Column
            title="序号"
            width={60}
            render={(_, __, index) => index + 1}
          />
          <Table.Column
            title="名称"
            dataIndex="name"
            width={180}
            render={(_, record: any) => (
              <div>
                <span style={{ marginLeft: 4 }}>{record.name}</span>
              </div>
            )}
          />
          <Table.Column
            title={
              <span>
                排序
                <Tooltip title="升序，按数字从小到大排序">
                  <QuestionCircleOutlined style={{ marginLeft: "5px" }} />
                </Tooltip>
              </span>
            }
            dataIndex="sort"
            width={120}
          />
          <Table.Column
            title={
              <span>
                隐藏
                <Tooltip title="开启后只有登录后才会展示该工具分类">
                  <QuestionCircleOutlined style={{ marginLeft: "5px" }} />
                </Tooltip>
              </span>
            }
            dataIndex="hide"
            width={80}
            render={(val) => (Boolean(val) ? "是" : "否")}
          />
          <Table.Column
            title="操作"
            width={120}
            dataIndex="action"
            key="action"
            render={(_, record: any) => (
              <Space>
                <Button
                  type="link"
                  onClick={() => {
                    updateForm.setFieldsValue({
                      ...record,
                      hide: Boolean(record.hide),
                    });
                    setShowEdit(true);
                  }}
                >
                  修改
                </Button>
                <Popconfirm
                  onConfirm={() => handleDelete(record.id)}
                  title={`确定要删除分类 ${record.name} 吗？`}
                >
                  <Button type="link" danger>
                    删除
                  </Button>
                </Popconfirm>
              </Space>
            )}
          />
        </Table>
      </Spin>

      <Modal
        open={showAddModel}
        title="新建分类"
        confirmLoading={requestLoading}
        onCancel={() => setShowAddModel(false)}
        onOk={async () => {
          try {
            const values = await addForm.validateFields();
            handleCreate(values);
          } catch {}
        }}
      >
        <Form form={addForm} initialValues={{ sort: 1, hide: false }}>
          <Form.Item
            name="name"
            required
            rules={[{ required: true, message: "请输入分类名称" }]}
            label="名称"
            labelCol={{ span: 4 }}
          >
            <Input placeholder="请输入分类名称" />
          </Form.Item>
          <Form.Item
            name="sort"
            required
            label={
              <span>
                <Tooltip title="升序，按数字从小到大排序">
                  <QuestionCircleOutlined style={{ marginLeft: "5px" }} />
                </Tooltip>
                &nbsp;排序
              </span>
            }
            labelCol={{ span: 4 }}
          >
            <InputNumber placeholder="请输入分类排序" />
          </Form.Item>
          <Form.Item
            name="hide"
            valuePropName="checked"
            label={
              <span>
                <Tooltip title="开启后只有登录后才会展示该分类">
                  <QuestionCircleOutlined style={{ marginLeft: "5px" }} />
                </Tooltip>
                &nbsp;隐藏
              </span>
            }
            labelCol={{ span: 4 }}
          >
            <Switch checkedChildren="开" unCheckedChildren="关" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={showEdit}
        title="修改分类"
        confirmLoading={requestLoading}
        onCancel={() => setShowEdit(false)}
        onOk={async () => {
          try {
            const values = await updateForm.validateFields();
            handleUpdate(values);
          } catch {}
        }}
      >
        <Spin spinning={requestLoading}>
          <Form form={updateForm}>
            <Form.Item name="id" label="ID" labelCol={{ span: 4 }}>
              <Input disabled />
            </Form.Item>
            <Form.Item
              name="name"
              required
              rules={[{ required: true, message: "请输入分类名称" }]}
              label="名称"
              labelCol={{ span: 4 }}
            >
              <Input placeholder="请输入分类名称" />
            </Form.Item>
            <Form.Item
              name="sort"
              required
              label={
                <span>
                  <Tooltip title="升序，按数字从小到大排序">
                    <QuestionCircleOutlined style={{ marginLeft: "5px" }} />
                  </Tooltip>
                  &nbsp;排序
                </span>
              }
              labelCol={{ span: 4 }}
            >
              <InputNumber placeholder="请输入分类排序" />
            </Form.Item>
            <Form.Item
              name="hide"
              valuePropName="checked"
              label={
                <span>
                  <Tooltip title="开启后只有登录后才会展示该分类">
                    <QuestionCircleOutlined style={{ marginLeft: "5px" }} />
                  </Tooltip>
                  &nbsp;隐藏
                </span>
              }
              labelCol={{ span: 4 }}
            >
              <Switch checkedChildren="开" unCheckedChildren="关" />
            </Form.Item>
          </Form>
        </Spin>
      </Modal>
    </Card>
  );
};
