# PlanTrack · 个人计划表与多端实时进度查询

一款**零构建、支持离线双击使用、同时接入 Supabase 实时云同步与手机 PWA 桌面安装**的通用个人计划表与进度追踪应用。

## 目录结构

```text
plan-tracker/
├── public/                 # 纯静态发布目录（Cloudflare Pages Build output directory）
│   ├── index.html          # 应用入口（可双击离线运行）
│   ├── manifest.webmanifest
│   ├── sw.js               # PWA 离线壳缓存
│   ├── css/styles.css
│   ├── icons/
│   └── js/                 # 核心模型、查询引擎、图表、云同步与本地 Supabase SDK
├── supabase/
│   └── schema.sql          # Supabase PostgreSQL 建表、RLS 策略与 Realtime 脚本
├── tests/
│   └── core.test.js        # Node 原生单元测试
└── .github/workflows/
    └── test.yml            # push / PR 自动测试校验
```

## 快速开始

### 1. 本地电脑直接使用
直接双击打开 `public/index.html` 即可在浏览器离线使用（首次打开带 6 条动态演示计划，点击右上角「一键清空」即可开始记录）。

### 2. Cloudflare Pages 关联自动部署
1. 在 Cloudflare Dashboard → **Workers & Pages → Create → Pages → Connect to Git** 选择本私有仓库。
2. 构建配置保持零构建：
   - **Build command**：留空
   - **Build output directory**：`public`
3. 以后每次 `git push` 到 `main` 分支，GitHub Actions 会自动执行单元测试，Cloudflare Pages 会自动发布最新版到公网。

### 3. 手机 + 电脑共同进度
在电脑和手机浏览器打开同一个部署网址，点击右上角「云同步」登录同一个邮箱账号，即可通过 Supabase PostgreSQL + Realtime 秒级互通；手机端支持 Safari / Chrome「添加到主屏幕」作为独立 PWA 运行。

## 自动化测试

```powershell
node --test tests/core.test.js
```
