# Lumen Bloom — 太陽と天気を映す花瓶

**[▶ 開く](https://lumen-bloom.saitotakuya0719.workers.dev)**

窓辺に置いた花瓶を、写真のような光で描く3Dウォールペーパー。現在地の緯度経度から計算した太陽・月が窓の外から差し、天気(晴れ/曇り/霧/雨/雪/雷雨)と季節が窓の向こうの空と庭に出る。常時起動できる。

![Lumen Bloom](public/ogp.jpg)

## 特徴

- **週替わりの季節アレンジメント** — 全67種(ひまわり・チューリップ・コスモス・キバナコスモス・アネモネ・ガーベラ・マーガレット・ノコンギク・ポピー・桔梗・芍薬・牡丹・ダリア・マム・小菊・カーネーション・バラ・トルコキキョウ・ラナンキュラス・紫陽花・アナベル・水仙・ラッパ水仙・ムスカリ・ヒヤシンス・ユリ・スカシユリ・アマリリス・ラベンダー・かすみ草・オミナエシ・リンドウ・カラー・アヤメ・花菖蒲・彼岸花・ネリネ・ススキ・クリスマスローズ・クレマチス・秋明菊・ツワブキ・菜の花・アリウム・朝顔・グラジオラス・ホオズキ・吾亦紅・梅・白梅・蝋梅・桃・桜・ミモザ・白木蓮・藤・ハナミズキ・椿・山茶花・クチナシ・金木犀・紫式部・紅葉・南天・ドウダンツツジ・ユーカリ・松)を月ごとに8候補ずつ、週1回自動で入れ替え(同じ花が2週続くことはない)。花に合わせて花瓶も変わる(透明/ロゼ/コバルト/スモークガラス+水入り、白磁/青磁/黒陶/テラコッタなどの陶器、真鍮の金属)。南半球では季節を6ヶ月シフト。`?obj=<id>` で任意のアレンジに固定可。
- **完全プロシージャル生成** — 外部3Dアセット不使用。花びら・葉は輪郭/巻き/反り/波を数値で決めた曲面、筒や鐘の形の花は断面を回した曲面、枝物は節ごとに向きを変えながら伸びる枝に花・葉・実を付ける。寸法はすべて実物のメートル単位。ひまわりの花盤は760個の小花を黄金角の螺旋で並べる。木目・漆喰・葉脈・麻布・庭も数式から作り、画像ファイルは使わない。
- **描き重ねる光** — 1回ごとに太陽・窓の空・照り返し・レンズの位置を少しずつ変えて32〜160回描き、平均する。影のぼけ、花びらを透ける光、背景のぼけはこの平均から出てくる。描き終わると3Dの描画を止め、窓の外だけを軽く動かし続ける。端末が遅ければ回数と解像度を自動で下げる。
- **本物の太陽と窓** — Meeus低精度式による太陽位置計算(外部天文ライブラリ不使用)。窓は赤道側(日本では南)を向き、朝は左、夕方は右から日が差して、桟の影が机を動いていく。
- **ガラスの花瓶** — 光線をガラス・水・茎の中まで追いかけて屈折させる。机に落ちる光の模様も、花瓶を通った光を数えて描く。
- **月光** — Meeus ch.47/48による月位置・月齢計算。夜は室内の灯りと街明かりに、満ち欠けに応じた青い月明かりが加わる。HUDに月相グリフを表示。
- **実天気** — [Open-Meteo](https://open-meteo.com/)(無料・APIキー不要)から現在地の天気を取得し、空の色と光の強さに反映。雨の日はガラスに雨粒が付いて流れ、雪の日は窓の外に積もり、氷点下では窓の縁に霜が付く。雷雨では稲光。
- **季節の庭** — 窓の向こうのぼけた庭は月ごとに色が変わる(桜・新緑・紅葉・冬枯れ)。
- **1週間で咲いて散る** — つぼみから2日で開き、3日咲き、最後の2日で花びらが机に散る。
- **スムーズな遷移** — 新しい時刻・天気・花の絵が描き上がってから、前の絵と1.6秒かけて入れ替わる。
- **HUD+花の解説カード** — 時刻・天気・気温・今週の花(+夜は月相)のHUDと、右下に今週の花の解説(花言葉つき)。どちらもクリック/×で非表示(記憶)。
- **花の図鑑** — 解説カードの「ほかの花を見る」から、12か月分の花を一覧できる。選ぶとその花が花瓶に生けられ、URLにも `?obj=` が付くので、そのまま人に送れる。「今週の花に戻す」で週替わりに戻る。
- **URLパラメータ** — `?lat=&lng=`(場所固定)、`?t=`(時刻シフト)、`?obj=`(sunflower/tulip/cosmos/kibana-cosmos/anemone/gerbera/margaret/nokongiku/poppy/kikyou/peony/botan/dahlia/mum/carnation/rose/lisianthus/ranunculus/hydrangea/annabelle/suisen/rappa-suisen/muscari/lily/sukashiyuri/lavender/kasumisou/rindou/calla/ayame/hanashoubu/higanbana/susuki/ume/roubai/momo/sakura/mimosa/tsubaki/sazanka/kinmokusei/murasakishikibu/momiji/nanten/doudan/eucalyptus)、`?hud=1/0`、`?info=1/0`(解説カード)。
- **常時起動を想定** — タブ非表示中はループ・ポーリング停止、表示中はWake Lockで画面スリープ防止、`prefers-reduced-motion` では静止画運用。

## 起動

```bash
npm install
npm run dev      # http://localhost:5173
```

## 開発

```bash
npm run typecheck   # tsc --noEmit
npm run test        # Vitest（純ロジック）
npm run coverage    # src/engine を 100% カバレッジでゲート
npm run build       # 型チェック + 本番ビルド
```

### 構成

- `src/engine/` — 純ロジック(太陽/月の位置・月齢 `astro/`、花瓶の輪郭/花びら/筒形の花/枝の伸び方/生け方 `geometry/`、窓の向き・構図・庭の季節 `window/`、描き重ねの標本点と画質の段階 `render/`、季節カタログ+週選択 `arrangements.ts`、現在地 `geolocation/`、天気クライアント `weather/`、光の強さと色 `scene-state/`、URLパラメータ `urlState.ts`)。Vitest で 100% カバレッジを維持。Three.js に依存しない。
- `src/scene/` — Three.js の描画。描き重ね `accumulator.ts`、光源 `lightRig.ts`、素材 `litMaterial.ts`+`objects/surfaces.ts`、仕上げと窓の外 `presenter.ts`、GLSL `shaders/`、窓辺の部屋 `objects/windowRoom.ts`、花瓶 `objects/glassVase.ts`・`objects/vase.ts`、花 `objects/flora/`、アレンジ組立 `objects/arrangementFactory.ts`。カバレッジ対象外。
- `src/ui/` — 最小限のDOM(位置情報許可プロンプト・HUD・Wake Lock)。
- `src/orchestrator.ts` — Geolocation/URLオーバーライド→太陽・月ループ→天気ポーリング→シーン更新の結線。
- `src/main.ts` — 軽量ブートストラップ。`orchestrator.ts` を `import()` で読み込む。
- `src/scene/stage.ts` — Three.js 側の入口(別チャンク)。文字の表示を先に済ませてから読み込み、3D の初期化は数タスクに分けて進める。
- `public/` — `manifest.webmanifest`(maskable PNGアイコン)・`sw.js`(オフラインシェル)・`favicon.svg`。

## 技術スタック

- Three.js
- Vite + TypeScript(Vanilla)
- Vitest（`src/engine` 100%カバレッジ）
- Cloudflare Web Analytics（本番のみ）
- Open-Meteo API（天気、APIキー不要）

## 品質指標

Lighthouse と Observatory は 2026-10-27 に Cloudflare Workers の本番 URL で計測した値（Lighthouse 13.5・mobile は 5 回、desktop は 3 回の中央値）。窓辺の描画に作り替える前の値で、公開後に測り直す。

- Lighthouse: **desktop 100/100/100/100・mobile 98/100/100/100**（常時3D描画のTBTは適応フレームレートで6.3s→280msに削減。2026-07-14 の旧ホスティング Vercel では desktop 99・mobile 92）
- Mozilla Observatory: **A+（score 130・tests 12/12）**
- テスト: **707**（2026-12-23 時点・`src/engine` 100%カバレッジゲート・CI強制）
- npm audit: **0件** / gitleaks: **0件**

## ホスティング

本番は **Cloudflare Workers (static assets)**: https://lumen-bloom.saitotakuya0719.workers.dev

2026-08-11、Vercel 無料枠の超過でアカウントが停止（全プロジェクトが
`402 DEPLOYMENT_DISABLED`）したため移行した。ビルド成果物は純粋な静的
ファイルなので Worker スクリプトは無く、`wrangler.jsonc` の `assets` だけで
配信している。セキュリティヘッダーは `public/_headers`（Vercel 時代の `vercel.json` の
`headers` を移植したもの。`vercel.json` は移行後に削除済み）。`npm run deploy` で
build + wrangler deploy。
