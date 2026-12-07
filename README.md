# Modern Strips

**VATSIM 实时机场地面飞行进程单 · TypeScript + React + Vite**

选择机场后，应用读取 VATSIM 官方实时网络数据，只把位于该机场地面的飞机适配成 strip 条。呼号、CID、机型、设备、应答机、飞行计划、航路、位置、地速与高度均来自 VATSIM，不使用演示航班或本地飞行计划。

> 本项目是非官方学习/复刻项目，与 vNAS / VATSIM 无隶属关系。strip 交互与视觉参考 vStrips，但飞机数据以 VATSIM 网络为准。

---

## 数据来源

| 用途 | 官方来源 |
| --- | --- |
| 在线飞行员、飞行计划、控制器、ATIS | [VATSIM Data API v3](https://vatsim.dev/api/data-api/get-network-data) · `https://data.vatsim.net/v3/vatsim-data.json` |
| 全球机场 ICAO、名称、坐标 | [VATSIM Core API map data](https://vatsim.dev/api/core-api/1.0.0/map-data-list) 发布的 [VATSpy 数据](https://github.com/vatsimnetwork/vatspy-data-project) |
| 美国管制席位机场目录 | VATSIM 官方 [vNAS ARTCC API](https://data-api.vnas.vatsim.net/api/artccs)（已同步为静态表，可用 `pnpm sync:us-airports` 刷新） |
| 机场名称、标高、站点与频率 | [VATSIM AIP API](https://vatsim.dev/api/aip-api/get-airport/) · `https://my.vatsim.net/api/v2/aip/airports/:icao` |

- 实时数据流每 **15 秒**重新生成，应用同步轮询；支持手动刷新、断网提示、超时与退避重试。
- 机场选择页与切换菜单仅显示**美国（K / PA / PJ / PH / PW / PG / PM / TJ / TI）且具备管制席位（DEL / GND / TWR / RMP / APP / DEP）的机场**，过滤无管制席位机场；当前**无管制在线**的机场同样保留显示与搜索。
- 进入机场后显示 `GROUND` 机架；无地面飞机时显示明确空状态，不生成模拟数据。
- 可用 `?airport=KBOS` 直接进入指定美国管制席位机场。

### 地面飞机判定

VATSIM v3 数据流**没有显式的 on-ground 字段**。应用结合以下信息推断地面状态：

1. 飞机距最近真实机场不超过 8 NM；
2. 地速不超过 55 kt；
3. 获得 AIP 机场标高后，飞机高度与标高差不超过 200 ft；
4. 高度差超过 50 ft 时，额外限制地速不超过 35 kt。

这是客户端适配规则，不是 VATSIM 官方地面标志。低空进近、长时间滑行或标高异常可能存在边界误判；原始坐标、高度、地速和距离会在 `VATSIM DATA` 面板中展示，便于核对。

---

## 快速开始

需要 Node.js 20+。

```bash
pnpm install
pnpm dev          # http://localhost:5173
pnpm typecheck
pnpm build
pnpm preview
```

打开页面 → 搜索或选择一个机场 → 查看该机场的 VATSIM 地面飞机 strip。

首次加载需要访问 VATSIM 数据流、VATSpy 原始数据和 AIP 接口；三者均支持浏览器跨域访问，不需要登录或 API Key。

---

## 功能

### 机场与实时机架

- 美国机场搜索、活动机场地面数量、在线 ATC/ATIS 与频率提示。
- 每 15 秒同步地面飞机；离地、离开机场范围或断开连接的飞机自动移出机架。
- 新飞机自动分配到较空的机架；已有飞机刷新时保留机架位置、偏移与 11 个标注格。
- 无飞行计划的在线飞机也会显示，缺失字段以 `-` 表示，不补造飞行计划。
- 同一机场最多保留每个 CID/呼号的一条实时 strip。

### strip 内容

- 离场条：呼号、机型/设备、飞行计划分配的应答机、EOBT、申请高度、起飞机场、航路、目的地与 remarks（完整飞行规则、备降场、巡航 TAS、航路时间与燃油时间可在 `VATSIM DATA` 面板展开查看）。
- 到场条：仍保留到场视觉与数据面板分类，strip 本身不显示 CID、实时地速、高度、航向或 POS。
- `VATSIM DATA` 只读面板：过滤当前地面飞机，展开查看飞行员提交的完整 `flight_plan` 原始字段、CID、实时地速/高度/航向/位置、服务器、QNH 与更新时间。
- 打印机可按呼号重新打印当前 VATSIM 飞机条；不提供空白单或本地飞行计划录入。

### 保留的交互

- 拖拽排序、跨机架移动、偏移、键盘选择与移动。
- 点击 8A/8B/10–18 标注格编辑；`Enter` 提交、`Esc` 撤销。
- 右键刷新、打印当前飞机条；本地不能删除 VATSIM 飞机条。
- 深色/浅色主题、音效、默认机架、快捷键面板。

---

## 数据与存储

- 浏览器 `localStorage` 保存主题、音效、默认机架、最近机场、标注和机架位置。
- 存储键为 `modern-strips.state.v2`；旧版离线演示状态不会载入。
- 刷新页面后保留最近机场，但飞机条会重新从 VATSIM 数据流同步。
- 网络失败时保留最后一次成功数据并显示 `STALE` / 错误信息，不会切换为演示数据。
- AIP 请求结果在内存中缓存，避免频繁选择机场触发接口限流。

---

## 项目结构

```text
src/
  App.tsx                     机场导航、VATSIM 同步、拖拽与面板装配
  types.ts                    strip / 飞行计划 / VATSIM 原始字段类型
  lib/vatsim.ts               官方接口、VATSpy 解析、地面判定、字段适配
  hooks/useVatsimNetwork.ts   15 秒轮询、重试、状态与 AIP 缓存
  data/facilities.ts          动态机场地面机架
  data/usAtcAirports.ts       美国管制席位机场静态目录（来源 VATSIM vNAS）
  state/store.ts              reducer、实时同步、标注与机架位置保留
  state/persistence.ts        localStorage v2
  components/                 机场选择、机架、strip、打印机、只读数据面板
  styles/app.css              视觉与响应式布局
scripts/
  sync-us-atc-airports.mjs    从 VATSIM vNAS + VATSpy 刷新美国管制席位机场表
  verify.mjs                  Playwright 可控 VATSIM 数据测试
  capture.mjs                 真实 VATSIM 数据截图
```

---

## 验证

`verify.mjs` 使用 Playwright 驱动本机 Edge，并拦截官方接口返回可控数据，验证机场筛选、地面/空中分类、无飞行计划飞机、实时增删、标注保留、机场切换、标高、断网与空状态：

```bash
pnpm dev --port 5178
node scripts/verify.mjs
```

`capture.mjs` 直接访问真实 VATSIM 数据并生成截图：

```bash
node scripts/capture.mjs
```

---

## 与官方 vStrips 的差异

- 无 VATSIM Connect 登录、无 vNAS 连接、无多控制器同步。
- 不提供本地飞行计划提交、修订、到场 20 分钟模拟、空白单、半单或分隔条。
- 实时飞机条不可本地删除；离开地面后由下一次 VATSIM 同步移除。
- ETA、上一航路点、协调点等 vNAS 字段不在 VATSIM v3 数据流中，保持为空。
- 地面状态为上述客户端推断结果，而非 VATSIM 官方标志。
