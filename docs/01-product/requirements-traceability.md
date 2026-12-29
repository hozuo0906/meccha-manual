# 要件トレーサビリティ

Status: Accepted

## 2026-12-30 記録後の画像と最後に読む内容を確認する（DEC-146）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-004、005、009、022、NFR-001、004、006、007、ADR-0040、AC-088 | [作成者の入力と練習の拡大図](../09-delivery/tsm-author-reader-2026-12-28.md)。任意欄の記入数、最後の確認点の改行、折り返し後の入力位置と選択範囲、画像不足の判断欄への移動、目視確認後も練習用の枠がないクリック手順への復帰、短い画面での拡大図と練習の開始、記録・編集・練習の移動中の文字の濃さを確認する | extension-editor-browser、extension-reader-ux-browser、extension-recording-quality-browser |
| FR-004、005、011、016、022、NFR-003、004、007、AC-086 | [拡張内の記録と確認](../05-api/extension-recording-and-review.md)で画面変更による欠落と補い方を示す。枠のないクリックの照合、共有画像への反映範囲、最後の説明の記入例、短縮の内訳、原寸での確認と印への移動、黒塗り、差し替え中の拒否を確認する | extension-sidepanel、extension-sidepanel-browser、extension-editor-browser |
| FR-004、022、NFR-007、AC-087 | [受講者による最終確認](../09-delivery/tsm-author-reader-2026-12-28.md)で操作枠の数と目視で読む最後の手順を区別し、中断、再開、前後移動、未練習の枠、途中の未表示画像からの復帰、短い画面で説明の続きを確認する | extension-reader-ux-browser |

## 2026-12-29 手順の見出しを編集する（DEC-144）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-004、005、NFR-004、007、AC-084 | [原稿の編集](../02-ux/phase2-manual-editor-ui.md)で見出しをソフトラップする。見出しと本文の識別、IME、編集履歴、印刷、保存、サンプルでの復帰を照合する | cloud-manual-uiux-browser、cloud-manual-sharing-ui、cloud-office-export-browser、manual-sample-browser |

## 2026-12-29 原稿の中の注目箇所を読み比べる（DEC-143）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-004、005、NFR-001、004、007、AC-083 | [原稿の編集](../02-ux/phase2-manual-editor-ui.md)で注釈合成後の拡大と位置を確認する。広い枠と小さい枠の混在、番号の切替、回転、閉じた後の操作位置、切替中の権限喪失を検査する | cloud-manual-uiux-browser |

## 2026-12-29 端末の下書きを開く（DEC-142）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-004、005、022、NFR-004、007、AC-082 | [端末の編集](../02-ux/phase2-manual-editor-ui.md)で読み込みが完了するまで入力を受け付けない。読取遅延・失敗・読取中の原稿切替・原稿なしからの復帰・複製後の位置を確認する | extension-editor-browser、extension-sidepanel-browser |

## 2026-12-29 拡張の Word・PowerPoint 作成中の案内（DEC-141）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-004、005、024、NFR-001、004、007、AC-064、065、081、ADR-0040 | [端末の出力](../05-api/manual-local-office-export-api.md)で認証した原稿を照合する。進捗、編集による中止、画像と黒塗りの一致、ダウンロード開始、容量超過後の分割と残りの選択、再試行を確認する | extension-office-wiring、extension-office-export-browser、extension-cloud-save-runtime-browser、office-auth-runtime-browser |

## 2026-12-29 入力中の原稿を確認する（DEC-140）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-004、005、NFR-001、004、007、AC-080 | [原稿の編集](../02-ux/phase2-manual-editor-ui.md)で未保存の見出し・注意事項・注釈を確認する。合成済み画像の再利用と手順別の注釈、権限喪失、遅延、サンプルの境界、元の編集位置を確認する | cloud-manual-uiux-browser、manual-sample-browser |

## 2026-12-29 共有画像の比較と練習中の位置（DEC-139）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-012、022、NFR-001、004、007、AC-079 | [受講者の確認](../09-delivery/tsm-author-reader-2026-12-28.md)で配布版の注目箇所と全体像を見比べる。表示形式をまたぐ操作、拡大を閉じた直後と画面を回転中の選択の維持、許可終了後の非表示を確認する | share-viewer-browser |

## 2026-12-29 全体説明・並べ替え・保存後の操作（DEC-138）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-004、005、NFR-004、007、AC-078 | [原稿の編集](../02-ux/phase2-manual-editor-ui.md)で全体説明と手順を区別する。低い画面で順番を確認する。保存中の多重送信を防ぎ、現在の入力先を保つ | cloud-manual-uiux-browser、manual-sample-browser |

## 2026-12-29 共有設定と控え番号の受け渡し（DEC-137）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-005、012、NFR-001、004、007、AC-077 | [原稿の共有](../02-ux/phase2-manual-editor-ui.md)で控えとリンクを区別する。番号への移動、回転、期限切れ、遅いクリップボード応答で表示と選択先を保つ | cloud-manual-sharing-ui、cloud-manual-sharing-failure-browser |

## 2026-12-29 編集位置と説明の見直し（DEC-136）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-004、005、NFR-004、007、AC-076 | [サンプル編集](../02-ux/onboarding.md)で画像と説明を見比べられる。文字拡大、長文、低い画面、キー移動で入力位置が隠れず、見直しを中断しない | manual-sample-browser |
| FR-005、NFR-001、007、AC-076 | [原稿の編集](../02-ux/phase2-manual-editor-ui.md)で日本語変換中の画面縮小、保存の競合、警告後の入力、文末からすぐ戻って読み返すときの保存と縮小、説明文を選択した直後の「読者表示」の位置を確認する | cloud-manual-uiux-browser |

## 2026-12-29 初回の案内と閲覧条件（DEC-135）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-001、004、007、011、022、NFR-004、007、AC-075 | [初回の案内](../02-ux/onboarding.md)で記録前の注意、端末の下書き、サンプル、ログインの用途を区別する。取得失敗を重複表示せず、案内を開いても通信を増やさない | product-auth-browser、manual-sample-browser、[TSM 演習](../09-delivery/tsm-author-reader-2026-12-28.md) |
| FR-013、NFR-004、007、AC-075 | 共有リンクの情報が欠けている場合は、認証や内容取得へ進まず、元のリンクと再送依頼を案内する。同じタブでは前のリンクの表示・入力・未完了の結果を破棄する | all-screen-quality-browser、share-viewer-browser |

## 2026-12-29 記録前の注意と下書きの識別（DEC-134）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-004、007、011、022、NFR-003、004、005、007、AC-074 | [拡張の記録と確認](../05-api/extension-recording-and-review.md)で画像の扱いを事前に伝える。完了した記録の題名と手順数をIDに従って表示する。再訪時は更新日時などで同名の下書きを区別 | extension-recording-quality-browser、extension-sidepanel-browser、extension-sidepanel、[TSM 演習](../09-delivery/tsm-author-reader-2026-12-28.md) |

## 2026-12-29 記録を開始する前の端末内の保存確認（DEC-133）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-007、011、022、NFR-003、004、005、007、AC-073 | [記録の入口](../05-api/extension-recording-and-review.md)で画像・下書きの書き込みを確認。中止・時間切れ・対象タブ変更時は記録せず、失敗理由を示す。復旧後の明示的な再試行で開始 | extension-finish-recovery、extension-native-recording-browser、extension-recording-quality-browser、extension-capture-completion-browser |

## 2026-12-29 編集位置と配布版の確認（DEC-132）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-005、012、NFR-001、007、AC-071 | [原稿の編集](../02-ux/phase2-manual-editor-ui.md)で保存後も本文を見失わず、[共有設定](../05-api/api-contracts.md)で配布済みの題名と確認できた日時を比べる。担当者が再発行を依頼できる | cloud-manual-uiux-browser、cloud-manual-sharing-ui、product-auth-browser |
| FR-012、022、NFR-001、007、AC-072 | [受講者の確認](../09-delivery/tsm-author-reader-2026-12-28.md)。練習の開始前・再開前に注意点を読み、完了後は最後の手順に直接戻る | share-viewer-browser |

## 2026-12-29 記録の入口と担当交代（DEC-131）

| 要件 | 操作と条件 | 検査 |
|---|---|---|
| FR-001、002、004、022、NFR-001、007、AC-069 | [原稿一覧](../05-api/api-contracts.md)で本人の保存先と閲覧範囲を確認。所属なし、同名の所属先、個人ワークスペースを利用できない場合、記録を始める前の案内を分ける | app-auth、cloud-manual-c、product-auth-browser、cloud-manual-ui-browser |
| FR-002、003、013、NFR-001、004、007、AC-066、070 | [担当者の交代](../09-delivery/tsm-author-reader-2026-12-28.md)。権限の再確認、番号とURLのコピー、期限切れの表示、停止結果の照会。管理対象の選択だけでは一覧を検索しない | product-auth-browser、cloud-manual-sharing-ui、app-auth |

## 2026-12-29 確定した操作文と練習の読み返し（DEC-130）

| 要件 | 使う場面と契約 | 回帰検査 |
|---|---|---|
| FR-005、012、022、AC-067・068 | [拡張 0.2.5](../05-api/extension-recording-and-review.md) の操作文には確定した文字だけを使う。原稿の保存中に入力した手順の位置を保ち、配布版で説明末尾の補足を読める | extension-editor-browser、cloud-manual-uiux-browser、share-viewer-browser |

## 2026-12-29 研修の引き継ぎと出力（DEC-128）

| 要件 | 使う場面と契約 | 回帰検査 |
|---|---|---|
| FR-004、005、013、016、022、NFR-004、006、007、AC-013、030、031 | [拡張の練習](../05-api/extension-recording-and-review.md) と [配布版の閲覧](../05-api/api-contracts.md)。複数枠・回転・拡大後に説明と操作箇所を読み直す。未完了の枠、読み上げ名、フォーカス、失効時の消去 | extension-reader-ux-browser、share-viewer-browser |
| FR-004、013、014、022、NFR-001、006、007、AC-011、064、065、ADR-0040 | [印刷](../05-api/api-contracts.md) と [編集可能な教材](../05-api/manual-local-office-export-api.md)。出力する版の再確認、題名の省略、ページ番号、ロゴの有無、補足の改行、画像の寸法と加工済み画素 | cloud-manual-uiux-browser、share-viewer-browser、cloud-office-export-browser、office-export、extension-office-wiring |
| FR-005、022、DEC-126 | 限定配布候補 0.2.4。端末の下書きと認証後の復帰を維持する | extension-sidepanel、extension-cloud-claim |

## 2026-12-28 原稿と配布版の取り違えを防ぐ（DEC-127）

| 要求／判断 | 操作と条件 | 検証 |
|---|---|---|
| FR-001、002、004、022、NFR-001、007 | [保存確認と再開](../05-api/guest-onboarding-and-claim-api.md)。送信前に閲覧範囲を確認。保存先が不明な更新、再開、確定結果の回収を区別する | onboarding-ui、onboarding-recovery-actions、onboarding-ui-browser、onboarding-share-browser |
| FR-002、003、NFR-001、004、007、AC-008、013、016、ADR-0025 | [メンバー追加と引継ぎ](../05-api/cloudflare-access-d1-api.md)。権限の明示選択、形式エラーと権限変更、所属先・本人の切替、転送前の入力破棄、利用停止 | app-auth、product-auth-browser |
| FR-004、005、012、013、014、NFR-001、006、007、AC-011、030、031 | [原稿とリンクの表示](../05-api/api-contracts.md)。改題と保存の競合、共有期限の再確認、発行中と結果不明の再表示、同名の別原稿、認証切れ、期限後のコピー抑止、同時刻の再発行、停止の取消と再発行、手順内の画像移動、練習枠、配布版の印刷条件 | cloud-manual-ui-browser、cloud-manual-uiux-browser、cloud-manual-sharing-ui、cloud-manual-sharing-failure-browser、share-link-backend、share-viewer-browser |
| FR-005、009、ADR-0040 | 画像追加直後に別のタブで永続化された版を確かめる。元の手順と画像の照合条件を保ち、書込み中の状態で検査を終えない | extension-editor-browser |

## 2026-12-28 TSM の手順を作る人と使う人（DEC-126）

| 要求／判断 | 操作と条件 | 検証 |
|---|---|---|
| FR-004、005、009、022、NFR-001、004、006、007、ADR-0040 | [端末内の編集](../05-api/extension-recording-and-review.md)。短縮案で選択中の任意入力欄の数を示し、空欄から項目名・操作箇所の名前・最後の確認点を補う。画像の拡大、未反映入力の破棄確認、原本保全、画像番号、確認待ちと準備済みの区別 | extension-editor-browser、extension-sidepanel-browser |
| FR-002～005、012～014、024、NFR-001、007、DEC-121 | 認証前の確認から画像へ移動。手順単位の要確認数、目視確認すべき画像数、目視の記録がない準備済み画像から最初の手順への移動、保存先の表示を区別。未描画・差し替え・欠落・メニュー越しの確認、長押し、連打と遅い保存を検査。認証と出力条件は維持 | extension-editor-browser、extension-cloud-claim、extension-office-wiring、office-auth-runtime-browser |
| FR-004、013、016、NFR-004、006、007、DEC-122、123 | [閲覧と練習](../02-ux/experience-principles.md)。タップ位置、複数の枠の拡大と練習の独立、目次、概要から手順1と確認文への移動、練習のフォーカスに合うキー案内、全体表示・縮小時の拡大とドラッグ、長い説明後の枠への移動と回転、中断した結果・残りの枠・枠の後の最終確認、軽減設定、拡大中の Esc と中断の区別 | extension-reader-ux-browser、share-viewer-browser |
| FR-013、016、NFR-001、004、007 | [共有画像の取得順と復帰](../05-api/api-contracts.md)。同時取得の上限と描画待ち、200件の後半を優先、遅い画像と失敗の区別、手順の一時移動・再読込・元の位置、ロゴ欠落、印刷抑止、拒否・期限・再表示・遅延応答 | share-viewer-browser、[試験例](../09-delivery/tsm-author-reader-2026-12-28.md) |

## 2026-12-28 目次の移動とサンプル編集（DEC-125）

| 要求／判断 | 操作と条件 | 検証 |
|---|---|---|
| FR-004、005、022、NFR-004、006、007、DEC-122、124 | [拡張のプレビュー](../05-api/extension-recording-and-review.md) で練習開始・再開、目次と本文の往復、手順選択の維持。練習で下書きを変更しない | extension-reader-ux-browser、extension-editor-browser |
| FR-004、005、NFR-006、007 | [Web の手順移動](../02-ux/experience-principles.md) で検索中の候補と表示中の手順を区別。幅変更と再選択で入力を維持 | cloud-manual-uiux-browser、manual-sample-browser |
| FR-004、005、NFR-004、007、DEC-111、113、115 | [初回のサンプル](../02-ux/onboarding.md) で画像と説明を一致させ、説明欄に移動。未認証時の送信拒否と明示取り込み、通常の保存・画像編集中の共有制限を維持 | manual-sample、manual-sample-browser、sample-manual-import-ui、sample-manual-import-browser、cloud-manual-sharing-failure-browser、cloud-manual-uiux-browser |
| FR-004、005、NFR-001、ADR-0040 | 合成画面の連続20操作で端末の原本・手順・要確認状態を照合。未確認での出力拒否と確認後の許可、黒塗りで再確認が必要になることを検査。WordとPowerPointは縦横各10枚の黒塗りを画素で確認 | extension-capture-completion-browser、extension-native-recording-browser、extension-cloud-claim、extension-office-export-browser |

連続撮影の比較試験には、比較元のコミット `3c62ca5` が読める作業コピーを使う。合成データだけを対象に `node --test --test-concurrency=1 tests/extension-capture-completion-browser.test.mjs tests/extension-office-export-browser.test.mjs` を実行する。前者では撮影時の原本と明示加工後の描画を別に検査し、元の入力値を操作文・記録情報に含めない。後者はローカルの認証応答を模擬し、生成した2形式から画像を展開して不透明度と色を照合する。

## 2026-12-27 限定配布版 0.2.1 と Web の一覧・検索・練習（DEC-124）

| 要求／判断 | 実装・契約 | 検証 |
|---|---|---|
| FR-007、011、022、NFR-003～005、007 | [記録・下書き検索](../05-api/extension-recording-and-review.md)、開始前の流れ、表示モードの縦横と文字拡大、状態の動き、履歴の位置保持・新着と画像欠落の表示、記録終了時の ID 照合、長い下書き名と画面回転時の再試行、行の消失と検索へのフォーカス移動、Enter 長押しの抑止 | extension-sidepanel-browser、extension-recording-quality-browser、extension-sidepanel、extension-release-blockers |
| FR-004、005、009、022、NFR-004、006、007、ADR-0040 | [手順検索と目次](../02-ux/experience-principles.md)、入力中の行保持、画像保存後の再編集と移動、画像処理中に別の編集をした場合の取り消し・失敗からの復帰、画像確認の二重入力対策、操作文への移動・選択範囲の維持・戻り先、記録文の候補数と反映対象、入力中の変更案と件数通知、表示名と読み上げ名、画像の適用・中止前後の保存と更新、画面幅を変更した後の画像編集の戻り先、200手順、動き軽減 | extension-editor-browser、extension-cloud-claim、extension-office-wiring |
| FR-001、004、005、012～014、024、NFR-001、007 | [Web 一覧・手順・出力](../05-api/api-contracts.md)、更新日時と表示中の識別、取得済み範囲の絞り込み、空の一覧、黒塗り後の PNG の直接検査、狭い画面での出力、保存後の PDF 復帰と競合案内、説明と共有の入力名 | cloud-manual-sharing-ui、cloud-manual-uiux-browser、cloud-manual-tools-browser、sample-manual-import-browser、manual-sample-browser、cloud-office-export-browser |
| FR-002～005、012、014、024、NFR-007、DEC-121 | [保存結果の再確認](../05-api/guest-onboarding-and-claim-api.md)。再試行直後の表示と連打抑止、401 からの復帰、403・404 の区別、結果が未確定のときの送信抑止 | onboarding-share-browser、onboarding-ui-browser |
| FR-004、013、016、NFR-004、006、007、DEC-122、123 | [操作箇所の拡大と残りの練習](../09-delivery/business-editing-2026-12-27.md)、横長の枠の拡大位置と進捗の分離、目印の移動と動き軽減、中断・終了の区別、練習と再開の操作領域、画面回転、最後の手順の未操作、画像エラー時の移動と再読込、権限喪失時の表示解除 | extension-reader-ux-browser、extension-editor-browser、share-viewer-browser |

## 2026-12-27 限定配布版 0.2.0 の記録・確認・閲覧（DEC-119～121）

| 要求／判断 | 実装・契約 | 検証 |
|---|---|---|
| FR-006～008、010、011、016、022、ADR-0031 | 記録タブへの復帰、0件での撮影の選択、遷移元の照合（選択・スクロール直後、ボタンとリンクの押下時の縮小を含む）、重複排除、選択欄の定型文、表示幅の実測とウィンドウ復元。[記録契約](../05-api/extension-recording-and-review.md) | extension-sidepanel-browser、extension-caption-browser、extension-navigation-browser、extension-native-recording-browser、extension-mvp、extension-finish-recovery、extension-pending-events、extension-recording-quality-browser |
| FR-004、005、009、022、NFR-004、ADR-0040、DEC-122 | 手順の整理・取消・選択複製・文案の追記、短い画面での目次・説明欄の表示、画像編集中の並べ替え防止、長い目次での画像確認、差し替え中の操作と欠落時の扱い、切り抜き・図形のキーボード操作、端末内の操作練習、プレビューの位置と拡大後の入力復帰、タブ間の競合からの保護。[UX原則](../02-ux/experience-principles.md) | extension-editor-browser、extension-office-export-browser、extension-sidepanel-browser、annotation-redaction-export |
| FR-001、004、012～014、022、ADR-0032、0034、DEC-123 | [導入案内](../02-ux/onboarding.md)、権限に応じた編集、発行前の印刷可否の説明、共有先の閲覧・操作練習・権限拒否時の消去、印刷時の画像エラー | product-auth-browser、cloud-manual-ui-browser、cloud-manual-uiux-browser、cloud-manual-tools-browser、share-viewer-browser、all-screen-quality-browser |
| FR-024、ADR-0040 | [Word・PowerPoint 出力](../05-api/manual-local-office-export-api.md)の文と画像の配置、再試行した出力の取消範囲、Web での個人領域・保存版・権限の再照合 | office-export、extension-office-export-browser、cloud-office-export-browser、extension-cloud-save-runtime-browser、office-auth-runtime-browser |
| FR-002～005、012、014、024、MVP-AC-007、013、019、ADR-0032、0038、0040、DEC-120、121 | [拡張とWebの互換性、旧画面の遅延通知後の表示停止、確認した保存先への固定、ログイン切れ・タブを閉じた後の前回結果に限った照会と画面表示、未入力の原稿と結果照会の切り分け、保存先への再表示、完了画面再読込後の Office 復帰、PDF 印刷への復帰](../05-api/guest-onboarding-and-claim-api.md) | cloud-manual-c、extension-cloud-claim、extension-cloud-claim-runtime、onboarding-ui-browser、onboarding-share-browser、onboarding-recovery-actions、extension-cloud-save-runtime-browser、extension-editor-browser、office-auth-runtime-browser |

テスト名は `tests/` からの相対名で末尾の `.test.mjs` を省略。[実施範囲と限界](../09-delivery/brave-recording-2026-12-27.md)も参照する。

## 2026-11-10 Discord interactions到達不能実装の撤去（DEC-118）

| 要求／判断 | 実装・契約 | 検証 |
|---|---|---|
| ADR-0012／ADR-0014、OQ-031、DEC-118 | interactions実処理を撤去し、2 exact POST callbackの `503 CALLBACK_MIGRATION_IN_PROGRESS` を維持。C1の再実装契約・Bypass OFF、設定診断、通知・登録・binding・env宣言は維持 | B4は両入口×2 pathのスタブ確認へ縮小。詳細な副作用0・405／404・body・mutation境界は既存Worker runtime試験を維持。結果は[実施報告書](../09-delivery/refactor-slice1-discord-removal-2026-11-10.md)を参照 |

## 2026-11-09 レガシーのアーカイブ済み一覧・専用詳細（DEC-117）

| 要求／判断 | 実装・契約 | 検証 |
|---|---|---|
| FR-004、NFR-001／NFR-004、AC-010／AC-011／AC-017、DEC-117 | 通常一覧の「アーカイブ済み」切替から`GET /api/workspaces/{workspaceId}/manuals/archived`へ接続。`list_archived_manuals`内部でcallerのactive所属・owner/admin/editor/viewer、workspace、archivedの両条件を固定。通常一覧非表示と件数・本文上限を維持 | `tests/manual-api.test.mjs`、`tests/manual-editor-ui.test.mjs`、`tests/sql/phase2-archived-manual-read-test.sql`（SQL実DB実行は監督へ引き継ぐ） |
| FR-004／FR-005、NFR-001／NFR-004、ADR-0042、DEC-117 | `GET /api/workspaces/{workspaceId}/manuals/archived/{manualId}`と`get_archived_manual_detail`から既存詳細・復元確認へ接続。同一snapshot、current draft優先／published fallback、active stepsだけ。viewerは閲覧のみ、復元は既存owner/admin/editor・CAS境界。通常SELECT／詳細・D1は変更しない | `tests/manual-edit-api.test.mjs`、`tests/manual-editor-ui.test.mjs`、専用読み取りSQLと既存restore SQL。実DB・実ブラウザ通し検証・CI・正式Reviewは未実施 |

## 2026-11-08 登録後サンプル投入（段階D）

| 要求／判断 | 実装・境界 | 検証 |
|---|---|---|
| FR-001／FR-002／FR-004／FR-005、NFR-001／NFR-004、ADR-0032、DEC-115 | Personal Workspace owner本人の本文なしPOSTで6手順・3画像をclaim保存。予約prefix分離、同梱画像取得時の資格情報非転送、冪等再送・期限切れpending・同時実行 | `tests/cloud-manual-c.test.mjs`（認証・tenant・Team・payload拒否、R2失敗／応答消失、batch rollback、同時保存、改名後の由来保持、finalize直前role変更） |
| FR-004、NFR-001、DEC-060／DEC-115 | D1通常アーカイブのCAS＋append-only監査、migration 0010、revisionとasset保持。アーカイブ後だけ再投入 | `tests/cloud-manual-c.test.mjs`（stale版・viewer・越境・監査rollback・role mutation・監査scope直接DML・INSERT OR REPLACE／更新削除拒否） |
| FR-004／FR-005、DEC-115 | 空状態＋常設panelの明示2入口、二重送信・未保存／処理中guard、遅延応答時preserveDetail、isSample badge | `tests/sample-manual-import-ui.test.mjs`、`tests/sample-manual-import-browser.test.mjs`（1366/1024/390px、POST・一覧／詳細／共有情報GET遅延中の編集保持・focus・元選択、再試行・archive取消／再投入） |
| FR-004／FR-005、PR #298 P1 `4506316594` | `openManual`全経路で取得開始時の編集世代・処理番号を本文反映直前に再照合し、待機中の入力・dirty・focusを保持。保存成功時の更新版・追加手順IDは照合後に引継ぐ | `tests/cloud-manual-ui-browser.test.mjs`の`cloud manual reload/save preserves unsaved edits made while share metadata GET is pending`（通常再読込／保存後再取得の共有GET遅延、本文・dirty・離脱保護・選択保持と次の保存） |

## 2026-11-08 拡張なし受入用サンプル（段階A）
## 2026-11-08 拡張なし受入用サンプル（段階B）

| 関連要件／受入条件 | 実装・契約 | 回帰 |
|---|---|---|
| FR-004／FR-005の閲覧・編集境界、NFR-001／NFR-004、ADR-0032、DEC-111／DEC-113 | `/manuals/sample`から合成6手順／3画像を通常Webエディタの編集状態へ投入。文章・手順構成・undo／redoをメモリ内編集、確認後fixture再投入。保存不可・離脱時消失を明示。保存は登録案内、共有／出力／画像編集／brandingは禁止。偽workspaceとguest永続化なし | `manual-sample.test.mjs`（静的配信・共通API gate・既存routeの認証拒否）、`manual-sample-browser.test.mjs`（文章編集・追加上限200／削除／ボタンとAlt矢印並べ替え・undo／redo・読み直し確認／取消・1366/1024/390px・keyboard・無効操作dispatchを含むread／write 0回） |
| 初回導線の限定入口 | ログインと0件一覧だけに「サンプルを見る」。LP・検索0件・既存一覧は非表示 | `manual-sample-browser.test.mjs`、`manual-editor-ui.test.mjs` |

## 2026-11-08 受入第一弾（#272／#232）

| 対象要件／受入条件 | 画面契約・実装 | 回帰 |
|---|---|---|
| FR-001／FR-002／FR-011／FR-022、MVP-AC-010／011／013 | `onboarding-assets.ts`: prepare・fingerprint照合後の保存サマリーと送信確認、取消、確認後TTL検査とsnapshot再準備・fingerprint再照合、確定結果回収の継続 | `onboarding-ui-browser.test.mjs`（11分待機後の保存・不一致時送信0・15分TTL切れの再準備0）、`onboarding-recovery-actions.test.mjs`（実拡張snapshot期限切れ後のロゴ保存・確定結果回収のprepare 0）、`onboarding-share-browser.test.mjs` |
| #272／#232、NFR-004の情報露出・日本語案内 | `onboarding-assets.ts`: 既知コードの日本語化、未知コード非表示、タイトルtextContent | `onboarding-ui.test.mjs`、`onboarding-ui-browser.test.mjs` |
| #232／232-4、FR-002の初回導線 | `onboarding-assets.ts`: 保存準備画面introの初出だけにワークスペースの説明を追加。通常画面の文言・保存確認サマリーは維持 | `onboarding-ui.test.mjs`（既定HTML1回・Office差し替え・通常asset非露出）、`onboarding-ui-browser.test.mjs`（保存・共有復旧・Word・PowerPoint表示1回） |
| FR-004／FR-011、#232の初回空状態 | `app-assets.ts`: 編集権限のある0件一覧の「手順書を作る」からタイトル入力へ移動 | `manual-editor-ui.test.mjs`、`e2e/phase2-manual-editor.spec.mjs` |

契約は`docs/02-ux/onboarding.md`、`docs/05-api/guest-onboarding-and-claim-api.md`、ADR-0032の送信確認境界に同期する。外部認証・実環境への配信と受入の合否はローカル回帰と区別する。

Issue #283 auth route regression は、product cookie → Access assertion → configured legacy Supabase cookie の credential precedence と、Supabase 未設定 legacy cookie の fail-closed 境界を `tests/product-auth.test.mjs` で検証する。OAuth start は`APP_BASE_URL`とrequest originの完全一致を先に確認し、別名originではlimiter／D1／cookie／redirectの副作用を発生させない。OAuth start の既存期限（10分）を超えた transaction は start 1回につき最大100件だけ cleanup し、cleanup と INSERT の atomic batch、101件目の継続 start、未期限切れ consumed 行の保持、storage failure 分類を同じテストで確認する。

Issue #283の認証状態遷移は、`GET /api/session`の`authMode: "product" | "access"`を正本とする。`manuals.status`と`members.status`は機能の移行状態を示し、認証方式判定には使わない。D1 member routeが有効な環境では`members.status: "ready"`を返す。password login成功時の製品session revoke/clear、product OAuth成功時のlegacy access／refresh cookie clear、product logoutのJSON成功応答、期限切れproduct 401の製品ログイン復帰を`tests/product-auth.test.mjs`と`tests/app-auth.test.mjs`で確認する。OAuthの同一provider並行start、callback順序、cancel、未知／不正stateはtransaction固有cookieのunit回帰で確認する。

Issue #283 / PR #287の追加回帰: 未認証・期限切れ製品利用者のHTML `/manuals` 再訪は固定ログイン先へ戻し、JSON/APIの401とstorageの503を維持する（`tests/product-auth.test.mjs`）。passwordフォームを表示済みのprovider再取得では、編集中の値とフォーカスを保持する（`tests/app-auth.test.mjs`）。

PR #287のOAuth主体変更P2（2026-11-08、FR-001／FR-002、NFR-001／NFR-004、AC-016、ADR-0041）: callback成功302をrootの完了処理へ接続し、既存Web Lock・認証世代更新・BroadcastChannel通知を経て元操作へ復帰する。`tests/app-auth.test.mjs`で共有Cookieがuser-Aからuser-Bへ変わる二タブ、旧画面からの作成防止、lock待機、同期不能、固定戻り先、通常読込の通知反復不在を検証する。`tests/product-auth.test.mjs`で成功Locationの契約、`tests/product-auth-browser.test.mjs`と`tests/office-auth-runtime-browser.test.mjs`でGoogle／ChatGPTのhandoff・Office復帰を確認する。

### Issue #283 製品認証の実装対応

| 要求 | 実装／検証 | 状態 |
|---|---|---|
| first-party Google／ChatGPT認証とD1 membership | `apps/worker/src/product-auth.ts`、既存`D1OnboardingRepository`、`migrations/0008_product_auth_sessions.sql` | 実装済み（provider外部登録・secret bindingは未完了） |
| session安全境界 | token hashのみの`auth_sessions`、期限・revocation、Secure/HttpOnly cookie、失効cookieのAccess fallback禁止、provider設定時のcookie自然消去・Access assertionなしを`401 SESSION_REQUIRED`へ固定、OAuth transactionごとのcookie分離、D1欠落時もmanual／share dispatchを維持してstorage境界へ分類、Access migration guard時のpassword provider表示抑止、legacy logoutのcredential優先 | `tests/product-auth.test.mjs`、`tests/cloud-manual-c.test.mjs`、`tests/share-link-backend.test.mjs` で確認済み |
| OIDC検証 | Google verified email、SIWC client_secret_basic、issuer/audience/signature/nonce、SIWC subject scope、callback/start失敗時の許可済み戻り先と日本語復帰、limiter拒否と不明結果の429/503分類、別名originの副作用0 | `tests/product-auth.test.mjs` のunit/API、`tests/product-auth-browser.test.mjs`、`tests/office-auth-runtime-browser.test.mjs` で確認済み |
| tenant／管理境界 | 既存D1固定workspace query、Access service token・health分離 | 既存契約を維持、回帰確認対象 |
| rootの製品ログイン／手順書導線 | product／Access sessionの中立的なアカウント表示、`/manuals` canonical link、logout後のprovider-only login。D1 member routeの正常・権限外・越境negativeを`tests/m3-http-d1.test.mjs`、shell／logout回帰を`tests/app-auth.test.mjs`で確認 | 修正済み（実Google SSO後の保存・Office出力は親のstaging／実環境検証範囲） |

## 現行MVP


FR-014 の「PDF export API after auth+claim」は認証と保存後に限る出力契約の名称。現行の実装は確定した版を手順書・画像の API で再取得し、印刷プレビューとブラウザの印刷画面を使う。サーバーで PDF ファイルを生成・保管するエンドポイントは提供しない。
Chrome拡張first、guest-first onboarding、PC/スマホ/タブレットresponsive captureの現行MVPは次を正とする。

| 要件 | 画面/Surface | API | Data | ADR | 受入・テスト | Delivery |
|---|---|---|---|---|---|---|
| FR-001 | OUTPUT-GATE, Access認証 | Access JWT検証、`POST /api/onboarding/bootstrap` | identities, profiles | ADR-0028, ADR-0032 | MVP-AC-007, 008, 009 | Extension MVP / EPIC-02 |
| FR-002 | 認証後はPersonal Workspace自動準備 | `POST /api/onboarding/bootstrap` | workspaces, workspace_members, identities, profiles | ADR-0028, ADR-0032 | MVP-AC-008, 009 | Extension MVP / EPIC-02 |
| FR-003 | Team設定・管理責任者移管 | workspace member APIs、POST owner-transfer | workspace_members、workspace_owner_transfer_permits、audit_logs | ADR-0028, ADR-0025, DEC-114 | AC-007, AC-008, AC-009, AC-014、d1-workspace / m3-http-d1 / d1-binding / app-auth | メンバー管理・standard workspaceのowner移管をローカル実装・検証済み（[報告書](../09-delivery/owner-transfer-2026-11-08.md)）。remote D1適用・CI・正式Review未実施 / EPIC-02 |
| FR-004 | Manual editor | manual APIs | manuals, manual_revisions, manual_steps | ADR-0028, ADR-0005, ADR-0035, ADR-0036, ADR-0038, ADR-0042, DEC-117 | AC-010, AC-011, AC-017、Phase2 manual tests、archive/restore・専用読み取りSQL／API／UI回帰（レガシー専用入口はDEC-117、D1側は未決）、画像中心editor／保存状態UI、画像編集dialog回帰 | EPIC-06 |
| FR-005 | Manual editor | manual step APIs | manual_steps | ADR-0028, ADR-0005, ADR-0035, ADR-0036, ADR-0038, DEC-130 | AC-067、`tests/cloud-manual-uiux-browser.test.mjs`、 manual edit/reorder tests、画像欠落時の再記録案内、注釈・mask編集回帰 | EPIC-06 |
| FR-006 | Manual editor | local deterministic suggestion | - | ADR-0009 | manual instruction template tests | EPIC-06 |
| FR-007 | Chrome Extension | extension local capture + 認証後claim API | guest local capture state, 認証後manual | ADR-0031 | MVP-AC-002, 016 | Extension MVP / EPIC-05 |
| FR-008 | Chrome Extension | local event normalization | guest local event state | ADR-0031 | MVP-AC-002, 004, 005 | Extension MVP / EPIC-05 |
| FR-009 | Chrome Extension + Manual | 認証後asset upload / Worker proxy read | local guest assets, private R2 after claim | ADR-0006, ADR-0011, ADR-0031, ADR-0032 | MVP-AC-005, 010, 011 | Extension MVP / EPIC-05 |
| FR-010 | Chrome Extension | local normalization / claim validation | - | ADR-0031 | MVP-AC-004 | Extension MVP / EPIC-05 |
| FR-011 | Chrome Extension editor | local draft generator / claim | guest local draft, manual_revisions after claim | ADR-0009, ADR-0031, ADR-0032, ADR-0035, ADR-0036, ADR-0038 | MVP-AC-005, 006, 010、`tests/extension-editor-browser.test.mjs`、`tests/extension-image-annotations.test.mjs`、`tests/extension-release-blockers.test.mjs`の終了結果不明・復元優先案内、保存成功後の編集画面／下書き一覧二重障害からの再表示案内、ブランド／保存状態／reduced-motion確認 | Extension MVP / EPIC-05/06 |
| FR-012 | Output gate / Share / 担当交代 | `POST/GET/DELETE /api/workspaces/{workspaceId}/manuals/{manualId}/share-links` after auth+claim; explicit expiry/passcode and immutable snapshot CAS、`POST /api/workspaces/{workspaceId}/share-links/search` | `share_links`, `share_grants`, published `manual_revisions` | ADR-0005, ADR-0008, ADR-0028, ADR-0034, DEC-129, DEC-130 | MVP-AC-012, AC-030, AC-031, AC-066, AC-068, `tests/share-viewer-browser.test.mjs`, `tests/share-link-backend.test.mjs`, `tests/product-auth-browser.test.mjs`, `tests/cloud-manual-sharing-ui.test.mjs`, `tests/cloud-manual-sharing-failure-browser.test.mjs` | MVP / EPIC-08 |
| FR-013 | Public share viewer / 20手順の位置復帰・前後移動・囲み枠の拡大と切り替え・共有画面の操作練習 | `POST /s/api/resolve`, `POST /s/api/content`, `GET /s/api/assets/{assetId}` under narrow `/s/` prefix; visibility/pageshowで再検証、再読込は元リンクから再認証 | `share_links`, `share_grants`, private R2 proxy; opaque published step UUIDと手順indexのみ端末へ保持 | ADR-0005, ADR-0006, ADR-0008, ADR-0034, DEC-123 | AC-030, AC-031, `tests/share-link-backend.test.mjs`, `tests/share-viewer-browser.test.mjs`（mock API、実認可とは別） | MVP / EPIC-08 |
| FR-014 | Output gate / PDF | PDF export API after auth+claim | 確定した手順書と画像を再取得、PDF 保存先は利用者が印刷画面で選ぶ | ADR-0032, ADR-0033, DEC-120 | MVP-AC-007, 013, 019、office-auth-runtime-browser、onboarding-share-browser | MVP / EPIC-08 |
| FR-015 | Guide Me | replay APIs | - | - | AC-040 | DEFERRED / EPIC-08 |
| FR-016 | Chrome Extension mode selector | local responsive window control | local capture mode only | ADR-0031 | MVP-AC-003, 015 | MVP / Extension MVP |
| FR-017 | Analytics | product/share event APIs | product events / share analytics | ADR-0030 | `docs/05-api/product-events.md`, MVP-AC-017, 018 | NEXT / EPIC-11 |
| FR-018 | Feedback | comment/report APIs | comments | - | 後続AC | DEFERRED / EPIC-09 |
| FR-019 | Billing | billing APIs, Stripe webhook | billing_customers, checkout_intents, subscriptions, payment_events | ADR-0007, ADR-0022, ADR-0023, ADR-0033 | AC-050, AC-052, AC-054, AC-055, AC-056, AC-057, AC-059, AC-062, AC-063 | NEXT / EPIC-10 |
| FR-020 | AI settings | ai settings APIs | feature flags/settings | ADR-0009 | AC-060 | DEFERRED / EPIC-14 |
| FR-021 | Billing / Usage | billing summary / entitlement APIs | entitlements, usage_counters | ADR-0023, ADR-0033 | AC-051, AC-053, AC-055, AC-058 | NEXT / EPIC-10 |
| FR-022 | Chrome Extension guest editor / Output gate | `POST /api/onboarding/bootstrap`, claim intent、authenticated staged asset PUT、guest claim | guest local IndexedDB等、`workspaces.workspace_kind`、認証後manual/private R2 | ADR-0031, ADR-0032, ADR-0035, ADR-0036, ADR-0038 | MVP-AC-005〜013、Personal Workspace uniqueness／asset retry negative tests、認証後handoff準備表示、注釈焼き込み・raw注釈非送信回帰 | MVP / Extension MVP |
| FR-023 | Markdown / HTML export | export APIs after auth+claim | exports / entitlements when enabled | ADR-0033 | 形式別export tests when enabled | NEXT / EPIC-08 |
| FR-024 | Chrome Extension editor / Office出力 | output gate → authenticated workspace claim → local `buildDocx` / `buildPptx` (`Uint8Array`) | local draft snapshot、認証済みhandoff metadata、端末download | ADR-0040、`manual-local-office-export-api` | AC-064、AC-065、`tests/extension-office-wiring.test.mjs`、`tests/extension-office-export-browser.test.mjs`、`tests/office-auth-runtime-browser.test.mjs`、Office生成器のOOXML／複数画像／長文、認証後のWord/PPT復帰 | MVP / Extension 0.1.9 |
| NFR-007 | Login, extension, editor, share | - | - | - | a11y / keyboard / focus tests | EPIC-13 |
| NFR-013 | - | Business OS cloud runner contracts | Business OS側正本 | ADR-0026 | business-os-runner checks | Business OS #10 |

## 共有停止時の結果不明回復

原稿で共有の停止が拒否されたらAPIの案内を表示し、認証切れ・本人変更なら編集画面を閉じる。停止結果が不明ならURLを消して控え番号だけを保持する。同じ本人・保存先の編集画面では別原稿へ移動しても、元の原稿で照会を再開できる。管理一覧も原稿も `X-Share-Check-Id` で対象を照合し、別番号や閲覧期限切れを停止完了と混同しない。

FR-004／FR-005／FR-012のクラウド編集では、共有作成・停止の応答待ち中は画像編集開始を抑止し、成功応答の全体再描画による編集中dialogの破棄と保存・手順切替の停止を防ぐ。`tests/cloud-manual-sharing-failure-browser.test.mjs`の遅延POST／DELETE回帰で、パネルを閉じた後の編集開始拒否と、応答後の画像適用・保存・手順切替・再編集を確認する。画像編集中の共有開始抑止も同じ回帰で確認する（PR #285、2026-11-08追補）。

## Cクラウド保存の追跡

FR-022のC範囲は、`apps/extension/background/cloud-claim.js`のsender／handoff／schema／chunk検証、`apps/extension/editor/handoff.js`のdraft単位Web Locksとcanonical handoff選択、`apps/worker/src/onboarding-assets.ts`の認証後準備表示とsame-origin claim transport、`apps/worker/src/cloud-manual-assets.ts`の一覧・再表示・編集UIで実装する。APIのserver認可、D1/R2 staged asset、finalizeの正本は`docs/05-api/guest-onboarding-and-claim-api.md`とbackend担当のroute／migration実装を参照する。拡張editorに画像がない手順は最後の画面で補完せず、再記録を案内する。各操作と画像IDを収集するcapture側の実装は別担当の契約で同期する。

受入証跡は、external-origin／unknown schema／期限切れ／oversize／chunk order／credential拒否、mask焼き込み、local failure／cancel／retry／changed-draft retention、同じdraftを2つのMV3 editorタブで保存して1つのhandoff／operationへ収束すること、同じ内容のtimestampだけが変わるprepare／asset start、completed後の新handoff、別draft分離、Web Locks／storage取得失敗時の新URL 0件、一覧→再表示→編集→version競合を対象とする。クラウド手順書画面はタイトル・説明・手順本文の編集、追加・削除・並替え、画像再表示をローカル編集状態へ保持し、明示した一回のdraft PATCHへまとめる。保存中の入力変更は応答で上書きせず、保存結果不明時はclaim状態照会を先に行う。handoff metadataには本文・画像を保存せず、`updatedAt`を除くdraft fingerprintだけを保持する。完了通知はADR-0038に従って`completion-pending`の耐久保存後に原本を保持し、確定cloudRefだけを付与する。転送中の新しい編集と選択を残し、次handoffは同じmanualの期待版をtargetに指定する。metadata／IndexedDBの技術障害は再試行可能にし、新規manualを重複作成しない。主要画面の案内語は「手順書」「操作を記録」「この端末に保存」「ワークスペースに保存」「共有リンクを作成」「キャンセル」「黒塗り」とし、入力欄の値非保存と画像への映り込みを区別して表示する。対応する実ブラウザ証跡は`tests/cloud-manual-ui-browser.test.mjs`と`tests/onboarding-ui-browser.test.mjs`、extension契約証跡は`tests/extension-cloud-claim.test.mjs`に置く。owner限定stagingの実Chrome通し確認とAPI route接続は、統合後の環境証跡として別に判定する。

## セルフサーブbootstrap境界

FR-001 / FR-002の商用MVPは、従来の `SCR-WORKSPACE -> POST /api/workspaces` を初回利用者に要求しない。

`docs/05-api/guest-onboarding-and-claim-api.md` を正本とし、output gateで認証された検証済みhuman Access actorについて、issuer+subject単位でidentity/profile/Personal Workspace/active owner membershipをatomicかつ冪等に準備する。

既存の手動workspace作成APIはTeam/管理用途や既存動作として残してよいが、初回Activationの前提にしない。

FR-001 / FR-002 の atomic bootstrap の保存境界は、D1 migration `0003_d1_onboarding_bootstrap.sql` の `onboarding_bootstrap_operations`（application identity、operation、Personal Workspace、`created_identity`、identity作成時刻との一致、identity作成を示すoperationの一意性）と、`onboarding_signup_events`（server生成 `signup_completed`）で固定する。正常な初回作成、同一operation再送、異なるoperationの並行再送、失敗時rollbackは `tests/onboarding-bootstrap.test.mjs` と `tests/d1-binding.test.mjs` で検証する。

FR-017 は同じoperationの結果からserverが生成する `onboarding_signup_events` を対象とし、event ID・operation ID・workspace・authoritative timestampの一致、created identity以外からの直接挿入、envelope改変・削除を同migrationのD1 triggerと `tests/onboarding-bootstrap.test.mjs` で検証する。product eventの命名・payload正本は `docs/05-api/product-events.md` に従う。

## Product Event

FR-017およびProduct KPIのイベント名称、発行条件、payload、重複排除は `docs/05-api/product-events.md` を唯一の正本とする。

オンボーディング、product requirements、実装コードが別名eventを独自追加しない。

## Chrome拡張responsive capture

0.1.9以降の画像保護はADR-0040を正とする。撮影時の自動alias・自動mask・自動overlayは保証せず、取得画像を端末下書きへ保持する。入力値、Cookie、Authorization、DOM本文、対応表は操作event・操作文・handoff metadataへ保存しない。画面に表示された値が画像へ含まれる場合は、利用者が画像編集で置換または黒塗りを明示適用して確認した画像だけを出力・cloud保存する。OCR、画像内文字、cross-origin iframeは対象外で、手動編集による確認を案内する。旧自動overlay詳細は0.1.8以前の履歴（Superseded by ADR-0040）として保持する。



MutationObserverの追加・除去nodeまたはcharacterDataのoldValue／変更後valueからsplit PIIを照合する際に、各履歴系列を混ぜず、有限値内のASCII local-part直後の`@`またはleading `@`直後のASCII domainを含む明らかなemail partial markerは区切り文字・後続文字に関係なく出現時点で拒否する。孤立した日本語文中の`@`は記録可能とする。128 nodeまたは1024文字の有限予算へ到達して候補を確定できない場合は、通常の長文DOM検出とは別にcaptureをfail closedとする。

numeric fragmentの履歴はcapture期間だけprivacy mutation state内に保持し、同じrendered parentで実際に隣接する可視nodeだけを連結する。変更後の可視valueはchildListとcharacterDataのrecord種別をまたいで同じ系列として照合し、oldValueは別系列に保つ。周囲の空白・句読点および有限の普通文はnumeric coreを含むnodeの判定境界としてだけ扱い、連結時の原文から無条件に除去しない。普通文を含むnodeもnumeric coreがある場合だけ候補へ加え、numeric separatorだけの可視nodeはhyphenまたは空白に限ってbounded sequenceの一部として保持し、それ以外の非numeric separatorでは連結を止める。capture中は同じparentの現在可視textも同じ128 node・1024文字の有限snapshotで確認し、初期から存在したprefixと後続追加の組み合わせを取りこぼさない。予算を超えた未知のmutationはfail closedとし、removeSensitiveMasksで履歴を解放する。

FR-007 / FR-008 / FR-010 / FR-011 / FR-016 / FR-022はADR-0031を正とする。

- MVP capture runtimeはChrome拡張のみ。
- PC / smartphone / tabletの3表示モードを必須とする。
- smartphone / tabletはdesktop Chrome responsive viewportで実現する。
- 終了失敗後の再試行では永続化された`finish_failed` phaseを正として、選択済みのsmartphone / tablet responsive viewportを再適用してscreenshotを生成する。
- MVPでは`debugger` permissionを要求しない。
- guest contentは認証前にD1/R2へ送らない。
- clickのevent labelは固定semantic値へ正規化し、`aria-label`、関連label、placeholder、本文をevent／local draftへ保存しない。安全な短いcaptionを採用した拡張機能内eventだけ`labelSource: "caption"`を付加し、未指定値は後方互換のsemantic fallbackとして扱う。この補助fieldはguest capture APIへ送信しない。navigationはstorage二重障害時も同一session単位のfallbackから後続のevent／draftへ一度だけmergeする。
- 新規画像はrawのまま端末に保持し、手動確認前の出力・cloud claimを拒否する。`tests/extension-native-recording-browser.test.mjs`、`tests/extension-record-alias-state.test.mjs`、`tests/extension-semantic-context-browser.test.mjs`で自動置換の非実行、caption非収集、手動確認境界を検証する。旧自動overlay試験はADR-0040により廃止した。
- scroll baselineは記録開始時に既存要素の位置をseedし、動的に追加された未知要素は初回位置を推測せずseedだけ行い、次の差分から方向を記録する。
- 通常の`capture:event`送信中は離脱警告を出さず、送信失敗が判明して保存成功を確認できないeventとretain中の未保存batchだけをbeforeunload保護対象とする。再送成功まで失敗保護を保持し、送信世代を照合して遅着ACKによる新しいeventの消去を防ぐ。
 - 記録中のサイドパネルは現在の手順番号・操作内容・画像状態を表示し、新しい手順へ追従する。過去位置の閲覧中はスクロール位置を保持し、明示的な最新移動で追従を再開する。現在地表示は保存済み下書き一覧まで含むサイドパネル全体で固定し、終了時はeditorが下書き取得と初回renderを完了した`editor:ready`を確認できた場合だけサイドパネルを閉じる。結果不明・復元待ち・editorの下書き取得／render失敗・readyタイムアウトでは復旧案内を残す（DEC-086、`tests/extension-sidepanel-browser.test.mjs`）。

capture runtimeはcloud claim契約と同じ保存ready画像100件・手順200件を上限とし、保存済みlive画像のIDB件数を画像上限の正本として判定する。通常pauseはdrain前に`paused`意図をsessionまたはrecovery journalへ保存し、両方が失敗した場合はrecorderを停止しない。停止時のpending batchはページ側でclone保持し、sessionまたはjournalへの保存確認後だけreleaseする。recorderのretain確認が欠落または失敗した場合はbatchを空配列として保存せず、releaseや再注入を行わない。release確認が欠落または失敗した場合も成功扱いにせず、保持中のbatchと再試行可能な状態を維持する。上限到達時はrecorderを停止して記録を一時停止し、終了・手順書保存へ案内する。上限到達済みの記録は保存でき、上限超過の保留イベントは追加せず終了処理を妨げない。上限超過を成功扱いにせず、`CLOUD_CLAIM_MAX_ASSETS`を正本として追跡する。

キャンセル後の一時画像削除に失敗した場合は`cancel_failed` phaseでキャンセル意図と復旧情報を保持し、画像削除とsession／journalの終了確認が完了するまで終了済みとして扱わない。既存draftは削除せず、対象ウィンドウが復元可能な場合だけ復元を再試行する。ブラウザ再起動や拡張再読み込みでsessionが失われても、local journalの有効な`cancel_failed`からcleanup専用状態を復元し、旧tab/windowを推測して操作しない。

## Browser Run legacy traceability

以下は過去のBrowser Run設計を削除せず追跡するためのLegacy行であり、現行MVPのFR-007/FR-016実装先ではない。Browser Runが無効な間はMVPリリースGateをブロックしない。

| Legacy requirement | Screen | API | Data | ADR | AC | Issue |
|---|---|---|---|---|---|---|
| FR-007 Legacy | SCR-CAPTURE-START | capture session APIs | browser_sessions, capture_sessions | ADR-0002 | AC-020, AC-023, AC-025 | #57, #84, #86, EPIC-04 |
| FR-016 Legacy | SCR-MOBILE-PREVIEW | mobile preview session API | browser_sessions | ADR-0002 | AC-024, AC-025 | #57, #84, #86, EPIC-04 |

Compatibility marker for the legacy harness checker:

`| FR-007 | SCR-CAPTURE-START | capture session APIs | browser_sessions, capture_sessions | ADR-0002 | AC-020, AC-023, AC-025 |`

`| FR-016 | SCR-MOBILE-PREVIEW | mobile preview session API | browser_sessions | ADR-0002 | AC-024, AC-025 |`

## Cloudflare Access / D1移行baseline

Issue #176のM1〜M4で実装・検証済みのAccess JWT、identity、workspace固定query、D1 atomic write、manual競合・越境テストは、Chrome拡張firstへ変更してもサーバー安全境界として継承する。

旧Supabase/Postgres Phase 1/2実装は移行前baselineであり、D1合格証跡としては使用しない。

商用MVPではCloudflare移行の完了数そのものではなく、guest captureからoutput完了までの利用者価値縦切りと必要なserver安全境界をProduct優先度とする。

## B登録UIスライスの状態

FR-001、FR-002、FR-022のB範囲（output gate、handoff metadata、同一operationIdのbootstrap retry、local原本保持）は実装対象とする。owner限定staging配布版は明示したstaging originだけへ接続し、production・preview・localhost等のoriginは拒否する。配布設定・unit／browser回帰は実装済みとして追跡するが、実Chromeへ導入したstaging通し確認の成否は別の証跡で判定する。guest本文のclaim、asset transfer、完了通知、元outputの再開はC以降の未完了範囲である。

owner pilotのruntime境界は、`wrangler.onboarding.jsonc`、`inspectAppRuntimeConfig`、`tests/onboarding-ui.test.mjs`で追跡する。`APP_ENV`と環境別完全一致originの欠落・不一致、staging originの許可、production placeholderのfail-closedを検証し、既存legacy Supabase runtimeをこのB証跡へ流用しない。
### B handoff期限の受入境界

FR-001、FR-002、FR-022のB実装では、明示された不正／空／重複fragmentの保存値フォールバック拒否、handoff訪問時刻を起点とする15分TTL、期限切れ後の追加request・operationId再発行0回を、`tests/onboarding-ui-browser.test.mjs` の実ブラウザ回帰テストで検証する。期限内の503後reloadは同一operationIdを再利用する既存テストを維持する。
### B handoff history retention

同一タブのhandoff履歴、期限切れtombstone、active pointer、旧単一record移行、保存失敗時の副作用0を `tests/onboarding-ui-browser.test.mjs` の実Chrome回帰で検証する。履歴はsessionStorage存続中だけを保証し、容量上限で既存entryを削除してoperationを再発行しない。

### B期限切れ観測時の保存境界

実ブラウザ回帰では、fragment付きページとfragmentなし再読込の両方で、TTL経過後のクリックをAPIへ送信せず、対象entryを`expired` tombstoneとして保存すること、時計を戻した同一ページ・再読込・同じhandoff再訪でも操作を再開しないことを確認する。`sessionStorage`の保存に失敗した場合は当該ページをfail closedにし、既存履歴を置換せず、永続化成功を主張しない。

### C handoff準備完了の受入境界

FR-001、FR-002、FR-022の登録／共有handoffでは、拡張機能がinactive tabを作成してからWebページの`handoff.page-ready`を受け、自動activate期限内に固定origin・`/onboarding/continue`・tab ID・launch ID・保存済みdraft fingerprintの存在・64桁hex形式・TTLを検証してpageReadyAtだけを記録し、現activeなeditorがrun／launch／tab／期限を再検証した場合だけ対象tabをactivateしてactivatedAtを保存する。tabs.update開始後のactivating中は取消・Esc・新しいhandoff開始を受け付けず、失敗時だけpreparedへ戻して再試行する。handoff作成時のdraft fingerprint照合とclaim本体のrequest fingerprint検証は別境界として追跡する。古い通知、別tab、別origin、期限切れ、保存済みdraft fingerprintの不在または形式不正、利用者が閉じたattemptは副作用0で拒否し、Accessログイン等でreadyを受信できない場合はtimeout後に自動activateせず利用者の明示操作で画面を表示する。ready観測後にauto期限を超えた場合は同じ準備済みtabでmanual継続し、回帰で確認する。実装は`apps/extension/editor/editor.js`、`apps/extension/background/service-worker.js`、`apps/worker/src/onboarding-assets.ts`、回帰は`tests/onboarding-ui.test.mjs`と`tests/extension-editor-browser.test.mjs`で追跡する。

DEC-090の通常Web経路はhashlessページ表示や通常navigationを復帰証明にせず、同じtabの保存済みhandoffで利用者が「保存を再開する」または「保存状況を確認する」を押した場合だけ`handoff.access-return`を送る。初回AccessでWeb側JSが実行されないDEC-092のpayloadなしcontent script経路は自動復帰を維持する。回帰では通常navigationの復帰0回、明示クリックによる復帰、初回native 302、期限切れ結果回収、local原本保持を確認する。

### Issue #264 editor image workspace

全手順を安定したarticleとして表示し、sticky目次の17番選択・scrollspy・入力保持を確認する。専用native dialogの文字・四角・丸・矢印・黒マスク、既存mask継承、取消・保存失敗・再open/reloadを合成fixtureで回帰し、画像差し替え成功時の対象dialogだけの破棄、別画像dialogの保持、bitmap identity不一致時の注釈・mask保存拒否、失敗時の旧内容保持と操作フォーカス復帰、local注釈をclaim assetへ焼き込んだ表示一致とraw注釈非送信を確認する。

## 2026-10-01 画像中心編集の追跡

- DEC-090の自動架空値表示はADR-0040により失効。現行はraw撮影と明示確認、caption保護、画像の理由付き状態、bounded予約、クリック矩形、選択手順中心の編集と取り消し、保存直前の画像pending gateを維持する。
- 実装: apps/extension/capture/privacy.js、content/recorder.js、background/service-worker.js、editor/editor.js、apps/worker/src/cloud-manual-assets.ts
- 検査: tests/extension-native-recording-browser.test.mjs、extension-caption-browser.test.mjs、extension-finish-recovery.test.mjs、extension-editor-browser.test.mjs、extension-cloud-claim.test.mjs、cloud-manual-uiux-browser.test.mjs
- raw captureは同じ画像bytesを端末draftへ保持し、`manual_image_review`の明示確認まで`protected`としてOffice/cloudを拒否する。確認後の同一bytes出力と未確認拒否は、`extension-finish-recovery.test.mjs`、`extension-cloud-claim.test.mjs`、`extension-capture-completion-browser.test.mjs`で追跡する。
- 実画面受入: docs/02-ux/manual-editor-review-rubric.md。各独立評価者80点以上と安全条件の両方が必要。未実行は合格扱いにしない

## 統一編集器の継続保存・チーム書式（2026-10-01）

承認済み統一編集器仕様の「保存前後の一貫性」「保存・認証の中断」「共有の正確さ」と、ユーザー指定のチームテーマ色・ロゴをADR-0038に具体化する。既存FR/ACの安全境界は緩和しない。

| 受入対象 | 契約／実装 | 回帰テスト |
|---|---|---|
| クラウド保存後も同じローカル下書き・選択を保持 | ADR-0038、unified-editor-storage-api、cloud-claim.js | extension-retained-cloud-draft、extension-cloud-claim-runtime |
| 再保存で重複manualを作らず版衝突では保持 | claim target、revision CAS、completed receipt | cloud-manual-cのrepeat local saves／failure rollback |
| 認証済みterminal expiry後の再保存／共有と変更済み原本の保持 | status GETのD1 terminal CAS、bounded handoff.expired、draft gate | cloud-manual-cのexpired create/update race・権限取消、extension-retained-cloud-draftのidentity negative、onboarding-recovery-actionsのsave/share/変更/reload |
| 編集画像の失敗で旧画像を失わない | immutable edit asset予約、条件付きR2、PATCH CAS | cloud-manual-cのedited image upload／tampering／concurrency |
| 保存済み画像A→B→undo Aの再保存 | migration 0007 first_attached_at、same-manual provenance | cloud-manual-cのsaved edited image・rollback・古い未添付／tenant／manual／role negative |
| D1 trigger副作用を含む保存成功の直接変更件数照合 | DEC-103、D1 batch内`SELECT changes()`、CAS／rollback | cloud-manual-cの画像なし・画像あり保存、stale409、途中失敗rollback、share-link-backend |
| チーム書式の権限・tenant境界と共有版固定 | branding versions、private logos、published snapshot | cloud-manual-c branding、share-link-backend published branding、manual-raster |

ブラウザーの視覚・操作確認、remote migration適用、公開配備は上表のローカル単体テストと別に検証する。

| ローカル固有の色・ロゴを保存・共有・印刷へ維持 | claim branding snapshot、safe logo chunk、source_claim_id、draft CAS | cloud-manual-c manual branding、onboarding-recovery-actions rasterized branding、share-link-backend local manual branding |

2026-10-01追補: 記録単位の表示値alias旧契約は[ADR-0039](../03-architecture/adrs/ADR-0039-recording-value-aliases.md)と[API契約](../05-api/recording-value-alias-contract.md)へ履歴として残す。0.1.9以降の正本は[ADR-0040](../03-architecture/adrs/ADR-0040-explicit-image-privacy-and-local-office-export.md)と[端末Office出力契約](../05-api/manual-local-office-export-api.md)とし、撮影時の無加工画像保持、入力値非収集、利用者明示の置換・手動mask、認証・workspace claim後の端末Office生成を追跡する。Node lifecycleとnative two-document/export fixturesを必須回帰とする。黒塗り画像の注釈再露出を防ぐため、annotation-redaction-exportのraw payload検査とnative cloud mask pixel検査を実施する。PDFはFR-014の既存output gate、公開OFF、共有cloud認証を維持する。

Issue #283／DEC-096のcallback参照元抑止とD1失敗分類は`tests/product-auth.test.mjs`、`tests/product-auth-browser.test.mjs`、`tests/office-auth-runtime-browser.test.mjs`で検証する。prepare／bind／run拒否と消費CAS競合を区別し、callback成功・エラーリンク復帰ともReferer無しを確認する。

## ProductログインUI実表示の追跡（2026-10-04）

| 追跡対象 | 利用者に見える挙動 | 実装・回帰 | 状態 |
|---|---|---|---|
| FR-001／FR-002のoutput gate後認証 | 認証方法の取得中は入力欄を表示せず、provider-only環境では利用可能なproviderだけを案内する。providerが1つなら単独案内、2つなら必要な場合だけ「または」を表示する | `apps/worker/src/app-assets.ts`、`tests/app-auth.test.mjs`、`tests/product-auth-browser.test.mjs` | source commit `4cc027ddde4ba34ffacd134c19b317f2f95d379b`で実装、unit 115/115・browser 5/5 |
| 同上の失敗・空設定 | provider取得失敗時はProduct session未確認を含め、password supportを確認するまで既存password formへ戻さず、エラーと再試行を表示する。provider設定が空なら読み込み中のままにせず管理者への案内を表示し、隠したフォームの外にエラーを表示する | 同上 | `worker-runtime` 71/71、Worker harness OK |

この追跡はrootログイン画面の表示と状態遷移に限る。実provider SSO、remote設定、staging／production反映、native Officeアプリの表示結果はこのローカル回帰の成功には含めない。
## PR #284 最終レビュー追補（2026-10-04）

| 追跡対象 | 利用者に見える挙動 | 実装・回帰 | 状態 |
|---|---|---|---|
| Product session未確認を含むprovider取得失敗 | password supportを確認できるまでpasswordフォームへ戻らず、エラーと再試行を表示する。再試行成功時も入力値、return path、focusを保持する | `apps/worker/src/app-assets.ts`、`tests/app-auth.test.mjs`、`tests/product-auth-browser.test.mjs` | 実Worker相当のunitとCFT browser回帰で確認 |
| provider-onlyとlegacy cookieの併存 | Supabase設定がない場合、legacy cookieだけでlegacy routeへ切り替えずProduct routeを維持する。設定済みlegacy backendのpassword session選択は維持する | `apps/worker/src/index.ts`、`tests/product-auth.test.mjs` | legacy cookie 3組の実Worker回帰で401／SESSION_REQUIREDを確認 |

## 2026-11-08 UI回収の対応

FR-004/005/007、NFR-003/004/005/007、MVP-AC-002/004/007/008/009の表示・操作品質を[全画面品質台帳](../02-ux/all-screen-quality-matrix.md)に対応づける。`extension-recording-quality-browser`はpopup/sidepanelの44px・連打・状態取得失敗・復旧・scroll、`extension-editor-browser`は保存失敗・選択目次復帰・欠落下書き、`all-screen-quality-browser`はLP/製品認証/一覧/読者の表示、`ui-quality-lab-browser`は合成画像・keyboard・contrast・PDFを検査する。認証は#287とADR-0041、画像はADR-0040を維持する。native記録・Worker/API認可の既存回帰は表示fixtureで代用しない。実行結果と未実行は[回収報告書](../09-delivery/ui-recovery-2026-11-08.md)へ記録する。

2026-11-08 PR #288追補: クラウド一覧の再取得も失敗した場合、開始時に一覧内へあったフォーカスを新しい再試行ボタンへ戻す。待機中に別要素へ移動した場合はそのフォーカスを維持し、初回取得失敗ではボタンへ自動移動しない。`tests/cloud-manual-ui-browser.test.mjs`でEnter／Spaceによる連続再試行と待機中の検索欄への移動を検証する。対象指摘は`4504498692`、検証記録は[修正報告書](../09-delivery/ui-p2-fix-2026-11-08.md)を参照する。
