# CengSin · 想法与项目

Next.js 15 个人画廊。想法只需一句话，项目来自 GitHub。卡片可以独立存在，也可以互相关联。内容和封面经主人确认后展示。

## 开发

使用 Node 22.23 或更新的 Node 22 版本，运行 `npm ci`。在 `.env.local` 设置 `ADMIN_PASSWORD` 和 `GITHUB_USER`，运行 `npm run dev` 并访问 http://localhost:3001/admin 。点同步图标，从候选项目中挑选卡片。默认保存到 data/。用 `npm test`、`npm run typecheck` 和 `npm run build` 验证。

## 发布与持久化

原站沿用 GitHub main 分支触发的 Vercel 部署。生产使用 Turso，需要 DATA_BACKEND=turso、TURSO_DATABASE_URL、TURSO_AUTH_TOKEN、ADMIN_PASSWORD。请设置独立的随机 SESSION_SECRET。NEXT_PUBLIC_SITE_URL 指向站点的 HTTPS 地址。首次读取旧版 showcase 时保留原有公开项目，三条已有公开简介也以关联卡片呈现。首次写入时将卡片、版本和队列保存到同一份文档，生成图片另存 studio_media。旧表保留。

自托管时在项目根构建 Docker 镜像，监听 0.0.0.0:3001。通过运行时环境变量传入密钥，使用 Turso 或挂载可写持久卷到 /app/data。文件后端仅供单实例。不要将 .env 文件复制进镜像。

## GitHub 与 Agent

- Vercel Cron 每天 22:00 UTC 调用 GET /api/cron/sync，需设置 CRON_SECRET。独立部署可用相同的 Bearer 凭据定时调用。GitHub 使用 GITHUB_USER 读取公开仓库，或配置只读 GITHUB_TOKEN。私有仓库、Fork 和已移除仓库不会展示或交给模型。
- 在后台「设置」中保存 OpenAI Key 或注入 OPENAI_API_KEY。环境变量优先。后台 Key 用 SESSION_SECRET 派生的密钥加密，没有设置时用 ADMIN_PASSWORD 派生。轮换对应密钥后需重新保存 Key。
- 仅在配置 Key 后启用模型。指令、候选卡片的标题、简介、关联以及目标项目的公开 README 前 3000 字会发给 OpenAI。生成封面会发送相应卡片内容，重绘会附带当前图片。偏好只记录。使用 OPENAI_TEXT_MODEL 和 OPENAI_IMAGE_MODEL 自定义模型。
- 首次同步只导入候选。配置 Key 后，新公开仓库自动整理、建议关联并生成封面。普通提交不触发生图。想法默认只整理文字和关联，可手动配图。Agent 不能发布、改 GitHub 或移除历史。后台和定时同步继续消费持久化队列，超时需手动重试。
- 每月按 UTC 重置。默认 12 张和 5 美元预估预算。每次文本预留 0.03 美元，图片预留 0.30 美元，失败也计入。预估预算控制本应用请求次数，实际费用取决于模型和用量，以 OpenAI 账单为准。
