import {
  Button,
  Card,
  Modal,
  Popconfirm,
  Space,
  Spin,
  Table,
  Form,
  Input,
  InputNumber,
  Select,
  Upload,
  message,
  Tooltip,
  Switch,
  Tag,
} from "antd";
import {
  QuestionCircleOutlined,
  HolderOutlined,
  UploadOutlined,
  CopyOutlined,
  LinkOutlined,
} from "@ant-design/icons";
import React, { useCallback, useState, useEffect, useContext, useMemo } from "react";
import { getFilter, getOptions, mutiSearch } from "../../../utils/admin";
import { copyToClipboard, getLogoUrl } from "../../../utils/check";
import {
  fetchAddTool,
  fetchCheckLinks,
  fetchDeleteTool,
  fetchExportTools,
  fetchImportTools,
  fetchUpdateTool,
  fetchUpdateToolsSort,
} from "../../../utils/api";
import { useData } from "../hooks/useData";
import type { DragEndEvent } from "@dnd-kit/core";
import { DndContext } from "@dnd-kit/core";
import type { SyntheticListenerMap } from "@dnd-kit/core/dist/hooks/utilities";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

interface DataType {
  id: number;
  name: string;
  url: string;
  internalUrl?: string;
  logo?: string;
  catelog: string;
  desc?: string;
  sort: number;
  hide?: boolean;
  [key: string]: any;
}

interface LinkStatus {
  id: number;
  alive: boolean;
  statusCode: number;
  latencyMs: number;
  error?: string;
}

interface RowContextProps {
  setActivatorNodeRef?: (element: HTMLElement | null) => void;
  listeners?: SyntheticListenerMap;
}

const RowContext = React.createContext<RowContextProps>({});

const DragHandle: React.FC = () => {
  const { setActivatorNodeRef, listeners } = useContext(RowContext);
  return (
    <Button
      type="text"
      size="small"
      icon={<HolderOutlined />}
      style={{ cursor: "move", touchAction: "none" }}
      ref={setActivatorNodeRef}
      {...listeners}
    />
  );
};

interface RowProps extends React.HTMLAttributes<HTMLTableRowElement> {
  "data-row-key": React.Key;
}

const Row = ({ children, ...props }: RowProps) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: props["data-row-key"]?.toString() || "",
  });

  const style: React.CSSProperties = {
    ...props.style,
    transform: CSS.Translate.toString(transform),
    transition,
    ...(isDragging ? { position: "relative", zIndex: 9999 } : {}),
  };

  const contextValue = useMemo<RowContextProps>(
    () => ({ setActivatorNodeRef, listeners }),
    [setActivatorNodeRef, listeners]
  );

  return (
    <RowContext.Provider value={contextValue}>
      <tr {...props} ref={setNodeRef} style={style} {...attributes}>
        {children}
      </tr>
    </RowContext.Provider>
  );
};

const ToolLogoThumb: React.FC<{ logo?: string; name: string }> = ({ logo, name }) => {
  const [failed, setFailed] = useState(false);
  const src = getLogoUrl(logo);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div
        style={{
          width: 28,
          height: 28,
          borderRadius: 6,
          background: "#3b82f6",
          color: "#fff",
          fontSize: 13,
          fontWeight: 600,
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        {(name || "?").charAt(0).toUpperCase()}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={name}
      width={28}
      height={28}
      style={{ objectFit: "contain", borderRadius: 4, flexShrink: 0 }}
      onError={() => setFailed(true)}
    />
  );
};

const readImageFileAsDataURL = (file: File, onDone: (dataUrl: string) => void) => {
  if (file.size > 512 * 1024) {
    message.warning("图片超过 512KB，建议压缩后上传");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === "string") {
      onDone(reader.result);
    }
  };
  reader.readAsDataURL(file);
};

const LogoInputWithUpload: React.FC<{
  value?: string;
  onChange?: (val: string) => void;
}> = ({ value, onChange }) => {
  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith("image/")) {
        const file = items[i].getAsFile();
        if (file) {
          e.preventDefault();
          readImageFileAsDataURL(file, (dataUrl) => {
            onChange?.(dataUrl);
            message.success("已从剪贴板导入图标");
          });
          return;
        }
      }
    }
  };

  return (
    <Space.Compact style={{ width: "100%" }}>
      <Input
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        onPaste={handlePaste}
        placeholder="输入图片 URL、留空自动获取，或直接 Ctrl+V 粘贴图片"
      />
      <Upload
        accept="image/*"
        showUploadList={false}
        beforeUpload={(file) => {
          readImageFileAsDataURL(file, (dataUrl) => {
            onChange?.(dataUrl);
            message.success("已加载本地图标");
          });
          return false;
        }}
      >
        <Button icon={<UploadOutlined />}>上传</Button>
      </Upload>
    </Space.Compact>
  );
};

export interface ToolsProps {}

export const Tools: React.FC<ToolsProps> = () => {
  const { store, loading, reload } = useData();
  const [showEdit, setShowEdit] = useState(false);
  const [requestLoading, setRequestLoading] = useState(false);
  const [showAddModel, setShowAddModel] = useState(false);
  const [addForm] = Form.useForm();
  const [searchString, setSearchString] = useState("");
  const [catelogName, setCatelogName] = useState("");
  const [updateForm] = Form.useForm();
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const [selectedRows, setSelectRows] = useState<DataType[]>([]);
  const [dataSource, setDataSource] = useState<DataType[]>([]);
  const [checkingLinks, setCheckingLinks] = useState(false);
  const [linkStatusMap, setLinkStatusMap] = useState<Record<number, LinkStatus>>({});

  const deadToolIds = useMemo(
    () =>
      Object.values(linkStatusMap)
        .filter((r) => !r.alive)
        .map((r) => r.id),
    [linkStatusMap]
  );

  const handleDelete = useCallback(
    async (id: number) => {
      try {
        await fetchDeleteTool(id);
        message.success("删除成功!");
      } catch (err) {
        message.warning("删除失败!");
      } finally {
        reload();
      }
    },
    [reload]
  );

  const handleUpdate = useCallback(
    async (record: any) => {
      setRequestLoading(true);
      try {
        await fetchUpdateTool(record);
        message.success("更新成功！");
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

  const handleCreate = useCallback(
    async (record: any) => {
      setRequestLoading(true);
      try {
        await fetchAddTool(record);
        message.success("添加成功! 若留空 Logo 将在后台自动抓取", 3);
        setShowAddModel(false);
        addForm.resetFields();
        setTimeout(() => reload(), 3000);
      } catch (err) {
        message.warning("添加失败!");
      } finally {
        setRequestLoading(false);
        reload();
      }
    },
    [reload, addForm]
  );

  const handleImport = useCallback(
    async (data: any) => {
      try {
        await fetchImportTools(data);
        message.success("导入成功!");
      } catch (err) {
        message.warning("导入失败!");
      } finally {
        reload();
      }
    },
    [reload]
  );

  const handleBulkDelete = useCallback(async () => {
    try {
      for (const each of selectedRows) {
        await fetchDeleteTool(each.id);
      }
      message.success(`已删除 ${selectedRows.length} 项`);
      setSelectedRowKeys([]);
      setSelectRows([]);
    } catch (err) {
      message.error("批量删除失败!");
    } finally {
      reload();
    }
  }, [reload, selectedRows]);

  const handleBulkResetLogo = useCallback(async () => {
    try {
      for (const each of selectedRows) {
        await fetchUpdateTool({ ...each, logo: "" });
      }
      message.success("已触发后台重新抓取默认图标");
    } catch (err) {
      message.error("重置失败!");
    } finally {
      reload();
    }
  }, [reload, selectedRows]);

  const handleBulkCacheLogo = useCallback(async () => {
    try {
      for (const each of selectedRows) {
        await fetchUpdateTool(each);
      }
      message.success("已触发后台重新缓存图标");
    } catch (err) {
      message.error("缓存失败!");
    } finally {
      reload();
    }
  }, [reload, selectedRows]);

  const handleCheckLinks = useCallback(async () => {
    setCheckingLinks(true);
    try {
      const payload: any = { timeoutSec: 8 };
      if (selectedRows.length > 0) {
        payload.toolIds = selectedRows.map((r) => r.id);
      } else if (catelogName) {
        payload.catelog = catelogName;
      }
      const res = await fetchCheckLinks(payload);
      const nextMap: Record<number, LinkStatus> = { ...linkStatusMap };
      for (const item of res.results || []) {
        nextMap[item.id] = item;
      }
      setLinkStatusMap(nextMap);
      message.info(`检测完成：共 ${res.total} 条，正常 ${res.alive}，异常 ${res.dead}`);
    } catch {
      message.error("死链检测失败");
    } finally {
      setCheckingLinks(false);
    }
  }, [selectedRows, catelogName, linkStatusMap]);

  const handleSelectAllDead = useCallback(() => {
    const deadSet = new Set(deadToolIds);
    const matched = dataSource.filter((item) => deadSet.has(item.id));
    setSelectedRowKeys(matched.map((item) => item.id));
    setSelectRows(matched);
    message.info(`已选中 ${matched.length} 条异常链接`);
  }, [deadToolIds, dataSource]);

  const handleExport = useCallback(async () => {
    const data = await fetchExportTools();
    const jsr = JSON.stringify(data, null, 2);
    const blob = new Blob([jsr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "tools.json";
    document.documentElement.appendChild(a);
    a.click();
    document.documentElement.removeChild(a);
    URL.revokeObjectURL(url);
    message.success("导出成功！");
  }, []);

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (active.id !== over?.id) {
      setDataSource((previous) => {
        const activeIndex = previous.findIndex((i) => i.id.toString() === active.id);
        const overIndex = previous.findIndex((i) => i.id.toString() === over?.id);
        const newData = arrayMove(previous, activeIndex, overIndex);
        const updates = newData.map((item, index) => ({
          id: item.id,
          sort: index + 1,
        }));
        fetchUpdateToolsSort(updates)
          .then(() => {
            message.success("排序更新成功");
            reload();
          })
          .catch(() => {
            message.error("排序更新失败");
          });
        return newData;
      });
    }
  };

  useEffect(() => {
    if (store?.tools) {
      const filteredData = store.tools
        .filter((item: any) => {
          let show = true;
          if (searchString !== "") {
            show =
              mutiSearch(item.name, searchString) ||
              mutiSearch(item.desc, searchString) ||
              mutiSearch(item.url, searchString) ||
              mutiSearch(item.internalUrl, searchString);
          }
          if (catelogName && catelogName !== "") {
            show = show && item.catelog === catelogName;
          }
          return show;
        })
        .sort((a: DataType, b: DataType) => (a.sort ?? 0) - (b.sort ?? 0));
      setDataSource(filteredData);
    }
  }, [store?.tools, searchString, catelogName]);

  return (
    <Card
      title={
        <Space wrap>
          <span>{`当前共 ${dataSource.length} / ${store?.tools?.length ?? 0} 条`}</span>
          {selectedRows.length > 0 && (
            <Popconfirm
              title={`确定删除选中的 ${selectedRows.length} 项吗？`}
              onConfirm={handleBulkDelete}
            >
              <Button type="link" danger>
                批量删除 ({selectedRows.length})
              </Button>
            </Popconfirm>
          )}
          {selectedRows.length > 0 && (
            <Popconfirm
              title="确定重置这些工具的图标吗？（将自动抓取目标站图标）"
              onConfirm={handleBulkResetLogo}
            >
              <Button type="link">重置图标</Button>
            </Popconfirm>
          )}
          {selectedRows.length > 0 && (
            <Popconfirm
              title="确定重新缓存这些工具的图标到数据库吗？"
              onConfirm={handleBulkCacheLogo}
            >
              <Button type="link">重缓图标</Button>
            </Popconfirm>
          )}
          {deadToolIds.length > 0 && (
            <Button size="small" danger onClick={handleSelectAllDead}>
              选中死链 ({deadToolIds.length})
            </Button>
          )}
        </Space>
      }
      extra={
        <Space wrap>
          <Select
            style={{ minWidth: 120 }}
            options={getOptions(store?.catelogs || [])}
            placeholder="分类筛选"
            allowClear
            onClear={() => setCatelogName("")}
            onChange={(name: string) => setCatelogName(name || "")}
          />
          <Input.Search
            style={{ width: 180 }}
            placeholder="搜索名称/描述/网址"
            allowClear
            onChange={(e) => setSearchString(e.target.value.trim())}
            onSearch={(s: string) => setSearchString(s.trim())}
          />
          <Tooltip title="检测当前筛选（或已勾选）工具的链接可达性">
            <Button
              icon={<LinkOutlined />}
              loading={checkingLinks}
              onClick={handleCheckLinks}
            >
              检测死链
            </Button>
          </Tooltip>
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
          <Upload
            name="tools.json"
            maxCount={1}
            accept=".json"
            fileList={[]}
            beforeUpload={(file) => {
              const reader = new FileReader();
              reader.readAsText(file);
              reader.onload = (result) => {
                const tools = result?.target?.result;
                if (tools) {
                  try {
                    handleImport(JSON.parse(tools as string));
                  } catch {
                    message.error("JSON 格式不正确");
                  }
                }
              };
              return false;
            }}
          >
            <Button>导入</Button>
          </Upload>
          <Button onClick={handleExport}>导出</Button>
        </Space>
      }
    >
      <Spin spinning={loading}>
        <DndContext modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
          <SortableContext
            items={dataSource.map((i) => i.id.toString())}
            strategy={verticalListSortingStrategy}
          >
            <Table
              components={{
                body: {
                  row: Row,
                },
              }}
              rowKey="id"
              size="small"
              dataSource={dataSource}
              rowSelection={{
                type: "checkbox",
                selectedRowKeys,
                onChange: (keys: React.Key[], rows: DataType[]) => {
                  setSelectedRowKeys(keys);
                  setSelectRows(rows);
                },
              }}
              pagination={{
                showSizeChanger: true,
                pageSizeOptions: ["10", "20", "50", "100"],
                defaultPageSize: 20,
                showTotal: (total) => `共 ${total} 条`,
              }}
            >
              <Table.Column
                key="sort"
                align="center"
                width={46}
                title="排序"
                render={() => <DragHandle />}
              />
              <Table.Column title="ID" dataIndex="id" width={54} />
              <Table.Column
                title="名称"
                dataIndex="name"
                width={170}
                render={(_, record: DataType) => (
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <ToolLogoThumb logo={record.logo} name={record.name} />
                    <span>{record.name}</span>
                  </div>
                )}
              />
              <Table.Column
                title="分类"
                dataIndex="catelog"
                width={100}
                filters={getFilter(store?.catelogs || [])}
                onFilter={(value: any, record: any) => value === record["catelog"]}
              />
              <Table.Column
                title="网址"
                dataIndex="url"
                width={220}
                render={(url, record: DataType) => {
                  const status = linkStatusMap[record.id];
                  return (
                    <div style={{ wordBreak: "break-all", whiteSpace: "normal" }}>
                      <div>
                        <a href={url} target="_blank" rel="noreferrer">
                          {url}
                        </a>
                        <Tooltip title="复制网址">
                          <CopyOutlined
                            style={{ marginLeft: 6, color: "#8c8c8c", cursor: "pointer" }}
                            onClick={async () => {
                              if (await copyToClipboard(url)) {
                                message.success("已复制");
                              }
                            }}
                          />
                        </Tooltip>
                      </div>
                      {record.internalUrl && (
                        <div style={{ fontSize: 12, color: "#1677ff", marginTop: 2 }}>
                          <Tag color="blue" style={{ marginRight: 4 }}>
                            内网
                          </Tag>
                          {record.internalUrl}
                        </div>
                      )}
                      {status && (
                        <div style={{ marginTop: 2 }}>
                          {status.alive ? (
                            <Tag color="green">
                              OK {status.statusCode} · {status.latencyMs}ms
                            </Tag>
                          ) : (
                            <Tag color="red">
                              异常 {status.statusCode || ""} {status.error || ""}
                            </Tag>
                          )}
                        </div>
                      )}
                    </div>
                  );
                }}
              />
              <Table.Column
                title={
                  <span>
                    隐藏
                    <Tooltip title="开启后只有登录后才会展示该工具">
                      <QuestionCircleOutlined style={{ marginLeft: "4px" }} />
                    </Tooltip>
                  </span>
                }
                dataIndex="hide"
                width={64}
                render={(val) => (Boolean(val) ? <Tag color="orange">隐藏</Tag> : "否")}
              />
              <Table.Column
                title="操作"
                width={100}
                dataIndex="action"
                key="action"
                render={(_, record: DataType) => (
                  <Space size="small">
                    <Button
                      type="link"
                      size="small"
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
                      title={`确定要删除 ${record.name} 吗？`}
                    >
                      <Button type="link" size="small" danger>
                        删除
                      </Button>
                    </Popconfirm>
                  </Space>
                )}
              />
            </Table>
          </SortableContext>
        </DndContext>
      </Spin>

      <Modal
        open={showAddModel}
        title="新建工具"
        confirmLoading={requestLoading}
        onCancel={() => {
          setShowAddModel(false);
          addForm.resetFields();
        }}
        destroyOnClose
        onOk={async () => {
          try {
            const values = await addForm.validateFields();
            handleCreate(values);
          } catch {}
        }}
      >
        <Spin spinning={requestLoading}>
          <Form form={addForm} initialValues={{ sort: 1, hide: false }} labelCol={{ span: 5 }}>
            <Form.Item
              name="name"
              required
              label="名称"
              rules={[{ required: true, message: "请填写名称" }]}
            >
              <Input placeholder="请输入工具名称" />
            </Form.Item>
            <Form.Item
              name="url"
              required
              label="外网网址"
              rules={[
                { required: true, message: "请填写网址" },
                {
                  pattern: /^(https?:\/\/)/,
                  message: "网址必须以 http:// 或 https:// 开头",
                },
              ]}
            >
              <Input placeholder="https://example.com" />
            </Form.Item>
            <Form.Item name="internalUrl" label="内网网址">
              <Input placeholder="可选，内网模式优先使用（如 http://192.168.x.x）" />
            </Form.Item>
            <Form.Item name="logo" label="Logo">
              <LogoInputWithUpload />
            </Form.Item>
            <Form.Item
              name="catelog"
              required
              label="分类"
              rules={[{ required: true, message: "请选择分类" }]}
            >
              <Select options={getOptions(store?.catelogs || [])} placeholder="请选择分类" />
            </Form.Item>
            <Form.Item name="desc" label="描述">
              <Input placeholder="请输入简短描述" />
            </Form.Item>
            <Form.Item
              name="sort"
              label={
                <span>
                  <Tooltip title="升序，按数字从小到大排序">
                    <QuestionCircleOutlined style={{ marginLeft: "4px" }} />
                  </Tooltip>
                  &nbsp;排序
                </span>
              }
            >
              <InputNumber placeholder="请输入排序" />
            </Form.Item>
            <Form.Item
              name="hide"
              valuePropName="checked"
              label={
                <span>
                  <Tooltip title="开启后只有登录后才会展示该工具">
                    <QuestionCircleOutlined style={{ marginLeft: "4px" }} />
                  </Tooltip>
                  &nbsp;隐藏
                </span>
              }
            >
              <Switch checkedChildren="开" unCheckedChildren="关" />
            </Form.Item>
          </Form>
        </Spin>
      </Modal>

      <Modal
        open={showEdit}
        title="修改工具"
        confirmLoading={requestLoading}
        destroyOnClose
        onCancel={() => setShowEdit(false)}
        onOk={async () => {
          try {
            const values = await updateForm.validateFields();
            handleUpdate(values);
          } catch {}
        }}
      >
        <Spin spinning={requestLoading}>
          <Form form={updateForm} labelCol={{ span: 5 }}>
            <Form.Item name="id" label="ID">
              <Input disabled />
            </Form.Item>
            <Form.Item
              name="name"
              required
              rules={[{ required: true, message: "请填写名称" }]}
              label="名称"
            >
              <Input placeholder="请输入工具名称" />
            </Form.Item>
            <Form.Item
              name="url"
              required
              rules={[{ required: true, message: "请填写网址" }]}
              label="外网网址"
            >
              <Input placeholder="请输入 url" />
            </Form.Item>
            <Form.Item name="internalUrl" label="内网网址">
              <Input placeholder="可选，内网模式优先使用" />
            </Form.Item>
            <Form.Item name="logo" label="Logo">
              <LogoInputWithUpload />
            </Form.Item>
            <Form.Item
              name="catelog"
              required
              rules={[{ required: true, message: "请选择分类" }]}
              label="分类"
            >
              <Select options={getOptions(store?.catelogs || [])} placeholder="请选择分类" />
            </Form.Item>
            <Form.Item name="desc" label="描述">
              <Input placeholder="请输入描述" />
            </Form.Item>
            <Form.Item
              name="sort"
              label={
                <span>
                  <Tooltip title="升序，按数字从小到大排序">
                    <QuestionCircleOutlined style={{ marginLeft: "4px" }} />
                  </Tooltip>
                  &nbsp;排序
                </span>
              }
            >
              <InputNumber placeholder="请输入排序" />
            </Form.Item>
            <Form.Item
              name="hide"
              valuePropName="checked"
              label={
                <span>
                  <Tooltip title="开启后只有登录后才会展示该工具">
                    <QuestionCircleOutlined style={{ marginLeft: "4px" }} />
                  </Tooltip>
                  &nbsp;隐藏
                </span>
              }
            >
              <Switch checkedChildren="开" unCheckedChildren="关" />
            </Form.Item>
          </Form>
        </Spin>
      </Modal>
    </Card>
  );
};
