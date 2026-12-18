# 源码勘察 · f00ea34
React 18 + TS + Vite 6 + Tauri 2。src/main.tsx 为前端入口。src/views 下 ToolbarView、CaptureView、ResultView、SettingsView 为四个视图。src/lib/markdown.tsx 是渲染起点。
- src-tauri/src/lib.rs 的 TrayIconEvent 左键释放打开设置。后续复用截图快捷键入口。窗口逻辑见 windows.rs。
- selection/windows.rs 先查黑名单，再读 UIA TextPattern，无结果后模拟 Ctrl+C。需识别终端及编辑器内嵌终端焦点，优先只读取选区，失败时提供显式追加或粘贴，避免向 shell 发中断。尚未复现实机根因。
- CaptureView 当前 submit_screen_capture 仅传物理坐标、大小、动作与锚点。需与 screenshot.rs 协调合成像素传递，按图像内容区分缓存。屏幕原图限于编辑生命周期，任何出口都必须经过合成步骤。
- config.rs、history.rs、prompts.rs、doubao.rs、tts.rs 为接入检查点。新增会话与原生词本分开管理。模型凭据使用系统安全存储，历史不含密钥。
- 标注、公式、代码高亮按需加载，窗口闲置释放。建立原版基线后比较常驻内存、冷启动、弹出延迟。无需新增常驻服务。
