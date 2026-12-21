# 葱葱阅读

一个本地优先的 macOS 桌面电子书阅读器，用于个人管理并阅读本地 EPUB、PDF 与 TXT 文件。无账号、无云端同步，书库、文件副本与阅读进度全部保存在本机。

## 功能

- **导入书籍**：支持文件选择器和拖拽导入，可一次选择多个文件；使用 SHA-256 去重；导入时校验文件格式并拒绝损坏、加密或不受支持的文件。
- **书库管理**：展示封面、书名、作者，按最近阅读时间排序；支持移除书籍并确认，移除时删除应用管理的副本与阅读进度，不影响原文件。
- **EPUB 阅读**：基于 vendored `foliate-js` 分页渲染，支持目录侧栏、字号调整（80%–180%）、键盘翻页、阅读进度恢复，以及 PDF 转换电子书硬换行段落的自动合并。
- **PDF 阅读**：基于 `pdf.js` 画布渲染，支持目录跳转、适宽 / 适页 / 自定义缩放、页码导航和阅读进度恢复。
- **TXT 阅读**：连续滚动阅读，自动识别 UTF-8（含 BOM）、UTF-16 BOM，回退到 GB18030/GBK 解码；支持字号调整和按滚动比例的进度恢复。
- **主题**：支持浅色、深色、跟随系统三种模式，切换后保存在本地并同步原生窗口外观。

## 技术栈

- 桌面壳与后端：Tauri 2（Rust）
- 前端：React 19、TypeScript、Vite、Tailwind CSS 4
- EPUB 渲染：`foliate-js`（vendored 在 `src/vendor/foliate-js`）
- PDF 渲染：`pdfjs-dist`
- 本地存储：SQLite（`rusqlite`）保存书籍元数据与阅读进度，文件副本保存在应用数据目录

## 开发

环境要求：macOS、Node.js、Rust 工具链，以及 Tauri 所需的系统依赖。

安装依赖并启动开发模式：

```bash
npm install
npm run tauri dev
```

运行检查与测试：

```bash
npm run typecheck
npm test
npm run build
cd src-tauri && cargo test
```

构建 macOS `.app`：

```bash
npm run tauri build
```

## 本地数据

应用数据保存在：

```text
~/Library/Application Support/com.congcong.reader/
├── library/      # 导入时复制进书库的书籍文件
├── covers/       # 提取或生成的封面图片
└── library.db    # 书籍元数据与阅读进度
```

## 项目结构

```text
src/                  # React 前端、阅读器组件与工具函数
src/vendor/foliate-js # vendored EPUB 渲染引擎
src-tauri/            # Tauri 配置与 Rust 后端（文件校验、书库、SQLite）
docs/adr/             # 架构决策记录
GLOSSARY.md           # 领域术语表
```

## 文档

- [GLOSSARY.md](GLOSSARY.md)：项目术语约定
- [docs/adr/0001-tauri-webview-rendering.md](docs/adr/0001-tauri-webview-rendering.md)：渲染方案决策
