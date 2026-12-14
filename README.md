# 潮汐禁区 · TIDEFALL

[点击进入灯塔岛](https://mruo6.github.io/tidefall-arena/)

单人第一人称生存游戏。你和 11 名 AI 同时进入灯塔岛，安全区会不断收缩。留在白圈内并活到最后即可获胜。绿色补给箱可以恢复生命。小地图显示附近的对手和交火位置，决赛阶段会显示所有幸存者。

## 操作

| 动作 | 电脑 | 手机（建议横屏） |
| --- | --- | --- |
| 移动与冲刺 | WASD，按住 Shift 冲刺 | 左侧摇杆，推到底冲刺 |
| 转向 | 移动鼠标，浏览器未锁定时按住左键拖动 | 在右侧空白处滑动 |
| 开火 | 按住左键 | 按住闪电按钮，可同时拖动瞄准 |
| 瞄准 | 按住右键 | 点击准星按钮切换 |
| 跳跃与充能 | 空格、R | 上箭头、环形箭头 |
| 暂停 | P、Esc 或屏幕暂停按钮 | 暂停按钮 |

## 运行和开发

使用支持 WebGL 的现代浏览器打开 `index.html` 即可离线游玩。无须安装依赖、启动后端或注册游戏账号。低性能设备可以在设置中选择流畅画质。浏览器只在本地保存声音、画面精度和视角灵敏度设置。

`index.html` 与 `style.css` 负责界面。`game.js` 包含交互、战局、AI、音效与碰撞。`world.js` 和 `models.js` 生成三维场景和角色。`hero.svg` 为原创大厅插画。可直接把根目录部署到 GitHub Pages。

第三方资源随项目一同提供。Three.js r160 使用 MIT 许可，详见 `THREE-LICENSE.txt`。Anton 和 Noto Sans SC 标题字形遵循 SIL Open Font License 1.1，详见 `ANTON-LICENSE.txt`、`NOTO-LICENSE.txt`。
