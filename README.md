# 智能互動心智圖 · Intelligence Mind Map

> 一套基於 D3.js + Markmap 的高互動性心智圖系統，專為知識整理與課程視覺化設計。

[![HTML](https://img.shields.io/badge/HTML5-E34F26?style=flat&logo=html5&logoColor=white)](https://developer.mozilla.org/en-US/docs/Web/HTML)
[![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat&logo=javascript&logoColor=black)](https://developer.mozilla.org/en-US/docs/Web/JavaScript)
[![D3.js](https://img.shields.io/badge/D3.js-v7-F9A03C?style=flat&logo=d3.js&logoColor=white)](https://d3js.org/)

---

## ✨ 功能特色

| 功能 | 說明 |
|------|------|
| **即時雙欄編輯** | 左側 Markdown 編輯器即時同步右側心智圖 |
| **雙向游標連動** | 編輯器游標移到哪，心智圖就高亮並置中對應節點；反之亦然 |
| **折疊狀態保留** | 編輯文字時，展開/收合狀態完整保留，不自動重置 |
| **Undo / Redo** | 多步驟復原與重做，含折疊狀態快照 |
| **右鍵選單** | 新增子節點、同層節點、獨立根主題、刪除節點 |
| **雙擊行內編輯** | 直接在心智圖節點上雙擊修改文字 |
| **線條樣式切換** | 直角折線 ↔ 曲線連結 |
| **一鍵展開 / 收合** | 全展開時自動使用原生 flextree 佈局，避免節點重疊 |
| **深色 / 淺色主題** | 含 localStorage 記憶 |
| **可拖曳分隔線** | 支援滑鼠與觸控 |
| **手機版響應式** | 上下分割佈局 + 漢堡選單 |
| **匯出** | Markdown (.md) 與 SVG 圖片 |

---

## 🗂 專案結構

```
intelligence-mindmap/
├── README.md
├── 智能互動心智圖/          # 課程大綱心智圖（模組化版本）
│   ├── 可編輯心智圖.html    # HTML 入口
│   ├── script.js            # D3 覆寫 + 所有控制邏輯
│   ├── style.css            # 滾動條、響應式樣式
│   └── 開發 log.md          # 詳細開發歷程紀錄
└── Akasha檔案結構圖/        # 雲端硬碟結構視覺化（進階版本）
    ├── index.html
    ├── script.js            # 含 undo/redo、_relayout override、互斥展開
    └── style.css
```

---

## 🛠 技術棧

- **D3.js v7** — 視覺化核心（hierarchy、zoom、linkHorizontal）
- **Markmap** (markmap-view + markmap-lib) — Markdown → 心智圖轉換
- **Tailwind CSS v3** — UI 樣式（CDN class-based 暗色模式）
- **FontAwesome 6** — 圖示庫

---

## 🔧 核心技術挑戰

### 1. 腳本載入順序問題
覆寫 `d3.linkHorizontal` 以支援直角折線，必須在 D3 載入後、`markmap-view` 初始化前插入，才能在 Markmap 編譯路徑產生器時生效。解法是將覆寫腳本置於 `<head>` 中兩個 CDN 之間。

### 2. Markmap fold 狀態被 `setData` 重置
`mm.setData()` 內部會遍歷並強制套用 `initialExpandLevel` 重置所有節點的 `fold` 標記。解法是在 `setData` **之後**，直接對 `mm.state.data` 寫入折疊快照，再呼叫 `mm.renderData()` 刷新渲染。

```javascript
// ❌ 在 setData 之前 restore 無效
restoreFoldState(root, snapshot);
mm.setData(root);

// ✅ 正確做法：setData 之後覆寫實例狀態
mm.setData(root);
restoreFoldState(mm.state.data, snapshot);
mm.renderData();
```

### 3. `_relayout` 覆寫
Akasha 版本透過覆寫 `mm._relayout`，將 D3 flextree 的可變高度垂直分佈替換為固定行距均勻排列，並在一鍵展開時自動切回原生佈局避免重疊。

---

## 🚀 使用方式

直接用瀏覽器開啟 `.html` 檔案即可，**無需安裝任何依賴**，所有資源均透過 CDN 載入。

```bash
# Clone 專案
git clone https://github.com/your-username/intelligence-mindmap.git

# 直接開啟
open 智能互動心智圖/可編輯心智圖.html
# 或
open Akasha檔案結構圖/index.html
```

---

## 📋 開發歷程

完整的需求演進、踩坑紀錄與解決方案詳見：
- [智能互動心智圖/開發 log.md](./智能互動心智圖/開發%20log.md)

---

*Built with AI-assisted development (Vibe Coding) · 2026*
