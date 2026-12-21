# macOS 单平台应用采用 Tauri + WebView 渲染

> 平台范围已由 [ADR-0002](0002-windows-support.md) 扩展到 Windows；Tauri + WebView 的渲染选型仍然有效。

当时葱葱阅读只面向 macOS，因此选择 Tauri（Rust 后端 + WebView 前端）而不是原生 SwiftUI。渲染交给 WebView 里的 foliate-js（EPUB）和 pdf.js（PDF），因此 UI 与渲染栈统一在前端技术栈内，Rust 侧只负责文件、书库和数据库。这个选择难回退：打包、渲染与数据层都建立在其上。

## Considered Options

- **原生 SwiftUI + PDFKit + WKWebView 渲染 EPUB**：启动更快、系统集成更好，但 EPUB 排版仍需引入 Web 引擎，等于维护两套渲染与 UI 技术栈。
- **Tauri + WebView（选中）**：单一前端技术栈，foliate-js 与 pdf.js 生态成熟，个人项目迭代成本更低；代价是包体和内存高于原生，且依赖 macOS WebView 的渲染行为。

## Consequences

- macOS 系统能力需要通过 Tauri command 桥接，不能直接调用 Swift API。
- 渲染问题优先在 WebView 内解决；只有在性能确实不够时才考虑原生渲染方案，并需新 ADR。
