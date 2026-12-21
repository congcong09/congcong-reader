# Windows 支持复用 Tauri + WebView2

葱葱阅读从仅 macOS 扩展到 Windows 10 1803+ 与 Windows 11（x64）。两端共用同一套 Rust 后端和 React 前端，Windows 由 Tauri 的 WebView2 渲染；发布使用 NSIS 当前用户安装包并内置 WebView2 bootstrapper，暂不做代码签名。Windows 的书库放在 Local 应用数据目录，macOS 保持现有目录不变，两端的书库与阅读进度互相独立。

## Considered Options

- **为 Windows 另写原生客户端**：会维护两套 UI 与渲染栈，放弃。
- **从 macOS 用 `cargo-xwin` 交叉编译**：MSI 无法交叉构建，工具链复杂，官方只建议作为最后手段，放弃。
- **MSI 安装包**：需要 WiX 和 VBSCRIPT，且偏向机器级安装，个人使用不需要，放弃。
- **云同步或局域网同步**：超出本地优先的 v1 范围，另议。

## Consequences

- Windows 构建必须在 Windows 或 `windows-latest` CI runner 上进行。
- 未签名的安装包会触发 SmartScreen 提示；Windows 11 开启 Smart App Control 时可能被阻止运行。
- Windows 使用 `%LOCALAPPDATA%\com.congcong.reader`，macOS 使用 `~/Library/Application Support/com.congcong.reader`；两端不共享书库和阅读进度。
- WebView2（Chromium）与 WKWebView 的渲染行为存在差异，EPUB 分页、PDF 画布和主题仍需在 Windows 真机或 VM 上验收。
