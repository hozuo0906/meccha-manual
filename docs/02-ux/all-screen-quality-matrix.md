# 全画面の品質・状態回復台帳

Status: Accepted

## 2026-12-29 原稿の読者表示（DEC-140）

| 画面 | 利用者の確認 | 検査 |
|---|---|---|
| 原稿・サンプル | 幅1366、768、390、320、横向き568pxで今の手順から読者表示を開く。下に続く注意事項と画像を読み、次の手順の注目箇所を確認する。元の番号と選択箇所へ戻る。保存待ちと手順ゼロでは開始しない | cloud-manual-uiux-browser、manual-sample-browser |
| 画像・権限 | 同じ画像に手順ごとに違う赤枠をつけ、黒塗りと注目箇所を確認する。遅延中に別の手順へ移る。503では画像を再試行し、表示中の403や再読込での編集権限の喪失では原稿を閉じる | cloud-manual-uiux-browser |

## 2026-12-29 受講者が二つの箇所を照合する（DEC-139）

| 画面 | 利用者の確認 | 検査 |
|---|---|---|
| 共有版の閲覧 | 1366×830で注目箇所を上下に並べ、右の画像全体と照合する。Tab で次の箇所へ移り、390×844へ切り替えて Enter を押す。拡大中も同じ切替を行い、閉じた後に同じ箇所を開き直す。幅280、320pxで文字間隔を広げ、注目箇所の番号が行をまたがず、固定メニューの間から本文が見えないことを確かめる。100箇所の画像で現在位置と移動先が重ならないことも確認する | share-viewer-browser |
| 操作の練習 | 320×568、568×320、強制配色で枠と番号、練習の進み具合を確認する。拡大時の連打・終了・期限到達、再確認時に停止された版、画面回転後を確認する | share-viewer-browser |

## 2026-12-29 作成途中の説明と保存操作（DEC-138）

| 画面 | 利用者の確認 | 検査 |
|---|---|---|
| 原稿とサンプル | 「手順書全体の説明」を開いたまま幅と高さを変更する。見出し、入力中の文字、閉じるボタンを確認する。閉じて手順へ戻ると、両方の入力内容が残る | cloud-manual-uiux-browser、manual-sample-browser |
| 原稿 | 高さ240、320、480pxで「並べ替え」から現在の手順の操作列へ移動する。移動だけでは順番は変わらない。横向きで一つ上に動かし、元の位置へ戻す。番号、見出し、操作位置、本文の選択を確認する。保存中の再操作を抑え、完了時には直前の操作先を保つ | cloud-manual-uiux-browser |

## 2026-12-29 管理者へ伝える番号（DEC-137）

| 画面 | 利用者の確認 | 検査 |
|---|---|---|
| 共有設定 | 320×568で停止対象と番号を確認する。横向きにしてもコピー結果が読める。568×320では先頭から番号へ移動できる。ポインターの押下中にボタンが動かない。コピーの拒否と遅い成功で現在の選択先を変えない。期限切れ後もキー操作が共有画面を外れない | cloud-manual-sharing-ui、cloud-manual-sharing-failure-browser |

## 2026-12-29 手順を見ながら説明を直す（DEC-136）

| 画面 | 利用者の確認 | 検査 |
|---|---|---|
| 編集体験 | 390×844で最初の画像と操作列が見え、編集開始時にずれない。320×568で本文を32pxにしたときも、入力位置と説明ラベルが見える。高さを変えても読み返し中は末尾に戻さない | manual-sample-browser |
| 原稿の編集 | 日本語の未確定文字を見出しに反映しない。読み返している箇所が保存後も変わらない。保存の競合で警告が表示されたとき、書きかけの内容と入力位置を保つ。低い画面ではフォームをスクロールできる | cloud-manual-uiux-browser |

## 2026-12-29 初回の案内と共有リンクの開き直し（DEC-135）

| 画面 | 利用者の確認 | 検査 |
|---|---|---|
| ログイン前・記録の案内 | 記録には PC 用の限定配布版が必要。下書きと未加工画像は端末に残り、サンプルの変更は保存されない。ガイドから説明へ戻るだけでは教材を取得しない。動きを減らす設定を反映する | product-auth-browser |
| ログイン欄 | 縦に並ぶときは上部から直接移動。閲覧のみの場合の案内を確認。ログイン方法の取得失敗を一度だけ表示し、再試行で入力を保ち、選んだ操作からフォーカスを奪わない | product-auth-browser、app-auth |
| 共有リンクの不備 | 元のリンクを開き直すか再送を依頼できる。欠落・形式不正でパスコード欄や本文、ログインを出さない。前の入力・拡大図・遅れて届く結果を持ち越さない | all-screen-quality-browser、share-viewer-browser |

## 2026-12-29 画像の注意と下書きの選択（DEC-134）

| 画面 | 利用者の確認 | 検査 |
|---|---|---|
| 拡張の記録パネル・ポップアップ | 開始前に画像の保存先と加工の有無を確認。失敗時は理由と再試行、成功時は題名と手順数を確認できる。記録パネルで0手順の撮影を切り替えて結果を読む | extension-recording-quality-browser、extension-sidepanel-browser |
| 拡張の下書き一覧 | 1件でも件数から一覧へ移動し、記録設定に戻れる。同名・同数の下書きの選択と開き直し、長い題名、画面の拡大、キーボード移動と動きの軽減を確認 | extension-recording-quality-browser、extension-sidepanel |

## 2026-12-29 記録開始と再試行（DEC-133）

| 画面 | 利用者の確認 | 検査 |
|---|---|---|
| 拡張の記録パネル・ポップアップ | 保存不能とタブの問題を区別。開始ボタンから失敗の説明と画像保護の注意を読める。一覧停止時も記録を始めたように見せず、保存先の復旧後は同じ操作でやり直せる | extension-recording-quality-browser、extension-native-recording-browser |

## 2026-12-29 改訂と研修の再確認（DEC-132）

| 画面 | 利用者の確認 | 検査 |
|---|---|---|
| 原稿の編集 | 狭い画面の説明欄から現在位置が分かる。確認待ちで選び直した文字と向きを維持。再保存・画像遅延時の表示領域と印刷の開始条件 | cloud-manual-uiux-browser |
| 共有設定・停止後 | 発行時と保存後の同名の原稿、保存日時不明、期限切れ、停止と再発行の順序。管理者には停止を確認できた場合に次の依頼先を案内 | cloud-manual-sharing-ui、product-auth-browser |
| 配布版と練習 | タブを離れる前の案内、再開位置、320×568で画像内の箇所を切り替えた後の拡大図とフォーカス、全枠を押した後の最終手順、期限切れ・失効時の表示消去 | share-viewer-browser |

## 2026-12-29 仕事を始める画面と担当交代（DEC-131）

| 画面 | 利用者の確認 | 検査 |
|---|---|---|
| ワークスペース | 初回は記録方法とサンプル、保存後は原稿の一覧へ進む。高さ320px、幅430・480・568pxで入口が見える。設定済みなら案内の手順2へ移動。動きを減らしても選択結果を読める | product-auth-browser、app-auth |
| 原稿一覧と共有設定 | 保存先の名前と識別名、メンバーの閲覧範囲を確認。保存先が使えない場合は403のまま案内。URLと控え番号を続けてコピーしたときの判別と、書き込み拒否後の手動選択 | cloud-manual-c、cloud-manual-sharing-ui、cloud-manual-ui-browser |
| メンバー・配布リンクの管理 | 同名の所属先と配布版、期限内と期限切れを区別する。担当交代後の権限を再取得。停止を待たずに閉じたら元の所属先で照会に戻る | product-auth-browser |

## 2026-12-29 練習と出力（DEC-128）

| 画面 | 利用者の確認 | 検査 |
|---|---|---|
| 拡張の練習 | 幅 600・601・320px で同じ手順の説明を読み直し、次に押す枠に戻る。拡大中や判定後の操作、目次と本文の Home を区別する | extension-reader-ux-browser |
| 配布版・印刷 | 先に押した枠と次の枠を区別する。原稿を改訂しても配布版はそのまま。版名や連絡先を含む題名を本文と反復欄で区別し、閲覧不可になったら両方を消去 | share-viewer-browser、cloud-manual-uiux-browser |
| ファイルに書き出す | 作成前にロゴの扱いを示す。処理済み手順数、出力の中止、ファイル名とダウンロード開始を区別する。容量超過時は横画面でも前半・後半や残りの手順を確認し、選択だけでは複製しない。Word のページ順と投影用の複数行の説明を照合 | extension-office-wiring、extension-office-export-browser、office-export、cloud-office-export-browser |
| 下書きを開く | 読み込み中に保存済み表示や入力欄が出ず、読み込みが長引いたときと失敗時に再試行できる。原稿なしと読取失敗を区別する。別の下書きを開く場合は対象を照合し、元の下書きを変更しない | extension-editor-browser、extension-sidepanel-browser |

## 2026-12-28 保存と配布、引継ぎ（DEC-127）

| 場面 | 合成TSMを使う受入条件 | 対応試験 |
|---|---|---|
| 拡張からWebに保存 | タイトル・画像の数と保存先を照合。初回と結果未確定の再送、別の更新先、名称未取得を区別。中止すると下書きに戻れる。PDFでも保存はリンクを発行しない | onboarding-ui-browser、onboarding-share-browser |
| メンバーの権限 | 閲覧者を選び、コードの誤入力を直した後の表示、POST、DBの役割が一致。別の本人や所属先に入力を持ち越さない。狭幅でも氏名・権限・状態が読める。交代前の共有停止、移管後の権限、退任時の利用停止をそれぞれ確認 | app-auth、product-auth-browser |
| 配布版を発行・停止 | 保存先のメンバーとリンク利用者の違いが分かる。期限変更後は再確認まで発行不可。応答まで発行する版と入力を固定し、結果不明なら同じ条件で再試行できる。途中で改題しても、保存済みの原稿名を見て再試行を取り消すか、変更を送らずに再試行できる。認証が切れたときは再ログインと状況確認を案内する。期限後はURLのコピー案内も消し、停止できる。権限がなければ依頼先が分かる。原稿の名前を変えて保存中にさらに改題し、確認した保存名と期限を見て停止を取り消す。未保存の入力が残る | cloud-manual-sharing-ui、cloud-manual-sharing-failure-browser、cloud-manual-ui-browser |
| 担当交代時の配布リンク | 同名の保存先を識別名で確認。発行時の題名・現題・控え番号で探し、管理者の一覧と編集者の発行分を区別する。検索入力中は古い停止ボタンを残さない。確認を取り消すと同じ行へ戻る。再発行なら別番号を確認し、通信断やタブ復帰時は停止を再送しない。原稿で控え番号だけをコピーでき、幅320pxでもボタンの近くで管理者の検索方法を確認できる。停止結果が不明ならURLを消し、別原稿を開いて戻っても照会だけを再開できる。再発行分も停止済みなら最初の番号で照合できる | product-auth-browser、share-link-backend、cloud-manual-sharing-ui、cloud-manual-sharing-failure-browser |
| 手順の見出し | 手順7の説明を訂正し、手順一覧と検索・保存・印刷に旧指示が残らない。手順8の個別の見出しは分割入力・IME変換中も維持し、明示的に1行目に変更してから取り消せる | cloud-manual-uiux-browser |
| 受講者 | 手順1の見出し・説明・画像まで順に辿れる。画像への移動は練習回数に含めない。最後に通知と予約名横の「確定」の2枠を置き、1枠目の直後に画面を縮める。次の枠とその順番が見え、説明を読んでいる途中では勝手に移動しない。横向きで続きがあるときは説明の末尾へ進み、先頭へ戻れる。どちらの操作でも枠の進捗は変わらない。閲覧不能時には作業中断と共有元への確認を案内する。印刷時は各紙の題名とページの順を照合 | share-viewer-browser、[検査の条件](../07-quality/test-strategy.md) |

## 2026-12-28 作成から練習まで（DEC-126）

| 画面 | 確認する状態と復帰先 | 対応試験 |
|---|---|---|
| 短縮案と操作文 | 元の番号と短縮後の番号、編集済み・未確認・準備済み・欠落の各画像、任意入力欄の件数と最初の空欄への移動、選択項目・操作箇所名と最後の確認点の補足、常体でのスクロール注記、長文と選択範囲・入力欄の横位置、高さの変更後も見える入力欄、戻る・破棄、キャンセル後の再利用 | extension-editor-browser |
| 画像確認と出力 | 端末とクラウドの保存状態、メニューの閉じ忘れ、差し替えと保存中、二重押下、未確認画像の並びと選択位置、確認だけ／次へ、目視の記録がない準備済み画像からの移動、別手順や編集への移動、最後の確認から元の形式へ復帰 | extension-editor-browser、office-auth-runtime-browser |
| 拡張プレビュー・共有閲覧 | 拡張の概要から手順1の本文と確認文を表示する操作と長文の下にある練習枠へのキー移動、縮小図でのドラッグと拡大、200手順の目次・回転・拡大と複数枠の切替、横向きの見出しと拡大の案内、練習中断、文字幅とスクロールバーが変わるときの再開ボタン、結果か本文かの区別、読み直し、最後の目視手順、重複する枠、軽減設定と強制配色 | extension-reader-ux-browser、share-viewer-browser |
| 共有の準備・画像エラー | 失敗した手順まで移動し番号を記憶せず元の見出しに復帰。再試行中の移動、離脱・拒否・期限での破棄と再確認、ロゴだけの失敗、準備中の練習・印刷不可 | share-viewer-browser、[TSM の確認例](../09-delivery/tsm-author-reader-2026-12-28.md) |

## 2026-12-28 目次とサンプルの操作（DEC-125）

| 画面 | 確認する状態と復帰先 | 対応試験 |
|---|---|---|
| 拡張のプレビュー | 200手順の先頭と末尾、練習の開始と途中再開、本文のスクロール、幅変更後の現在行と選択欄、ポインター操作の維持 | extension-reader-ux-browser、extension-editor-browser |
| Web の編集 | 手順17での検索と解除、Tab の往復、幅変更、保存・画像編集中の共有拒否と解除 | cloud-manual-uiux-browser、cloud-manual-sharing-failure-browser |
| 公開サンプル | 6手順と3画像の対応、移動・追加後の説明欄、320×320 の固定バー、操作案内と制限、200手順、読み直しと取り消し、送信なし | manual-sample、manual-sample-browser |

## 2026-12-27 一覧・編集・練習の追加確認（DEC-124）

| 画面 | 失敗・復帰を含む確認 | 対応試験 |
|---|---|---|
| 記録と下書き | 開始と完了の動き、軽減設定、表示モードの向きと文字拡大、0件、4件以上、長い下書き名の末尾、変換途中、検索0件、過去手順を読んでいる間の新着、画像読込失敗の保持、終了時の下書き ID 照合、別の下書きの開き直し、画面回転後の再試行、消失時と Enter 長押し時の誤操作防止、待機中の検索入力 | extension-sidepanel-browser、extension-recording-quality-browser、extension-release-blockers |
| 拡張編集 | 全角入力、複数語、空の検索結果、200手順、表示と読み上げの一致、画像編集の適用・中止前後の保存と更新、編集を開いたまま幅を変更した後の復帰先、整理・出力の境界、画像変更直後の文と順序、低い画面での説明の編集・復帰、回転後の選択範囲、表示中と別の手順だけが候補のときの案内、候補消失時の復帰、入力欄と変更案の見切れ、画像と確認欄、二重押下とキー長押し、拡大の戻り先、動き軽減・強制配色 | extension-editor-browser |
| Web 一覧・編集 | 更新順とタイトル順、絞り込み、手順切替、説明とパスコードの表示名、未保存の入力、未保存から PDF への復帰、競合と失敗、狭い幅の操作、読み取り専用とサンプルの出力制限 | cloud-manual-uiux-browser、sample-manual-import-browser、manual-sample-browser |
| 保存の再開 | 画面を開き直した後の保存状況の確認、再試行した直後のボタンと通知、同じ案内が続く場合も各応答を区別、二重操作で通知や出力を重複させない | onboarding-share-browser、onboarding-ui-browser |
| 読者 | 同一手順の複数の枠、横長の枠の左側・中央・右側、拡大図と切替の境界・表示名と操作名、長い説明、最後の未操作表示、320px幅での練習と再開、中断と終了、回転後の拡大位置と目印、失敗した画像への移動と再読込、共有の拒否 | extension-reader-ux-browser、share-viewer-browser |

[実施範囲と未確認事項](../09-delivery/business-editing-2026-12-27.md)。合成データの結果と、実利用者・実端末での受入を分ける。

## 段階D: 登録後サンプル投入の追加証跡

DEC-115のcloud一覧0件／常設panel、編集詳細と「サンプル」badge、通常アーカイブを対象にする。`tests/sample-manual-import-browser.test.mjs`で1366×900／1024×900／390×900を確認し、本文なし明示POST、二重送信拒否、失敗後再試行、未保存変更保持（POST・一覧／詳細／共有情報GET待機中、focus・元選択を含む）、アーカイブ取消と再投入、横overflowなし、pageerrorなしを検証する。編集toolsのtoggleはcloudの幅分岐（760px以下「編集」、761～1100px「編集と出力」）を使う。閲覧専用サンプルの「操作案内」と区別する。`tests/sample-manual-import-ui.test.mjs`で遅延中の遷移・認証失敗・再読込失敗も確認する。実ユーザー／remote環境・人のscreen reader検証は別ゲート。

Date: 2026-11-08

PR #280の品質fixtureを、無加工画像・利用者確認（ADR-0040）と製品認証（ADR-0041）の現行契約へ適合させる。旧PRの採点・実行履歴・自動置換前提を現在の証拠として引き継がない。

| 画面 | 対象の状態・操作 | 検証source |
|---|---|---|
| popup / sidepanel | idle/recording/paused/finish_failed/reinjection_failed/cancel_failed/restore、busy・連打・44px・focus、状態/一覧/画像読込失敗、編集を開けない場合の下書き復旧 | extension-recording-quality-browser、extension-sidepanel-browser |
| 記録一覧 | 実scroll領域の末尾追従、過去手順閲覧中のanchor保持、画像読込失敗表示 | extension-recording-quality-browser、extension-sidepanel-browser |
| 端末editor | 17/20復帰、目次だけのscroll、短い画面、保存失敗・retry、下書き欠落/読込障害、原本を空データで置換しない | extension-editor-browser |
| cloud一覧 / editor | 初回loading/error/retry、再失敗後の再試行ボタンへのfocus復帰（待機中に別要素へ移動したfocusは維持）、空/検索0件、閲覧専用、画像編集・黒塗り後の PNG の不透明度・拡大・keyboard・選択rail・狭幅 | cloud-manual-ui-browser、cloud-manual-uiux-browser、cloud-manual-tools-browser、all-screen-quality-browser |
| サンプルeditor（段階B） | 認証不要・6手順／3同梱画像・サンプル・保存不可／離脱時消失の明示、文章編集・手順追加（200件）／削除／並べ替え・undo／redo・破棄確認付きfixture読み直し、保存登録案内・共有／出力／画像編集／branding禁止・API read／write 0回、1366/1024/390px、keyboard編集・画像拡大とEscape復帰 | manual-sample.test、manual-sample-browser |
| 製品認証 / 保存復帰 | provider表示、ChatGPT既定OFF、login・loading/error、handoff期限切れの原本復旧、設定利用不能の再確認 | all-screen-quality-browser、product-auth-browser、onboarding-ui-browser |
| Teamメンバー管理（DEC-114） | ownerだけの移管ボタン、対象・自身admin降格のconfirm／取消、保存中の排他、成功後の一覧再取得と旧ownerのボタン消去、結果不明時の自動再送禁止 | app-auth、product-auth-browser、m3-http-d1、d1-workspace、d1-binding |
| 共有読者 | パスコード・リンク欠落・読み進める・17番復帰・選択目次・印刷・失効 | share-viewer-browser、all-screen-quality-browser |
| brand LP | ブランド画像・コピー・レスポンシブ・overflow | all-screen-quality-browser、brand:check |
| lab | 合成12画像、1440/390px、各3 fresh context、日本語/Asia-Tokyo/reduced-motion、計算済みcontrast・keyboard・実A4 PDF生成 | ui-quality-lab-browser |

検証用の画像・文字は合成データのみ。browser fixtureの成果物は`.artifacts/all-screen-quality/after/`と`test-results/recording-quality/`。候補SHA、viewport、browser、実行環境、失敗/未確認を[回収報告書](../09-delivery/ui-recovery-2026-11-08.md)へ記録する。生成PNGの枚数を合格画面数にしない。

内部採点条件は[受入レビュー](manual-editor-review-rubric.md)の各画面90/100・全軸4/5・必須状態未確認ゼロと安全条件を使う。今回の自動試験のみでこの採点の合格は宣言しない。labはfield p75/INPではなく、PDF生成は全ページの目視受入ではない。実SSO、remote D1/R2、実Office表示、人によるscreen reader確認、一般公開は別検証。merge/deploy/環境変更は今回行わない。
