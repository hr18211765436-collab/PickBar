# 即问 AskNow · Windows 首版试用
这是本地开发版，沿用上游 v0.2.0 版本号，未签名。使用蓝色角标和白色引号。与原版分开保存配置，首次运行需要自行登录豆包或配置兼容 API。不要同时运行 PickBar 和即问，避免两个程序抢占全局快捷键或重复弹出划词栏。
## 日常操作
- 左键托盘图标或 Alt+S 截图。右键进入设置、独立提问、查词或退出。关闭设置只关闭窗口。
- 在应用中选中文字后，点对话气泡「添加到提问」。没有对话时新建提问，已有草稿或对话时追加文字。Alt+D 尝试手动取词。终端优先读取 UIA 选区，部分终端可能需要显式复制并粘贴。
- 框选后直接画矩形，点边线重新选择，拖控制点调整尺寸。文字点按输入，双击改字，Shift+Enter 换行。Ctrl+Z / Ctrl+Y 撤销和重做。切换移动工具后可以选中图形移动或删除。
- 截图双击空白处或按 Enter 会直接发起翻译。点对话图标仅带入合成图，输入问题后才发送。再次截图后点同一气泡可追加图片。截图工具栏的 AI 操作依次为 OCR、翻译、解释、添加到提问。所有图片操作都使用合成结果。
- Alt+A 新提问，Alt+Q 独立查词。在提问框可粘贴 PixPin 图片，点击新增缩略图补标，点勾保存。当图片合成后，已有标注不可拆分。
- 底部选豆包或设置中的兼容模型。Enter 发送，Shift+Enter 换行。图片提问请使用支持视觉的模型。多图按加入顺序纵向拼接，较大图片会缩放。追问携带当前引用和前文。发送前确认使用的服务商。
## 当前限制
复用单个结果窗。新建任务前完成当前对话，避免覆盖；外部点击可能隐藏窗口。主动对话未做重启恢复，原生词本仍单独保留。尚未实现完整设置中心、多配置管理、自定义操作、独立多窗口与全部富文本功能。暂不建议处理敏感内容。现有配置文件沿用上游本地存储方式，不要分享配置目录。
## 复现构建
在仓库根目录安装 pnpm 锁定依赖，再执行以下命令。需要 Windows C++ 构建工具、Rust、WebView2 和 Node。
```powershell
pnpm install --frozen-lockfile
pnpm build
cargo build --manifest-path src-tauri/Cargo.toml --features tauri/custom-protocol --release --locked
cargo test --manifest-path src-tauri/Cargo.toml --release --locked --lib
```
生成的独立程序在 src-tauri/target/release/asknow.exe。测试前端需要 puppeteer-core 和 Edge，运行 node tests/desktop.cjs。该测试使用本地模拟 IPC，不会向真实模型发请求。
