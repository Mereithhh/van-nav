# 云端部署 Van Nav

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Mereithhh/van-nav)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FMereithhh%2Fvan-nav&env=VAN_NAV_DB_DSN,VAN_NAV_ADMIN_PASSWORD&envDescription=MySQL%20DSN%20and%20initial%20admin%20password%20%2812-72%20bytes%29%20for%20Van%20Nav&envLink=https%3A%2F%2Fgithub.com%2FMereithhh%2Fvan-nav%2Fblob%2Fmaster%2Fdocs%2Fquick-deploy.md)
[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Mereithhh/van-nav/tree/master/deploy/cloudflare)

| 平台 | 数据存放位置 | 需要准备 |
| --- | --- | --- |
| [Render](https://render.com/docs/disks) | 挂载在 `/app/data` 的 1 GB 持久磁盘，使用 SQLite | Starter 实例和付费磁盘，适合没有 MySQL 的用户 |
| [Vercel](https://vercel.com/docs/functions/runtimes/container) | 独立 MySQL 数据库 | Container Runtime（Beta）和数据库连接串 |
| [Cloudflare](https://developers.cloudflare.com/containers/) | 独立 MySQL 数据库 | 已开通 Containers 的 Workers 付费套餐和数据库连接串 |

三个模板都部署完整的前端和 Go 服务，包含后台、短链、扩展同步及 HTTP MCP。点击按钮会进入对应平台，请先确认资源、区域与费用。已有站点请先导出整站备份。

## 1. 准备密钥

- `VAN_NAV_ADMIN_PASSWORD` 必填。使用密码管理器生成 20 位以上的随机密码，支持 12–72 个 UTF-8 字节，首尾不要带空白。新库的用户名为 `admin`。已有账号请在后台改密，更新环境变量不会重置密码。旧库仍保留默认 `admin/admin` 时，先在本地改密。
- `VAN_NAV_DB_DSN` 仅 Vercel 和 Cloudflare 必填。创建独立的空库和专用用户，授予该库建表、修改表、建索引、删除旧表和读写权限。使用支持 InnoDB、事务和 `GET_LOCK` 的 MySQL 8.4。选可从部署区域访问的主库直连地址，确认提供商的网络访问规则、证书和连接数上限。各实例最多使用 16 条连接。
- 连接串使用 [Go MySQL 驱动格式](https://github.com/go-sql-driver/mysql#dsn-data-source-name)。将下面的用户名、密码、域名、端口和库名换成实际值，公网连接使用可验证的 TLS 证书。

```text
nav_user:REPLACE_ME@tcp(mysql.example.com:3306)/vannav?tls=true&charset=utf8mb4&timeout=10s
```

只在平台的环境变量或 Secrets 中填写密钥。不要提交到仓库、放在按钮链接中或加上公开变量前缀。预览与正式环境分库，检查平台是否把同一组密钥自动分给了预览环境。

## 2. 选择平台

### Render

点击 Render 按钮，用根目录 [render.yaml](../render.yaml) 创建 Blueprint。填写初始密码，确认磁盘挂载在 `/app/data` 后部署。保留单实例，数据库文件为 `/app/data/nav.db`。不要移除磁盘或改为临时文件系统。升级时先备份，再手动部署新版本。

### Vercel

点击 Vercel 按钮，保留仓库根目录，填写两项密钥。确认框架为 Container，使用 [Dockerfile.vercel](../Dockerfile.vercel)，默认监听 80 端口。若面板没有 Container 选项，请确认账号是否能使用该 Beta 功能。函数文件系统不保存数据，请勿把 SQLite 放在临时目录。导入大型备份时注意平台请求体和执行时长限制。

### Cloudflare

点击 Cloudflare 按钮，仅复制 [deploy/cloudflare](../deploy/cloudflare) 子目录。填写两项 Worker Secrets，使用 `npx wrangler deploy` 发布。Workers Builds 通过子目录 Dockerfile 获取固定版本镜像。所有请求转发到同一个 Durable Object 管理的轻量容器，空闲 10 分钟后可休眠。首次唤醒需要等待服务就绪。容器和 Durable Object 都不保存书签，当前模板未接入 D1。

若首次部署返回 503，检查 Workers 控制台的容器日志、密钥和数据库连接。轮换数据库密钥后重启容器，让新进程读取新值。

## 3. 核验和升级

1. 打开站点的 `/healthz`，确认 `status` 为 `ok`，Render 的 `db` 为 `sqlite`，另两种为 `mysql`。
2. 打开 `/admin`，登录后添加一条测试书签，重启服务，确认书签仍在且密码可用。迁移旧站时再从后台还原备份。
3. Vercel 和 Cloudflare 模板固定使用 `mereith/van-nav:v3.5.1`。升级前导出备份，查看[发布记录](https://github.com/Mereithhh/van-nav/releases)，将各自 Dockerfile 的镜像标签改为目标版本并重新部署。回滚时同时考虑数据库版本，必要时从对应备份还原。
