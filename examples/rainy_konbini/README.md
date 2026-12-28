# 雨夜のコンビニ — Rainy Night Konbini

> 23時41分、雨。湊が、プリンを食べたいと言う。
> （晚上 11 點 41 分，下著雨。弟弟說，想吃布丁。）

用 three.js 即時算圖的 3D 短篇散步遊戲。澪撐著透明傘跑過斑馬線，到對街的「ツキマート」替弟弟買三樣東西；錢不夠、店員話少、自動販賣機旁邊有一隻躲雨的貓。玩一輪約 6–10 分鐘，結局有三種，由她怎麼對待那把傘決定。

![海報](media/poster.jpg)

作者：林聖崇

## 怎麼玩

**直接玩**：打包後的 `dist/index.html` 是單一檔案（約 8.5 MB），用瀏覽器打開就能玩，不需要網路，也不會連到任何外部主機。

**從原始碼跑**：在 repo 根目錄起一個靜態伺服器。

```bash
npx http-server -c-1 .
# 打開 http://localhost:8080/examples/rainy_konbini/
```

需要支援 WebGL 2 的瀏覽器：打包版是 Chrome／Edge 94、Safari（iOS）15.4、Firefox 98 以後，從原始碼跑則要 Safari 16.4、Firefox 108 以後（依使用到的瀏覽器功能推算；實際跑過的只有 Chromium）。不支援、或素材載入失敗時，會顯示說明畫面，而不是一片黑。

### 操作

| 動作 | 鍵盤滑鼠 | 手機 | 手把 |
|---|---|---|---|
| 走路 | WASD／方向鍵 | 左半邊拖曳 | 左類比 |
| 看四周 | 拖曳滑鼠、滾輪拉遠近 | 右半邊拖曳、兩指拉遠近 | 右類比、十字鍵上下拉遠近 |
| 跑 | Shift | 走る | RB／RT 按住 |
| 拿取、對話、確認 | E／Enter | 右下大鈕（顯示當下的動作） | A |
| 開傘、收傘 | Q | 傘 | X |
| 跑腿清單 | Tab | 點右側紙條 | LB |
| 拍照模式 | P | 暫停選單 | Y |
| 暫停 | Esc | 左上角 | Start |
| 全螢幕 | F | 設定 | 設定 |

手把的按鍵名稱照 Xbox 的標法（PlayStation 的 ✕ 就是 A）。瀏覽器如果不把手把按鍵當成允許播放聲音的操作，畫面會提醒點一下。

介面語言有「日文＋中文」「日文」「中文」「English」四種。第一次打開時跟著瀏覽器的語言走（華語 → 日文＋中文，日語 → 日文，其他 → English），之後以設定裡選的為準。

### 網址參數

`?q=low|mid|high` 固定畫質、`?lang=jz|ja|zh|en` 指定語言、`?mute` 靜音、`?skip` 跳過片頭。

## 展示時要知道的事

- **全螢幕**：按 F，或在設定裡打開。瀏覽器或外層網頁不允許時，設定裡不會出現這一列。
- **換裝置**：直式手機、橫式手機、平板、桌機都有各自的版面；最窄支援 320 px。
- **切到別的分頁或 App**：遊戲會暫停，聲音會停。手機在這段時間收走繪圖資源時，回來會自動重建，從原地繼續；聲音在回來後的第一下點擊恢復。
- **怕晃、怕閃**：設定裡有「減少動態效果」和「減少閃光」（關掉閃電）。系統已開「減少動態效果」時會自動套用。
- **跑不動**：畫質預設為自動，張數不夠時先降解析度，再降畫質等級；都降到底仍不順，會出一張紙條提醒打開瀏覽器的硬體加速。省電模式把張數鎖在 30 時，不會白白降低清晰度。
- **拍照與收據**：可以存成 JPG。瀏覽器擋下載時（例如嵌在別的網站裡）會改成顯示大圖，讓人長按或按右鍵儲存。

## 畫面怎麼做的

| 主題 | 做法 | 檔案 |
|---|---|---|
| 光 | 用 Blender Cycles 把店內外的光線烘焙成環境立方體體積與平面光照圖；執行時所有材質都從裡面取樣，所以暖光會漫到走道，也會落在她身上 | `tools/bake.py`、`js/gi.js` |
| 積水 | 一面平面鏡，加上只往垂直方向拉開的模糊；柏油的每顆石子各自反光，積水處變平，漣漪與腳步會擾動它 | `js/wet.js` |
| 雨 | GPU 實例化雨絲，依附近光源上色，傘下、屋簷下、店內不下雨；地面水花與她腳邊濺起的水分開計算 | `js/rain.js` |
| 澪 | CC0 的 VRoid 模型重做身體、衣服與著色；步態由移動距離驅動，走、慢跑、衝刺連續混合；長髮與百褶裙是自己寫的布料模擬 | `js/heroine*.js`、`tools/heroine/` |
| 透明傘 | 塑膠膜的折射、水珠與流痕，開合有骨架，跑步時傘面會慢半拍 | `js/heroine_umbrella.js` |
| 鏡頭 | 跟隨時避開貨架與牆；真的擋到她的貨架會以細顆粒溶解；過場有分鏡、景深與上下黑邊 | `js/camera.js`、`js/game.js` |
| 後製 | HDR 多重取樣 → 泛光 → AgX 色調映射 → 調色 → 邊緣平滑 → 顆粒；進出店門時眼睛會適應亮度 | `js/post.js` |
| 聲音 | 全部在瀏覽器裡合成：雨、店內悶住的雨、傘面、腳步、門鈴、六段配樂 | `js/audio.js` |

## 素材來源與授權

three.js、fflate 和字型的授權全文在 `LICENSES.txt`，打包時會附在單檔最後面。

- **three.js**：MIT，連同它附的 fflate（MIT，舊版 iOS 解壓縮用）。
- **角色**：以 VRoid 的 CC0 範例模型「Sendagaya Shino」為底，由 `tools/heroine/` 改製（店員同源）。
- **貓、廂型車、計程車、店內設備**：自製，Blender 腳本在 `tools/props_*.py`，其餘在 `js/world_*.js`。
- **圖片**：牆面、柏油、商品包裝、雜誌封面、結局插圖由 GPT Image 生成後整理成圖集；招牌、標籤、海報與街景文字由 `tools/signs/`、`tools/covers/`、`tools/build_textures.py` 用字型排版。店名、品牌與商品全是虛構的。
- **字型**：Shippori Mincho B1、Zen Kaku Gothic New、DotGothic16、Noto Sans TC（SIL OFL 1.1），GNU Unifont 的部分點陣字（OFL 1.1），只留下用到的字。招牌、封面、街景與海報上的字先排成圖片，另外用到 Zen Maru Gothic、Zen Antique、Shippori Mincho、Noto Sans JP、Dela Gothic One、Kaisei Decol、Yusei Magic（同為 SIL OFL 1.1）。

## 重新產生檔案

```bash
node tools/build_single.mjs                 # dist/index.html，需要 esbuild（或設 ESBUILD=路徑）
python tools/subset_fonts.py                # 改過文字之後重切字型
node tools/signs/build_signs.mjs            # 招牌圖集
python tools/build_textures.py <圖> <字型>   # 街景、商品、雜誌的貼圖
node tools/bake_export.mjs <url> scene.bin  # 匯出場景 → python tools/bake.py scene.bin
python tools/heroine/build.py model.vrm     # 女主角
node tools/trailer/record.mjs <url> <dir>   # 逐格錄預告片（分段錄就再跑 join.mjs）→ mix.mjs → cut.mjs
node tools/poster/build_poster.mjs          # 海報；加 --cover 做 480×360 的遊戲大廳封面
```

## 檔案結構

```
index.html            載入畫面與失敗畫面
css/ui.css            介面
js/main.js            主迴圈、設定、畫質
js/game.js            劇情流程、過場、互動
js/script.js i18n.js  所有台詞與介面文字（日、中、英）
js/player.js input.js 移動與碰撞；鍵盤、觸控、手把
js/world*.js          店、街道、設備、商品
js/ui.js share.js     介面；拍照與收據輸出
assets/               模型、貼圖、光照、字型
tools/                產生上述素材的腳本
```

## 已知限制

- 開發時只能用軟體算圖（沒有實體顯示卡）檢查畫面與流程，實機的張數與發熱要以你的裝置為準。
- 音量用數值量過，沒有用耳朵逐段聽過。
