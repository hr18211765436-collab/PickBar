# 分支约定
origin 指向 hr18211765436-collab/PickBar，upstream 指向 wmuj/PickBar。初始化时 main 和 upstream-main 均为 f00ea34，dev 用于集成。仅本地建立，远端仓库名称保持不变。
先 git fetch upstream，再在 upstream-main 执行 git merge --ff-only upstream/main。若历史分叉则停下审查。由 dev 切集成分支合并镜像，检查应用标识、配置、窗口、图片出口和工作流。功能使用 feature/*，修复使用 fix/*。通过回归后并入 dev，再升到 main。禁止将日用分支直接覆盖为上游。
后续 CI 区分测试构建与发布，检查上游工作流触发条件及签名配置。保留 MIT 许可及来源说明。
