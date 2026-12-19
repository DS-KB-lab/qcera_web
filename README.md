# 奇创纪元官网

北京奇创纪元科技有限公司官网，纯静态页面，通过 GitHub Pages 从 `main` 分支根目录发布：https://knewlabs.ai/ 。域名由根目录的 `CNAME` 文件指定（不要删），DNS 在 GoDaddy：`@` 的 4 条 A 记录指向 GitHub Pages（185.199.108–111.153），`www` 的 CNAME 指向 `ds-kb-lab.github.io`。旧地址 https://ds-kb-lab.github.io/qcera_web/ 会自动跳到新域名。合并到 `main` 后会自动部署，结果以仓库 Actions 里的 `pages build and deployment` 为准。

## 页面

每个板块是一个独立网址：

| 网址 | 内容 |
| --- | --- |
| `/` | 首页：总览与各板块入口 |
| `/about/` | 关于我们：团队、服务模式、研究路径、科研合规 |
| `/platforms/` | 五大实验技术服务平台 |
| `/equipment/` | 核心仪器设备 |
| `/datasets/` | 核心医疗数据集 |
| `/devices/` | 医疗器械：首款产品 Neuroboost 磁跃智盒（产品影片、工作流程、硬件、验证结果） |
| `/neuroboost/` | Neuroboost 交互展厅（医疗器械页的子页）：可拆解的三维模型、MRI 滑动对比、SynthSeg 脑区分割、接入流程、66 秒影片 |
| `/followup/` | 患者随访管理系统（规划总览图仍是根目录的 `follow-up.html`） |
| `/hospitals/` | 合作医院地图与名单 |
| `/partners/` | 合作高校与研究机构（2026-10-30 起暂时隐藏，见下） |
| `/contact/` | 联系我们 |
| `/games/` | 游戏分布：公司出品的游戏，可在网页上直接试玩 |
| `/game/` | 跳转到 `/games/` |

旧地址里的 `#about`、`#hospitals` 等锚点会自动跳到对应的新页面。

合作单位页目前暂时隐藏：网站上没有它的页面和入口，`/partners/` 显示 404。名单和 logo 仍保留在 `data.js` 的 `universities` 和 `university_logos/` 里。恢复方法：把页面生成脚本 `build.py`（备份在项目共享文件夹 `qcera-redesign/source/`）里的 `HIDE_PARTNERS` 改成 `False`，重新生成页面后提交，导航、页脚、首页和关于页的入口会一起回来。

注意：2026-12 新增的医疗器械页 `/devices/`、导航里的“医疗器械”和各页编号（01–09）是直接改 HTML 加上的，备份的 `build.py` 里还没有。用旧的 `build.py` 重新生成页面前，要先把这些改动补进脚本，否则医疗器械页的入口会丢。

## 改内容

- 平台、仪器、数据集、合作医院和合作单位都在 `assets/js/data.js`，改这一个文件即可，各页面的数量统计会自动更新。
- 每条内容都有中文 `zh` 和英文 `en` 两份，请同步修改。页面上的固定文字在各页面 `index.html` 里，英文写在同一元素的 `data-en` 属性中。
- 新增合作单位：把 logo 放进 `university_logos/`，再在 `data.js` 的 `universities` 里加一行。`assets/img/logos/` 里的同名 `.webp` 是压缩版，可以不加，缺少时会自动使用原图。
- 新增合作医院：在 `data.js` 的 `cities` 里找到对应城市，把 `[中文名, 英文名]` 加进 `institutions`。新城市需要填写经纬度 `lng` / `lat`。

## 公司定位与用语

官网以医疗器械与医学 AI 为主业（首推 Neuroboost），实验部分只写“按客户提供的实验方案开展实验、交付原始数据”。课题设计只在实验平台页的“服务范围”说明一次：由客户自行完成，公司不提供。首页不出现“课题”。不要再加回“一体化科研服务”“科研全流程”“从课题设计到成果转化”“硕博团队”等说法。网站不再链接外部的“数据集详情平台”。

## 医疗器械

- 页面是 `devices/index.html`，文字直接写在页面里（中文为内容，英文在 `data-en`）。页面上的交互（影片章节跳转、短视频进入屏幕才播放、点图看大图）在 `site.js` 的 `renderDevices()`。
- 图片在 `assets/img/neuroboost/`：`neuroboost-device.webp`、`neuroboost-design.webp` 来自 Neuroboost 产品介绍页；其余（`poster`、`chip`、`exploded`、`workflow`、`t1`、`t2`、`seg`）是从产品影片里截的画面。
- 视频在 `assets/video/`：`neuroboost-film.mp4` 是产品影片（原片 1080p、97 MB，压成 1280×720、H.264 约 1.8 Mbps，约 25 MB）；`neuroboost-software.mp4` 是软件演示短片。换影片时保持 H.264 + AAC 的 mp4，单个文件尽量控制在 30 MB 以内（GitHub 单文件上限 100 MB）。
- 影片章节的时间点写在页面的 `data-seek`（秒），换影片后要一起核对。
- 页面上的验证数字（PSNR、SSIM、Dice）都来自影片里的内部测试画面；页面底部保留了“产品概念与研发阶段、不代表注册或临床验证、暂不用于诊断”的说明，产品拿到注册证或有正式临床数据前不要删。

## Neuroboost 交互展厅

- 页面是 `neuroboost/index.html`，文字写法和其他页一样（中文为内容，英文在 `data-en`）。会随操作变化的文字（部件说明、序列提示、脑区名称）在 `assets/js/neuroboost.js` 的 `PARTS`、`SEQ`、`REGIONS` 三张表里，每条都是 `[中文, English]`。样式在 `assets/css/neuroboost.css`，只在这一页加载。
- 入口：首页首屏的“交互展厅”按钮，医疗器械页首屏按钮和紧接着的入口卡片。导航和页码（01–09）没有变。
- 素材来自 `Neuroboost-Prism-Source.zip`，都做了网页版压缩：`assets/models/neuroboost/` 里 `device.glb`（整机，按上盖、风扇、散热、主板、前后面板、底壳分件）、`cast.glb`（影片里的切片脑模型）、`structures.glb`（由 SynthSeg 标签生成的脑区表面，做过轻微平滑）、`clinic.glb`（扫描仪和阅片工作站）；`assets/data/neuroboost/` 里 `sequences.bin`（FLAIR、T1、T2 各一层，含低场输入、AI 生成、3 T 实采）、`t2-volume.bin`（T2 整套体数据，输入和 AI 生成）、`t2-labels.bin`（分割标签）。影像数据是无损压缩，解出来和源文件逐字节一致。
- 3 T 实采参考只有单层，所以“全脑”模式只比较输入和生成图。T1 三幅图统一乘 1.5 的显示增益，和影片一致，页面上有说明。
- 影片是竖版 `assets/video/neuroboost-prism.mp4`（1080×1920）和手机用的 `neuroboost-prism-720.mp4`。换影片时，一起核对页面里章节按钮的 `data-seek`（秒）。
- 三维部分用 `assets/js/vendor/three-nb.min.js`（three.js r187、GLTFLoader、meshopt 解码器、fflate，均为 MIT 许可，已裁剪并放在本站，不依赖外部 CDN）。需要 WebGL 2，不支持时自动显示静态图。
- 配色含义固定：蓝色是低场输入，橙色是 AI 生成，白色是 3 T 实采。
- 页面上“参考架构示意”“生成结果不等于实际扫描”“不代表诊断准确率”“不用于临床诊断”这几处说明不要删。本页影像来自研究数据，对外发布前要确认影像和衍生内容可以公开使用。
- 本页用了 ES 模块，不能直接双击 HTML 打开，请用下面的本地预览方式。

## 游戏

- 游戏列表在 `data.js` 的 `games` 里，每个游戏一项：介绍文字、数字亮点、截图和试玩地址 `play`。加一项就会多一个游戏板块，首页上的游戏数量也会跟着变。
- 游戏本体放在 `games/<游戏名>/`，是 Cocos Creator 导出的 web-mobile 版本，打开这个目录的 `index.html` 就能玩。截图和标题图放在 `assets/img/games/<游戏名>/`。
- 更新《喵喵收纳馆》：用 one game 项目的正式版导出（`RELEASE=1`：爱心粮仓显示筹备中，猫友簿和金爪杯关闭，去掉试玩用的测试入口）整个替换 `games/miaomiao/`，不要只替换部分文件。换了新版本后，记得一起核对 `data.js` 里的介绍、数字亮点和截图。
- 更新《链子幸存者》：`games/chain-survivor/` 是 GitHub 仓库 `ChuangqiLee/chain-survivor` 里 `release/web/` 的整份拷贝（不是 Cocos 导出，入口同样是 `index.html`），去掉了本地试玩用的 `开始试玩.bat`、`开始试玩.command` 和 `试玩说明.txt`。新版本推上那个仓库的 `main` 后，用新的 `release/web/` 整个替换这个文件夹，同样去掉这三个文件。目前上线的是 e836b23（2026-11-11）的浏览器测试版，已有开始界面、选角色、选单人/双人和场景地面；页面上的图片用的是该仓库 `docs/readme/` 里的概念美术，说明里也写了“测试版”；换上正式版后，请改用游戏截图，并更新 `data.js` 里的说明。
- 《沧海桑田》：`games/canghai/` 由离线版的「开始游戏.html」转成网页版（2026-12-16 版本）。离线版把图片和音效都以 base64 塞在 `window.canghaiOffline.media` 里（约 59 MB）；转换脚本 `tools/canghai_web.py` 把它们拆成单独文件，PNG 转 WebP、WAV 转 AAC（.m4a），映射表改成文件路径，合计约 9 MB。更新时用新的离线版重新运行：`python3 tools/canghai_web.py <离线版的开始游戏.html> games/canghai`（先删掉旧的 `games/canghai/`；需要 macOS 的 `afconvert` 和 Pillow）。页面图片在 `assets/img/games/canghai/`，来自宣发物料里的竖版实机截图和 Logo。游戏在 http 下会尝试注册 `./sw.js`，网页版没有这个文件，控制台会有一条报错，不影响游玩。
- 电脑上点「开始试玩」会在页面里的手机框中打开游戏；手机上会直接进入全屏游戏页。

## 品牌动效

公司 logo 的两道弧线在同一条椭圆轨道上：上弧收尾成 ERA 的 E，下弧起笔就是 CHUANG 的 H。`assets/js/brand.js` 把 logo 当成矢量图形来用（数据来自公司提供的 logo 源文件 `奇创.ai`）：

- 开场动画：每次访问的第一个页面播放一次（约 2.5 秒，点击、滚动或按键可跳过）。两道光从左边点火，沿轨道画出两道弧线，同时一道扫描线把字母和中文名逐个“打印”出来，最后整个 logo 飞进左上角导航。系统开启“减少动态效果”时不播放。
- 导航 logo：鼠标移上去，弧线上会流过一道光（上弧短暂变回 logo 原本的蓝色）。
- 关于我们页：logo 的构造图，标出轨道中心、两道弧线的起止角度和字母基线；鼠标在图上移动会显示坐标。
- 页脚：整幅 logo 线稿，有一束光在上面慢慢移动，鼠标经过的地方亮起原色。
- 右下角圆形按钮：回到顶部，两道弧线随阅读进度填满。
- 换页：新页面从中间像轨道一样展开（Chrome / Edge / Safari 新版本支持，其它浏览器正常跳转）。
- 404 页：两条轨道线绕着 404 缓慢旋转。

换 logo 时需要重新生成 `brand.js` 开头那一行几何数据，原始脚本备份在项目共享文件夹 `qcera-redesign/source/brand/`。

## 目录

```
assets/css/site.css    全站样式
assets/js/data.js      全部内容数据
assets/js/site.js      页面渲染、中英切换、地图
assets/js/fx.js        动效（光标、粒子、标题动画、首页双螺旋）
assets/js/brand.js     logo 动效（开场动画、导航 logo、构造图、页脚、回到顶部）
assets/js/neuroboost.js  Neuroboost 交互展厅（三维、影像对比、分割）
assets/css/neuroboost.css  交互展厅样式
assets/js/vendor/      交互展厅用的三维库（本地托管）
assets/models/         交互展厅的三维模型
assets/data/neuroboost/  交互展厅的影像数据
assets/fonts/          Geist 字体（本地托管，国内可正常访问）
assets/img/            站点 logo、分享图、合作单位 logo 压缩版、游戏截图、Neuroboost 图片
assets/video/          Neuroboost 产品影片与短视频（prism 开头的是交互展厅的竖版影片）
devices/               医疗器械页
neuroboost/            Neuroboost 交互展厅
assets/data/cn.svg     地图底图
games/                 游戏网页版（每个游戏一个目录）
pdf_images/            宣传册图片
university_logos/      合作单位 logo 原图
```

本地预览：在仓库上一级目录运行 `python3 -m http.server`，再打开 http://localhost:8000/qcera_web/ 。
