# 考研数学问答知识库 · 静态演示站

**永久公网地址**：<https://mozhaolong.github.io/kaoyan-qa-kb-demo/>（GitHub Pages，静态托管、无需本机在线）

零构建、零外部网络依赖的单页静态演示站，可直接部署到 GitHub Pages 或任意静态托管。

- **内容**：两道预问真题的真实四层引擎回答快照（2026-12-24 生成）：
  1. 对比武忠祥、张宇和没咋了在微分中值定理构造辅助函数上的解题套路与适用前提
  2. 详细总结近30年来数一数二数三真题里面中值定理的证明大题
- **特点**：本地 KaTeX 渲染 LaTeX；引用标记可定位证据栏；支持「重播推演」「复制回答 Markdown」「推演手记」展开；移动端自适应。
- **注意**：本站是**静态快照**，不连接实时后端或 LLM，不包含原始 PDF；完整可交互 Demo 与部署说明见项目主仓库的 `docs/deployment.md` 与 `docs/static-demo-site.md`（独立静态站仓库中不含这些文档）。

## 本地预览

在**项目主仓库根目录**执行：

```bash
python -m http.server 8765 --bind 127.0.0.1 --directory site
# 浏览器打开 http://127.0.0.1:8765/
```

若已克隆独立静态站仓库（仓库根目录即站点内容），直接执行：

```bash
python -m http.server 8765 --bind 127.0.0.1
```

## 文件说明

- `index.html`：单页结构
- `assets/styles.css` / `assets/app.js`：样式与原生 JS（Markdown + KaTeX 渲染、证据栏、交互）
- `assets/qa-data.js`：由 `scripts/build_static_demo.py` 生成的两题回答快照（含回答、思考、验证、Wiki 命中与 RAG 切片）
- `vendor/katex/`：KaTeX 0.16.11 本地资源（MIT License，见 `vendor/katex/LICENSE`）

## 更新数据

以下命令需在**项目主仓库根目录**执行，并需要本机 8001 BGE-M3、8080 WeKnora Lite、8090 Demo 在线：

```bash
python scripts/build_static_demo.py --capture
# 若 runtime/static_demo 已有原始快照，可省略 --capture 直接复用
```

独立静态站仓库只包含部署成品，不含生成脚本与项目文档；完整手册见项目主仓库的 `docs/static-demo-site.md`。
