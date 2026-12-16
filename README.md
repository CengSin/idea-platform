# CengSin · 想法与项目

Next.js 15 个人画廊。想法只需一句话，项目来自 GitHub。想法与项目独立维护。内容和封面经主人确认后展示。

## 开发

使用 Node 22.23 或更新的 Node 22 版本，运行 `npm ci`。在 `.env.local` 设置 `ADMIN_PASSWORD` 和 `GITHUB_USER`，运行 `npm run dev` 并访问 http://localhost:3001/admin 。点同步图标，从候选项目中挑选卡片。默认保存到 data/。用 `npm test`、`npm run typecheck` 和 `npm run build` 验证。

## 管理内容

列表先按内容类型分类，再按展示状态筛选。想法、项目、Skill / Plugin 分成三个一级入口。仓库名含独立的 skill、plugin、mcp 等标记时默认归入第三类，编辑时可手动指定管理分类。画廊继续将仓库统一展示为项目。

- 在线地址默认使用 GitHub 主页。可改为 HTTP 或 HTTPS 地址、清空网站入口或恢复 GitHub 地址。保存草稿不会影响当前展示版本。
- 展示状态可选全部、展示或隐藏。未发布的草稿归入隐藏并显示待确认标记。搜索只在当前分类中生效。
- 项目和 Skill / Plugin 可多选、全选当前结果后批量隐藏或展示。确认时仅改变需要调整的项目。恢复展示使用最近已发布的版本，首次展示使用预览中的草稿。切换分类、筛选或搜索会取消勾选。

## 发布与持久化

原站沿用 GitHub main 分支触发的 Vercel 部署。生产使用 Turso，需要 DATA_BACKEND=turso、TURSO_DATABASE_URL、TURSO_AUTH_TOKEN、ADMIN_PASSWORD。请设置独立的随机 SESSION_SECRET。NEXT_PUBLIC_SITE_URL 指向站点的 HTTPS 地址。首次读取旧版 showcase 时保留原有公开项目，保留已存储的独立卡片。首次写入时将卡片、版本和队列保存到同一份文档，生成图片另存 studio_media。旧表保留。

自托管时在项目根构建 Docker 镜像，监听 0.0.0.0:3001。通过运行时环境变量传入密钥，使用 Turso 或挂载可写持久卷到 /app/data。文件后端仅供单实例。不要将 .env 文件复制进镜像。

## GitHub 与 Agent

- Vercel Cron 每天 22:00 UTC 调用 GET /api/cron/sync，需设置 CRON_SECRET。独立部署可用相同的 Bearer 凭据定时调用。GitHub 使用 GITHUB_USER 读取公开仓库，或配置只读 GITHUB_TOKEN。私有仓库、Fork 和已移除仓库不会展示或交给模型。
- 在后台「设置」中保存 OpenAI Key 或注入 OPENAI_API_KEY。环境变量优先。后台 Key 用 SESSION_SECRET 派生的密钥加密，没有设置时用 ADMIN_PASSWORD 派生。轮换对应密钥后需重新保存 Key。
- 仅在配置 Key 后启用模型。指令、候选卡片的标题、简介以及目标项目的公开 README 前 3000 字会发给 OpenAI。生成封面会发送相应卡片内容，重绘会附带当前图片。偏好只记录。文本默认使用 gpt-6.1-terra，思考深度为 low。使用 OPENAI_TEXT_MODEL 和 OPENAI_IMAGE_MODEL 自定义模型。
- 首次同步只导入候选。配置 Key 后，新公开仓库自动整理并生成封面。普通提交不触发生图。新想法通过「交给 Agent」创建。模型提炼的通用英文关键词用于匿名搜索 GitHub 公开仓库，带常见开源许可证的候选项目名称、简介和部分公开 README 摘录等交给模型比较。调研报告、原始需求和未选概念图仅后台可见。每个想法通常包含两次文本处理和三次低质量生图，概念图缩为 512 × 512 WebP，可选作封面。GitHub 检索失败可单独重试，不会重画已有方案。Agent 不能发布、改 GitHub 或移除历史。后台和定时同步继续消费持久化队列，超时需手动重试。
- 每月按 UTC 重置。默认 12 张和 5 美元预估预算。每次文本预留 0.03 美元，图片预留 0.30 美元，失败也计入。预估预算控制本应用请求次数，实际费用取决于模型和用量，以 OpenAI 账单为准。

### 维护已有想法

- 「重新调研」按当前标题、简介和原始需求检索 GitHub，更新方案并提供标题和简介建议。采用建议后保存草稿或确认展示。首次没有概念图时会补三张，已有图时保留原图。
- 「重新生图」生成三个新方向，旧图进入历史，已选封面不变。两项操作都会先保存当前编辑内容，不自动发布。
- 「绑定项目」支持搜索和多选。确认展示后，访客可从想法详情打开已展示项目的在线地址，未设置时打开 GitHub。隐藏或不可用的项目不会出现在想法详情中。
