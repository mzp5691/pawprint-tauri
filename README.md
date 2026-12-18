# 爪印 · Tauri 版

基于 **Tauri 2 + Vue 3 + Vite** 的 Windows 桌面便签应用，由原 Electron 版本迁移而来。领域规则、数据结构、设置项和主要交互逻辑与原项目保持一致。

## 功能

- 便签与提醒两类内容
- 便签草稿、450ms 防抖保存、保存队列与脏字段合并
- 提醒时间弹窗、剩余时间文案、排序切换
- 主题、强调色、主窗口置顶、透明度设置
- 主窗口宽度可调节，最小宽度 280px，并保存窗口位置与尺寸
- 独立便签窗口：编辑、置顶、透明度、位置与尺寸持久化
- 独立便签窗口贴近屏幕左/右/上边缘时自动收起，鼠标悬停可见区域后恢复
- 托盘菜单：显示主窗口、新建便签、退出
- 全局快捷键：
  - `Ctrl+N`：新建草稿
  - `Ctrl+Shift+S`：显示主窗口
- 单实例运行
- 关闭主窗口时隐藏，不退出程序
- 浏览器开发模式下使用内存降级数据

## 环境要求

- Node.js 18+，建议 Node.js 20/22 LTS
- Rust 工具链，建议通过 rustup 安装
- Windows 下需要 Visual Studio C++ Build Tools
- WebView2 Runtime，Windows 11 通常已自带

## 安装依赖

```powershell
npm install
```

如果当前环境变量设置了 `NODE_ENV=production`，开发依赖可能不会被安装，请使用：

```powershell
npm install --include=dev
```

## 开发启动

启动网页前端：

```powershell
npm run dev
```

访问 `http://localhost:1420`。

启动桌面应用：

```powershell
npm run tauri:dev
```

该命令会同时启动 Vite 开发服务和 Tauri 桌面窗口。关闭黑色终端窗口会结束开发进程，属于正常现象。

## 构建与打包

仅构建前端：

```powershell
npm run build
```

生成桌面安装包：

```powershell
npm run tauri:build
```

Windows NSIS 安装包输出目录：

```text
src-tauri/target/release/bundle/nsis/
```

## 目录结构

```text
pawprint-tauri/
├─ index.html                    # Vite HTML 入口
├─ package.json                  # 前端脚本与依赖
├─ vite.config.js                # Vite 配置，端口 1420，忽略 Rust 编译目录
├─ src/
│  └─ renderer/                  # Vue 前端
│     ├─ main.js                 # Vue 挂载入口
│     ├─ App.vue                 # 管理页 / 便签窗口分流
│     ├─ views/
│     │  └─ ManagerView.vue      # 主窗口管理页
│     ├─ components/
│     │  └─ NoteDetail.vue       # 独立便签窗口
│     ├─ composables/
│     │  ├─ use-note-manager.js  # 管理页业务逻辑
│     │  ├─ use-note-editor.js   # 便签编辑逻辑
│     │  └─ use-preferences.js   # 设置与窗口状态
│     ├─ domain/
│     │  └─ note.mjs             # 便签领域纯函数
│     ├─ services/
│     │  └─ desktop-api.js       # Vue 与 Tauri API 适配层
│     ├─ config/
│     │  └─ ui-options.js        # UI 选项常量
│     └─ styles/                 # 主窗口样式
└─ src-tauri/
   ├─ Cargo.toml                 # Rust 依赖与插件
   ├─ Cargo.lock                 # Rust 依赖锁定
   ├─ build.rs                   # Tauri 构建脚本
   ├─ tauri.conf.json            # 窗口、打包、图标配置
   ├─ capabilities/
   │  └─ default.json            # Tauri 权限配置
   ├─ icons/
   │  └─ icon.ico                # 应用与托盘图标
   └─ src/
      └─ main.rs                 # Rust 后端：数据、命令、窗口、托盘、快捷键
```

## 数据存储

运行时数据保存在：

```text
%APPDATA%\com.pawprint.tauri\config.json
```

数据结构包含：

```json
{
  "notes": {},
  "settings": {},
  "mainWindowBounds": {}
}
```

首次启动时，如果 Tauri 版本尚无本地数据，会尝试从原 Electron 应用的数据文件迁移：

```text
%APPDATA%\pawprint\config.json
```
