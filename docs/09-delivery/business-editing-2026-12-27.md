# 0.2.1 の操作と品質確認

Status: Accepted

確認を始めた日 2026-12-27。比較元は PR #303 を含む `74532c2`、拡張 0.2.0。範囲は DEC-124。認証、権限、共有リンクの発行、保存先、DB、課金、外部 AI、操作記録の対象は変更しない。

## 仕事の途中で探し直せること

| 場面 | 操作 | 確認できる結果 |
|---|---|---|
| 過去の下書きから続ける | 下書きが4件以上なら、タイトルや「８手順」で絞る | 読んでいる行を維持。記録中の新しい手順は件数を見て追いつける |
| 編集したい箇所を探す | 目次の検索、または入力欄外で Ctrl＋Shift＋F。「手順 17」や「明日 予約」を入力 | 番号、全角・半角、基本的なかな表記を照合。Esc なら元の操作に戻る |
| 確認の漏れを探す | 拡張の検索で「要確認のみ」を選択 | 画像が未確認・欠落・失敗・準備中の手順を選べる。確認や共有は自動実行しない |
| 小さい文字を確認する | 画像の下の拡大ボタンを押し、複数の枠は前後のボタンで選ぶ | 黒塗りや置換済みの描画を拡大。選んだ枠を白と緑の線で示す。閉じると拡大前の編集に戻る |
| 入れ替えて書き直す | 拡張の目次で上下に移動し、Enter で選択、Alt＋上下で並べ替え | 画像変更後も同じ手順 ID の最新説明を表示。実際に移動した行だけに短く動きをつける |
| 表示中の手順書を確かめる | Web 一覧の更新日時、表示中の印、未保存の表示を確認 | 別の手順書の読込失敗時に表示中の原稿と再読込先を合わせる。権限拒否時は表示を閉じる |
| 研修で操作を試す | プレビューまたは許可された共有画面で「操作を練習」を選ぶ | 手順数と操作箇所数を分ける。後回しにした箇所を再開できる。元の業務システムを操作しない |

検索に使うのは画面で扱うデータだけ。検索文字列や練習状況の保存、計測、サーバー送信は追加しない。拡張と Web の手順検索は同じ照合関数を既存のビルドで配布する。

## GitHub の参考実装

次の固定版の設計・挙動を参照した。各版のライセンスと該当ファイルを確認し、製品の既存の配色と日本語に合わせて個別に実装した。外部のプログラムを実行したり、コード・図版・ブランドを製品に転載したりせず、実行時に外部から読み込む依存も追加していない。

| 参照元・ライセンス | 見た箇所 | 本製品での適用 |
|---|---|---|
| デジタル庁 デザインシステム HTML 実装例（[MIT](https://github.com/digital-go-jp/design-system-example-components-html/blob/afa20527ceb1f60ac40e5165c5acfe08f64a9729/LICENSE)） | [検索](https://github.com/digital-go-jp/design-system-example-components-html/blob/afa20527ceb1f60ac40e5165c5acfe08f64a9729/src/components/search-box/search-box.css)、[手順](https://github.com/digital-go-jp/design-system-example-components-html/blob/afa20527ceb1f60ac40e5165c5acfe08f64a9729/src/components/step-navigation/step-navigation.css)、[進捗](https://github.com/digital-go-jp/design-system-example-components-html/blob/afa20527ceb1f60ac40e5165c5acfe08f64a9729/src/components/progress-indicator/progress-indicator.css)、[状態ラベル](https://github.com/digital-go-jp/design-system-example-components-html/blob/afa20527ceb1f60ac40e5165c5acfe08f64a9729/src/components/chip-label/chip-label.css)、[ボタン](https://github.com/digital-go-jp/design-system-example-components-html/blob/afa20527ceb1f60ac40e5165c5acfe08f64a9729/src/components/button/button.css) | 検索と解除、手順番号、次の操作、進捗の数字と線を分ける。保存先を文字で示し、優先操作を一つに絞る |
| GitHub Primer Behaviors（[MIT](https://github.com/primer/behaviors/blob/34459f446f1389d29697bdd7bb76fdb44ab1b56b/LICENSE)） | [フォーカス移動](https://github.com/primer/behaviors/blob/34459f446f1389d29697bdd7bb76fdb44ab1b56b/src/focus-zone.ts)、[スクロール](https://github.com/primer/behaviors/blob/34459f446f1389d29697bdd7bb76fdb44ab1b56b/src/scroll-into-view.ts) | 長い一覧を一つの Tab 停止位置で扱い、上下・Home・End と選択確定を分ける。行を見せるために目次だけをスクロールする |
| FormKit AutoAnimate（[MIT](https://github.com/formkit/auto-animate/blob/cdaef5660220f562770f84fec6733a13b97438e8/LICENSE)） | [移動前後の矩形と動き軽減](https://github.com/formkit/auto-animate/blob/cdaef5660220f562770f84fec6733a13b97438e8/src/index.ts) | 同じ行の移動前後の差だけを Web Animations API に渡す。画像を複製せず、再操作で前の演出をキャンセルし、動き軽減を優先する |

## 評価と修正

[編集品質基準](../02-ux/manual-editor-review-rubric.md)の7観点と連続出力の確認に沿って合成データで比較した。既存の全画面基準や個別の未確認事項は引き続き適用する。

| 観点 | 目視・操作で見つけた問題 | 改善を確認する方法 |
|---|---|---|
| 視覚階層・文字 | 共有と整理の強い表示がプレビューと競合。狭い縦画面でタイトルの先頭しか読めない | 共有と整理の優先度を下げ、縦画面ではタイトルに1行を割り当てる。320、390、1024、1366 CSS px で確認 |
| 日本語・現在地 | 検索から200番を開いても一覧が1番のまま。練習の2か所目を拡大すると先頭に戻る | 選択番号、画面内の行、Tab の戻り先、拡大した対象を照合する。変換確定だけでは移動しない |
| 操作保持 | 画像保存の後に説明を直すと目次が旧文のままになり、「前へ移動」が反映されない | 選び直さずに説明を書き換え、前へ移動する。ラベル、保存した手順 ID と順番、再確認状態を検査する |
| 並行編集と取り消し | 画像差し替え中の別の入力が画像と一緒に戻る。準備中の復元やエラー案内の消失が起きる | 画像の読み込みと保存を別々に遅らせ、手順検索からの編集、題名・追加・移動・削除の維持、2回ずつの取り消しとやり直し、再表示を検査。失敗時は「元の画像を使う」と元の要確認状態を検査する |
| アクセシビリティ | 切替一覧の背後の操作に Tab で到達できた。キー案内が中間幅で欠けた | 一覧内の Tab 循環と Esc 復帰、強制配色、動き軽減、長文検索を確認。320～1366 CSS px の12条件で案内のはみ出しを再検査する |
| 画面幅・状態 | 長文の上に拡大図を出すと画像が出入りする。大画面で複数の枠を区別しにくい | 現在の1手順だけ描画を維持し、離れたら解放する。12描画フレームの準備・解放の反復は11回から0回。拡大は11条件で元のボタンへの復帰を確認 |
| 動き | 変更行が分かりにくく、連打で次の枠を意図せず完了できた | 入替160ミリ秒、拡大箇所の強調170ミリ秒。動き軽減で移動を止める。同位置の素早い二重押下は1回、離れた位置やキーボードを操作できることを確認 |
| 続けて出力 | 狭い画面で Word を選ぶと出力メニューが閉じ、次の形式を選べなかった | 閲覧専用で Word、PowerPoint の二つを順にダウンロードし、PDF プレビューを開く。各出力の結果とフォーカスを検査する |
| 性能・信頼性 | 200行の目次を文字入力ごとに作り直す。切替時の読込失敗で原稿と再取得先がずれる | 入力中の行の同一性、サーバーエラー、別 ID、別ワークスペース、遅れて到着する結果、権限拒否を検査する |

### 入力の比較条件

2026-12-27 の途中版を隔離 Brave で比較した。画像なしの200手順、1366×768、同じ端末。説明の入力イベントを5回準備した後、30回の入力から一覧のレイアウト読み取りまでを測定した。目次の直下に追加された行は6,000行から0行に、中央値は27.5ミリ秒から1.9ミリ秒になった。保存通信や次の描画を含む利用者の待ち時間はこの測定の対象外。時刻値には端末負荷の影響があるため、回帰試験では時間の固定上限を設けず DOM ノードの同一性と実際の保存内容を比較する。

### 再確認

1. Node.js 24 と既存の Playwright 環境で `npm run check` を実行する。
2. `node --test tests/extension-editor-browser.test.mjs tests/extension-reader-ux-browser.test.mjs` で200手順、画像変更後の移動、黒塗り、拡大、読み手の進行を確認する。
3. `node --test --test-concurrency=1 tests/extension-recording-quality-browser.test.mjs tests/extension-sidepanel-browser.test.mjs` で記録と下書きを確認する。実拡張に対応したテスト用ブラウザーを使う。
4. `node --experimental-strip-types --test --test-concurrency=1 tests/cloud-manual-uiux-browser.test.mjs tests/sample-manual-import-browser.test.mjs tests/share-viewer-browser.test.mjs` で切替、未保存の保持、共有の権限を確認する。
5. 変更後のコミットに対する全必須 CI とレビューを PR で確認する。合成環境の動作から実機の読み上げ、実利用の性能、商用公開の判断を代替しない。
