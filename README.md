# FormQuote · 3D 列印估價

[開啟估價工具](https://jacky33226.github.io/web-20261230-formquote/) · [我的報價](https://jacky33226.github.io/web-20261230-formquote/#quotes)

1. 使用螺旋花器、20 mm 校正方塊或六角筆筒範例，或匯入自己的 STL。可拖放，支援 ASCII 和二進位格式。範例可直接下載為 STL，下載的是未套用縮放的原始尺寸。
2. 拖曳旋轉，滾輪或雙指縮放。鍵盤聚焦預覽後可用左右鍵、加減鍵及 Home。支援線框、自動旋轉及重設視角。無 WebGL 2 時使用軟體繪圖，光影與網格效果較簡單。
3. 選擇材質、顏色、層高及填充率。縮放為 1 至 500 的整數百分比，數量為 1 至 100 的整數。模型尺寸、表面積、體積與估價即時更新。預覽會自動適應顯示區，請以數值判斷實體尺寸。
4. 可直接匯出未儲存的試算結果，或先儲存報價再從歷史清單開啟、列印、另存 PDF、下載 CSV 或刪除。僅在瀏覽器 IndexedDB 儲存檔名、幾何統計、設定、價格及編號時間，沒有保存或上傳網格。重新整理後可看舊報價，編輯新試算須重新匯入 STL。請使用不含私密資訊的檔名。

## 模型限制

所有座標以 mm 解讀。僅接受一份不超過 15,000,000 bytes 且至多 150,000 個三角面的 STL。依檔案座標各軸縮放後須在 0.1–250 mm 內。模型需封閉，鄰接面須有一致方向。檢查非法座標、退化面、每邊正反配對與體積。表面積為三角面積總和，體積取有向四面體體積總和的絕對值。不會修復網格、辨識所有相交或重疊殼體、判斷壁厚強度或執行切片。請使用單一封閉零件。

## 如何計算

單位為新台幣。這是一組示範係數，沒有即時市場報價、付款、派工或寄送。費用不含支撐、後處理、運費或稅金。

| 材質 | 示範密度 g/cm³ | 每克費用 | 工時倍率 |
| --- | ---: | ---: | ---: |
| PLA | 1.24 | 2.4 | 1 |
| PETG | 1.27 | 3.2 | 1.15 |
| ABS | 1.04 | 3.8 | 1.1 |
| TPU | 1.21 | 5.6 | 1.7 |

- 體積按比例的三次方計算，表面積按平方計算。以表面積乘 0.08 cm 模擬外殼，最多取整體體積。其餘空間依填充率計入，乘數量後得到用料體積。
- 重量等於用料體積乘密度。估計工時為用料體積除以每小時 21.6 cm³，乘工時倍率與 0.2 mm 除以所選層高之比，每件另計 0.15 小時。
- 材料費為總重量乘克單價，工時費每小時 45 元，兩項各自無條件進位到整元，每份報價另計 80 元。顏色不加價。

## 選題

2026-12-30 查閱 Upwork 的[電商](https://www.upwork.com/freelance-jobs/e-commerce/) 3,333 件、[CRM](https://www.upwork.com/freelance-jobs/crm/) 1,290 件和[庫存管理](https://www.upwork.com/freelance-jobs/inventory-management/) 188 件分類樣本。類別會重疊，也有非網站工作，這些數字無法代表全球需求排名或每日新案數。本日依指定清單加做此題。

[12 月 21 日的 3D 列印網站案](https://www.upwork.com/freelance-jobs/apply/Interactive-Website-for-Printing-Startup_~022134873886593722500/)包括 3D 檢視與報價計算需求。本作品將兩者整合成同頁互動，使用者可以在自己的裝置完成試算和匯出。

## 開發與測試

靜態網站直接由主目錄部署。以 Node.js 20+、Chrome 及 Python 3 驗證。在專案目錄執行下列指令，另開終端機跑測試。

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

```sh
npm install --no-save --ignore-scripts --package-lock=false playwright-core@1.66.1 axe-core@4.14.1
node tests/flow.cjs http://127.0.0.1:8080/
node tests/flow.cjs https://jacky33226.github.io/web-20261230-formquote/
```

[流程測試](tests/flow.cjs) 使用新的 Chrome 環境，檢查繁中、英文、日文，320、390、768、1024、1440 像素版面，抽測 axe、重整與跨分頁。尚未驗證 Safari、實體觸控設備和螢幕閱讀器。圖示來自 [Lucide 0.468.0](assets/LUCIDE-LICENSE.txt)。

測試還包含方塊尺寸、ASCII 四面體、二進位往返、非數值、破面、截斷、方向錯誤、超限、快速換檔、數量、價格、列印 PDF、CSV、兩頁儲存、資料庫重試及軟體繪圖。未實測印表機或驗證實際耗材。

### 重新建置檢視器

網站已附本機打包的 [Three.js 0.177.0](assets/THREE-LICENSE.txt)，無外部 CDN 依賴。僅修改 src/scene.js 後才需要重建。

```sh
npm install --no-save --package-lock=false --ignore-scripts three@0.177.0 esbuild@0.25.5
node_modules/.bin/esbuild src/scene.js --bundle --format=esm --minify --legal-comments=none --outfile=assets/scene.js
```
若需符合 git diff --check，在建置後移除著色器來源中的行尾空白。

```sh
node -e "const fs=require('fs'),p='assets/scene.js';fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace(/[ \\t]+$/gm,''))"
```

### 金額進位

兩項費用各自進位。若費用與最接近整元的差距小於或等於該費用乘以 16 倍 `Number.EPSILON`，視為浮點計算誤差並取該整元。其他小數照常進位。20 mm 校正方塊、PLA、0.3 mm、填充 30%、縮放 100%、20 件的材料費 223 元，工時費 239 元，含基本費合計 542 元。新版不改寫既有報價。
