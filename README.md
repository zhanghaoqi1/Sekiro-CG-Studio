# Sekiro CG Studio

面向《只狼》过场动画制作的 Windows 桌面编辑器。在同一工作区里编排角色动作、调整相机与焦点、预览镜头衔接，最后导出原生过场数据。

![多轨剪辑工作区](docs/Studio-Layout/graphite.png)

## 制作流程

1. **组织分镜**　从原生 CG 导入场景，在大图与紧凑列表之间切换，拖动卡片调整顺序。
2. **编排动作**　在时间轴上裁剪片段、设置速度曲线、调整重叠区间。角色变换、相机与焦点分别记录关键帧。
3. **调整镜头**　切换镜头预览和自由观察，使用两点运镜、三维路径或贝塞尔曲线调整机位和节奏。
4. **检查输出**　预览字幕、声音事件与灯光。原生导出受源数据和模板约束，景深、光照及特效最终表现需在游戏内验证。

![专注构图与三分线](docs/Studio-Layout/compose.png)

## 运行与测试

开发环境为 Windows x64、Node.js 24、npm 和 Python 3。请在仓库根目录运行以下命令。

```powershell
npm ci
npm test
npm start
```

核心测试覆盖动作采样、镜头插值、剪辑操作、工程读写和撤销恢复。此版本在 Windows 上通过 361 项 Node.js 测试。Electron 界面测试和依赖本机资源的集成测试需单独运行。

### 配置游戏数据

这是源码仓库。游戏资源、个人工程、二进制解码器、导出模板和打包运行时均未随仓库分发。完整导入和导出需要准备下列本机依赖。

- 在偏好设置中指定游戏目录，也可通过 `SEKIRO_GAME` 指定。部分压缩资源需要本机游戏安装中的 Oodle 库。
- 资源读取依赖 PowerShell、SoulsFormats、SoulsAssetPipeline 及 Soulstruct / Soulstruct-Havok。具体路径见 [配置入口](backend/config.py)。可用 `SEKIRO_PYTHON_DEPS` 指定 Python 依赖目录。
- [动画解码器](backend/decoder) 使用 .NET 6 Windows x64，构建时将 `NativeLibraryPath` 指向依赖 DLL 所在目录。音频索引工具的构建入口见 [build.py](native/audio-index/build.py)。
- 原生导出需配置匹配的 HKX、MQB 和封包模板。请将工程和同名的 `.assets` 目录一起备份。跨电脑迁移时检查素材源路径。
- `npm run build` 用于准备好本地 `runtime/` 和 Electron 压缩包后的 Windows 打包。详见 [打包脚本](scripts/package.mjs)。

## 代码导航

| 模块 | 职责 |
| --- | --- |
| [editor/core](editor/core) | 工程模型、动画求值、关键帧与时间轴算法 |
| [editor](editor) | Three.js 视口、分镜、曲线及属性面板 |
| [desktop](desktop) | Electron 窗口、IPC、后台任务和工程存储 |
| [backend](backend) | Python 与 PowerShell 资源处理、原生格式读写 |
| [scripts/bake.mjs](scripts/bake.mjs) | 按时间轴采样并生成导出数据 |
| [tests](tests) | 核心逻辑、界面交互与读写回归测试 |

## 许可

编辑器源码采用 [GPL-3.0-or-later](LICENSE)。独立 FEV 索引工具遵循其[单独许可](native/audio-index/LICENSE)。其他组件见 [第三方说明](THIRD-PARTY-NOTICES.md)。本项目为非官方工具，游戏相关权利归各自权利人所有。
