# Cクラウド保存スライス

Status: Proposed

## 拡張機能 0.2.0 の現行契約（DEC-119～121）

この文書の `Proposed` は当初の C スライスの状態を示す。保存・復帰の現行仕様は[ゲストの保存契約](../05-api/guest-onboarding-and-claim-api.md)と[端末 Office 出力契約](../05-api/manual-local-office-export-api.md)を参照する。後段の 0.1.2～0.1.7 の手順と受入条件は開発履歴として残す。旧版の自動マスク、v1 固定、保存後の原稿削除、Access 限定の記述は現行版には適用しない。

- 導入済みの拡張を更新するときは、同じ読込フォルダを使い、拡張を削除せず再読み込みする。確認用には実データを含まない画面を使う。新しい Web と拡張を同時に使えるかを先に確認する。
- 0.2.0 は `claimProtocol=2` で起動し、`meccha-manual/cloud-claim-v2` だけを使う。旧 Web では保存・共有・PDF・Office のいずれも本文や画像を渡さない。編集画面の案内に従い、Web 更新後に改めて操作する。現行 Web は 0.1.9 の版指定のない起動を v1 で処理する。
- 撮影画像は未加工で端末に残り得る。黒塗りなどの必要な変更を適用し、各画像を確認する。本人確認後、Web で保存先と送信内容を確認する。新規は `expectedWorkspaceId` を本人の個人領域に固定し、更新は `target` の保存先と版を照合する。
- 保存完了後も端末の原稿を保持する。保存中に別のタブで変更した内容を巻き戻さず、保存先の情報を記録する。前回の保存結果が不明で版・操作・形式が違う場合や期限切れの場合は `resultOnly=1` で結果だけを照会する。同じ版の保存と共有は相互に再開できる。結果照会だけでは再送・自動出力・共有を行わない。
- 通常の完了時は選んだ操作を再開する。共有は設定まで、PDF は保存した版の Web 印刷プレビューまで進める。「PDFに保存」の確定は利用者がブラウザで行う。Office は同じ要求につき一度だけ端末で生成する。Web からの Office 出力でも個人領域・権限と版を再確認する。

この記述やローカルでの合成試験だけで、実環境への配布、反映、利用者の受入、公開の完了を判断しない。

## 旧 C スライスの範囲（以下は履歴）

この担当の実装範囲は、owner限定stagingで拡張機能のlocal draftを認証済みWeb経由で同じPersonal Workspaceへ保存し、保存後に一覧・詳細表示とdraft編集を行うことである。共有、PDF、production反映は含めない。remote migration／deployはこの担当では実施しないが、C全体では親PMが承認したstaging実行範囲として別途管理する。ここでの文書更新だけで適用済み・deploy済みとは扱わない。

## owner限定staging配布版（manifest `0.1.2`）の導入

この手順は、親PMが用意したmanifest `0.1.2`の配布候補ZIPを、既存のowner限定stagingへ導入して確認するための利用者向け手順である。ZIPを展開し、Chromeの拡張機能管理画面でデベロッパーモードを有効にして「パッケージ化されていない拡張機能を読み込む」から展開フォルダを選ぶ。拡張機能管理画面の操作は利用者本人が行う。自動ブラウザ操作で管理画面を開く手順にはしない。

1. 拡張機能のポップアップで「操作を記録」から表示モードを選び、「記録開始」を押す。記録を終えたら「記録を終了して編集」を押す。
2. 編集画面で必要なタイトル・説明・各手順を確認し、「保存して続ける」を押す。「保存の準備に進む」を選ぶ。元のlocal draftは保存成功の確認まで保持する。
3. Webの「保存先を準備する」画面で、既存ownerのログインを使ってstaging Access認証を完了し、「保存先を準備する」を押す。本文やログイン情報を拡張機能から先に送る操作ではない。
4. 「手順書を保存しました。保存した手順書を開きます。」の表示後、「保存した手順書を開く」を押す。「保存した手順書」画面の「手順書一覧」で対象を選び、本文・画像を再表示する。
5. 一覧から対象を開き、タイトル・説明と全手順のタイトル・説明を編集する。必要に応じて「手順を追加」「上へ」「下へ」「この手順を削除」を使い、「変更を保存」を押す。再表示するときは「最新の内容を読み込む」を使い、保存後の一覧と全手順を確認する。

同じ配布物を更新する場合は、最初に読み込んだ同じ導入フォルダのファイルを置き換え、拡張機能管理画面で再読み込みする。拡張機能をアンインストールするとlocal storageと下書きを失う可能性があるため、更新確認のためにアンインストールしない。

この導入操作から実stagingで保存・一覧再表示・全step編集再保存までを通す確認は、Issue #70とPR #256のlive stateで確認する。isolated Chromium／実MV3 runtimeの回帰成功はこの利用者導入の証跡とは別であり、実Chrome導入の代替にしない。メールアドレス、token、実ID、実データはこの文書やログへ記録しない。実staging反映、migration／deploy、完了を示す最終SHAはこの文書から判断せず、確認時はIssue #70とPR #256のlive stateを正とする。

## 当初の固定契約（0.1.2）

- 配布manifestは`0.1.2`。`externally_connectable.matches`はstaging Web originだけを許可し、production・preview・localhostへ接続しない。
- handoffは`handoff`、extension ID、launch ID、TTL、選択actionを持つmetadataだけをWebへ渡し、結果回収時だけ`operationId`、`claimIntentId`、draft fingerprintを追加する。Webはfragmentを読み取り後に除去し、guest本文・焼込画像は認証後のclaim APIへ送り、Access credentialは拡張機能へ渡さない。
- 外部messageは`meccha-manual/cloud-claim-v1` schemaの許可済みtypeだけを受け付け、sender origin、handoff、action、TTL、asset slot、chunk sequenceを再検証する。不正入力は副作用0で拒否する。
- claim APIは同一operationで`POST /api/onboarding/claim-intents`、slotごとの`PUT /api/onboarding/claim-intents/{claimIntentId}/assets/{assetSlot}`、`POST /api/onboarding/claims/{claimIntentId}`を実行する。retry identityは`claimIntentId + operationId + asset slot`で固定する。
- 最初のbootstrap／claim-intent／asset PUTより前に、Webは外部message `handoff.begin`を拡張機能へ送り、`chrome.storage.local`でhandoffごとのoperation identityを排他的・耐久的に確定する。同じhandoffを複数タブで開始しても、全タブは返されたcanonical operationIdを使う。既存operationの再訪はread-onlyで元の`expiresAt`を返し、期限後にoperationを再発行しない。
- 拡張機能のasset slot開始はslot単位で直列化し、並行した同一slotのマスク変換・digest完了が100MiB transfer会計へ二重計上されないようにする。異なるslotのparallel chunks契約は維持する。
- マスク処理後の画像は`OffscreenCanvas`／`createImageBitmap`でPNGへcanonicalizeし、192KiB bounded chunkへ分割する。許可形式はPNG、JPEG、WebP、1asset 10MiB、claim合計100MiB、100assetを上限とする。raw data URLは送信しない。
- 当初は送信前に原稿の指紋を照合し、完了後にも内容と更新時刻を比較して一致した原稿を削除する設計だった。**削除処理は廃止済み。** 現行の完了処理は保存先の情報を更新し、原稿を残す。
- `/manuals`はAccess user、active identity、active personal workspace、active owner membershipをすべて満たす場合だけ表示する。service token、disabled identity、suspended workspace、inactive membershipは403とする。
- claim intent、asset取得・再送、reserve、staged遷移、finalize、status照会は、毎回active identity・workspace・owner membershipを再検証する。owner喪失後のupload、status、finalize再送はfail closedにする。
- finalize POSTの直前に拡張機能のlocal durable metadataへ`operationId`、`claimIntentId`、draft fingerprintを`finalize-pending`として保存する。TTL後の回収は同じidentityのGET `completed`照会と同じmanualIdの完了通知だけに限定し、期限後のprepare／asset upload／新規claim intent／通常finalizeを許可しない。編集画面は同じdraft fingerprintの未確定handoffを再利用し、結果不明のまま重複handoffを作らない。
- `handoff.recovery`は`status`、同じ`operationId`／`claimIntentId`／draft fingerprint、元の`expiresAt`、completed時の`manualId`を返すread-only照会とする。Webは元の`expiresAt`を優先して期限を判定し、通信失敗・不正応答・未知statusでは新規bootstrapやclaim書込みへ進まず、`RECOVERY_NOT_FOUND`だけを元のoperationの通常flowへ戻る根拠にする。期限切れoperationのidentityは再発行しない。
- R2 put前にD1のclaim/asset記録を予約し、R2とD1を単一transactionとはみなさない。結果不明時は同じ固定key、digest、size、metadataでstatusを再照合し、mismatchは上書きせず409で停止する。
- draft編集はtitle、description、全stepsを一括snapshotとして`expectedUpdatedAt`とCAS更新する。競合時は409を返し、編集中の入力値を失わせない。詳細stepの`assetUrl`はbackendの許可済みshapeに合わせる。

## 当時の受入条件

- staging以外のorigin、未知message、handoff不一致、期限切れ、chunk順序飛び、上限超過、credentialを含むmessageを拒否し、local draftに副作用がない。
- mask焼き込み後のPNG bytesにraw screenshotが残らず、guest本文・画像・対象URL・秘密値をWebの保存領域、URL、ログへ保存しない。拡張機能のlocal draft原本はclaim成功確認まで保持する。
- response loss、cancel、retry、changed draftでは原本を保持し、同じoperation／fingerprintで結果を照合する。別manual、別asset、別object keyを作らない。metadata保存やIndexedDBの技術障害は編集済み扱いにせず、既存の未確定状態（`finalize-pending`または`completion-pending`）から再試行する。
- finalize完了後の応答喪失では、Web reload・service worker restart・TTL経過後も`handoff/operation/claimIntent/fingerprint`の一致を確認して同じmanualIdを回収する。`pending`、`expired`、`completed`、結果不明を区別し、`expired`／未知結果を新規書込みの成功とは扱わない。
- Webで一覧→詳細→編集再保存ができ、version競合時にフォーム入力を保持する。
- owner membershipを無効化した後のclaim status、asset upload、finalize再送が拒否され、別workspaceのresource ID差し替えも拒否される。

## 実装境界と検証

frontendは`apps/extension`、`apps/worker/src/cloud-manual-assets.ts`、cloud manual UIとbrowser workflowを担当する。Workerのroute、D1 repository、R2 staged asset境界、migration、wrangler staging bindingを同じC契約へ接続する。`/manuals`とstatic asset routeは`index.ts`から接続し、Access D1 mode以外では公開しない。

対象検証はcloud manual C API、cloud manual UI browser、extension cloud claim unit/runtime、onboarding browser、worker runtime、runtime mutation、typecheck、encoding、diff checkとする。Windows固有のbrand checkerと`wrangler.cmd` EINVALはLinux CIで再確認し、未実行を成功扱いにしない。

## 対象外

共有リンク、PDF、production Access／D1／R2、Browser Run実接続、D／E／Fスライスは別作業単位とする。remote migration／deployはC全体の承認済み親実行範囲として親が判断・実施するが、この担当の実装・導入確認には含めず、実施済みとは記録しない。

## D共有対応のowner限定staging配布版（manifest `0.1.3`）

この節はCの0.1.2手順を履歴として保持したまま、D共有linkを含む0.1.3候補の更新手順を追加する。0.1.3の利用前に、親PMがIssue #70とPR #259のlive stateでD1 migration `0005`、D Worker、staging Access、private R2、対象CI／reviewを照合する。未確認の状態では実stagingの共有リンク作成や`/s/`公開を完了扱いにしない。

1. 親PMが用意した0.1.3配布候補のmanifest versionとstaging originを確認する。既存の拡張機能をChromeの管理画面から削除せず、同じ展開フォルダのファイルを差し替えてから拡張機能の「再読み込み」を行う。local storageと未保存draftを保持するため、別フォルダを新規登録したり、アンインストールして入れ直したりしない。
2. Cの保存済み手順書をowner限定stagingで開き、共有設定からowner/admin/editorだけが操作できることを確認する。内容と期限を確認し、12〜128 code pointのpasscodeを設定して共有リンクを作成する。検証時のtokenとpasscodeはMarkdown、ログ、スクリーンショットへ記録しない。
3. 共有viewerを`/s/`から開き、passcode後にpublished snapshotのタイトル、説明、step、承認済み画像が表示されること、編集・保存・停止などのwrite controlが表示されないことを確認する。後続のdraft編集で共有snapshotが変わらないことを確認する。
4. 共有link停止、作成者membership停止、grantまたはassetの期限・失効後に、本文とassetの新しいrequestが拒否されることを確認する。R2のpublic bucketやsigned read URLを使わず、Worker proxyのresponseだけを確認する。既に受信したbytesの回収は証明しない。
5. 実Chrome導入、remote migration、Worker deploy、Access `/s/*`公開、実R2確認の結果は、対象SHAと実行時点をIssue #70またはPR #259へ記録する。token、passcode、Access credential、実workspace ID、実画像、PIIは記録しない。isolated Chromiumのmock API browser testはUI回帰の証拠であり、staging通し確認の代替にはしない。

D1 migration `0005`の適用、D Worker deploy、Access `/s/*`公開、PR #259の最新CI／review／merge、C owner本人の実Chrome拡張E2Eは、この文書の追記だけでは確認済みにならない。確認日時と対象SHAをlive stateから再取得できない場合は、共有リンク作成・migration・deploy・公開など影響操作を保留し、「未確認」と報告する。

## C/D共有対応のowner限定staging配布候補（manifest `0.1.5`）

この節は、0.1.3または0.1.4を導入済みの同じ展開フォルダを更新して、共有準備と通常遷移時の離脱警告制御を含む0.1.5候補を実Chromeで受入確認する手順である。配布候補ZIPの正確なパスは、親PMが最終SHAから生成するまで未確定とする。0.1.5候補、CI、staging反映、deploy、共有リンク作成の成功は、この節の追加だけでは確定しない。

1. 親PMから受け取った0.1.5候補ZIPを展開し、Chromeの `chrome://extensions` で既存の拡張機能を削除せず、現在読み込んでいる同じ展開フォルダのファイルを更新する。「再読み込み」を押して該当カードのversionが `0.1.5` になったことを確認する。別フォルダの登録、アンインストール、入れ直しは行わず、local storageと未保存draftを保持する。
2. 手順を記録する画面は、親PMが指定する個人情報を含まない合成ページの通常Web URLを開き、拡張機能アイコンからnativeサイドバーを起動する。保存後の確認URLは `https://meccha-manual-staging.meccha-iiyatsu.com/manuals` とし、記録する通常Webページと混同しない。Chrome限定URLは記録対象にせず、操作を記録できないことを確認する。
3. nativeサイドバーから記録を開始し、画面上で操作を急がず、2つの操作を順に行う。各操作で画像が1枚ずつ取得され、合計2枚の画像が手順へ対応して表示されることを確認する。通常リンクとフォーム遷移では不要な離脱警告が出ず、送信失敗時の再試行警告とサイト自身のbeforeunload警告は表示されることを確認する。素早い連続操作では画像を取得できない旨の表示になり、未取得画像を成功扱いにしないことを確認する。
4. 記録を終了して編集へ進み、画像2枚と手順内容を確認する。古い未保存画像が復元されないことを確認し、必要な操作は再記録する。8秒を過ぎても準備が完了しない場合は自動で対象tabへ切り替えず、必要な場合だけ表示される「準備画面を表示」手動ボタンで保存先の準備画面へ進む。
5. 「保存して続ける」からstaging保存を実行し、保存成功と保存した手順書の本文・画像を確認する。元のlocal draftは保存成功の確認まで保持する。
6. 共有設定は利用者が共有リンクを作成する操作を行う。作成後は生成された共有リンクから共有先を開き、共有先で本文・手順・画像2枚を確認する。裸の `/s/` URLを直接開く手順や、作成前の共有公開を成功扱いにしない。
7. 共有停止を実行し、停止後に共有先の本文・画像取得が拒否されることを確認する。停止前後のtoken、passcode、Access credential、workspace ID、実画像、個人情報は文書、ログ、スクリーンショットへ記録しない。

実stagingのURL、共有リンク、配布候補の最終SHA、CI、Chrome受入結果は、確認時点のIssue #262、Issue #70、該当PRのlive stateへ親PMが記録する。isolated Chromiumやmock APIの成功、0.1.5候補のversion表示だけでは、staging保存・共有リンク作成・共有停止の完了証跡にならない。

### 0.1.6 配布候補（Issue #264）

同じ読込フォルダを上書き更新し、拡張機能を削除しない。`chrome://extensions`で該当カードを再読み込みし、0.1.6を確認する。通常の合成Webページで20手順以上を記録し、本文を連続表示して17番を目次から選択する。画像編集で文字・四角・丸・矢印・黒マスクを追加、保存・再表示し、保存先と明示した共有先で同じ焼き込み画像を確認する。Chrome限定URLは記録対象にせず、手順確認URLは`https://meccha-manual-staging.meccha-iiyatsu.com/manuals`と区別する。8秒後に準備確認が必要な場合は自動切替せず明示ログインボタンを使う。0.1.5以前へ戻した注釈付きdraftは保存共有せず、0.1.6以降で扱う。ZIPの確定パスは統合SHA確定後に記録する。

### 0.1.7 配布候補（Issue #272）

この候補は、記録終了後のeditor初回render完了確認、明示操作によるAccess復帰、captionの機密境界、画像入力のJPEG marker走査、PII overlayと有限走査予算を含む統合branchから生成する。既存の拡張機能を削除せず、同じ展開フォルダを上書き更新してから`chrome://extensions`で再読み込みし、表示versionが`0.1.7`であることを確認する。通常の記録、保存済み下書きのeditor表示、画像追加・差し替え、PII候補を含む合成ページの回帰を対象とする。

実stagingのAccess・D1・R2反映、owner向けChrome導入、外部AI/OCR、production公開はこの候補文書だけでは完了扱いにしない。最終SHA、CI、browser証跡、未検証の外部境界はIssue #70と対象PRのlive stateへ親PMが記録する。
