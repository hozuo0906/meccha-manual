# ゲストオンボーディング・セルフサーブbootstrap・claim API

Status: Accepted

## 目的

ゲストが拡張機能に保存した下書きを、本人確認と送信内容の確認を経て、本人の個人ワークスペースに保存する手順を定める。通信が途切れても同じ操作で結果を照合し、保存後も端末の下書きを残す。

## 境界

ゲストの手順書本文、画像、記録イベントは端末の拡張機能内に保持する。記録中の画面に個人情報が映ることがある。ADR-0040 により、画面を自動置換・自動マスクした後に撮影する旧契約は失効した。新規記録の画像は未加工で端末に残り得る。利用者が必要な黒塗りや置換を適用し、各画像の描画結果を確認する。確認操作だけで元画像の画素は変わらない。

保存・共有・PDF・Word・PowerPoint の操作を選ぶと、認証と保存先の確認へ進む。認証前は拡張から Web に本文や画像を渡さない。認証後、Web は確認画面を作るために下書きの内容と画像の一覧をメモリ上に受け取る。利用者が「この内容で保存する」（結果未確定の再送では「同じ保存を再開する」）を押すまで、手順書本文や画像をサーバーへ送らない。

製品セッションの Cookie、Access JWT、Access Cookie、OTP 等の認証情報は拡張機能へ渡さない。業務 API は認証済み Web アプリから同一オリジンで呼び出す。

## 0. Extension -> Web app handoff

### handoff開始

1. 画像の確認状態と端末の版を検査する。拡張機能は下書き ID 単位で Web Locks API のロックを取得し、既存の保存操作を照合する。ロックや端末への保存が利用できない場合は、新しい URL を作らない。
2. 同じ内容・同じ操作で有効な未使用の記録は再利用する。新規の場合は 256 bit の乱数から `handoffId` を作り、下書き ID、操作、拡張 ID、更新日時、有効期限、内容の SHA-256 `draftFingerprint`、Office の場合は形式を端末に保存する。`updatedAt` や選択中の手順だけが変わっても内容の指紋は変わらない。
3. `finalize-pending` と `completion-pending` は内容の変更や期限経過後も優先して回収する。確定済みの `completed` を次の保存には使わない。未確定の別版や別形式は「前回の結果だけを確認する場合」に従う。
4. ロックを保持したまま、起動ごとに新しい `launchId` を作り、`https://meccha-manual-staging.meccha-iiyatsu.com/onboarding/continue` を非アクティブな通常タブで開く。限定配布の拡張はこのオリジンだけを許可し、production、preview、localhost への引渡しを拒否する。

### 拡張機能と Web の版（DEC-121）

拡張 0.2.1（DEC-124）と 0.2.2（DEC-125）の変更は画面と操作に限る。通信・保存・中断時の扱いはどちらも 0.2.0 と同じ。

| 拡張機能 | 保存先の Web | 動作 |
|---|---|---|
| 0.2.0、0.2.1、0.2.2 | 現行 | fragment に `claimProtocol=2` を付け、`meccha-manual/cloud-claim-v2` だけを送受信する。 |
| 0.2.0、0.2.1、0.2.2 | v2 非対応の旧画面 | 本文・画像の受渡しと自動出力を止め、編集画面で更新を案内する。Web の更新後に編集画面から再開する。 |
| 0.1.9 | 現行 | 版の指定がない従来の起動は Web が `meccha-manual/cloud-claim-v1` で処理する。保存先と送信内容の確認は現行 Web の手順に従う。 |

Web は fragment を読み取ったら URL から除去し、v2 の場合は同一タブの操作記録に数値の `claimProtocol: 2` を残す。重複指定、`2` 以外の指定、同じ操作の保存済みの版との不一致は拒否する。v2 の失敗時に v1 で再送しない。版の指定は認証・認可の代用にならない。

0.2.0 の content script は自分宛ての v2 の起動で、`DOMContentLoaded` 時に `#onboarding` があり `data-claim-protocol="2"` がなければ、内部通知 `handoff.incompatible` を送る。送信元と起動を照合した拡張は当該タブの自動表示を取り消す。旧画面のボタンは「保存先の更新が必要です」となり、編集画面に「保存先の画面が古いため、手順書の送信を止めました」と案内する。旧画面を検出できない場合でも、0.2.0 は v1 の要求に下書きを返さない。

### Web とのメッセージ

- Web は `chrome.runtime.sendMessage(extensionId, ...)` を使い、拡張は `runtime.onMessageExternal` で受ける。`externally_connectable.matches` と送信元のオリジン、`/onboarding/continue`、フレームを検証する。
- 認証前の準備完了・復帰通知には本文や画像を含めない。認証・保存先準備を終えた Web が `handoff.prepare` で対象の下書きを要求する。
- `handoffId`、操作、形式、期限、メッセージの種類・項目・サイズを検証する。PDF と Office の転送、および結果照会専用の起動では `launchId` と送信元タブも照合する。期限後の結果照会は書込みとは別に扱う。
- 未知の送信元・形式、起動や操作の不一致、画像の分割順序の不正は拒否する。

guest draft / imageは大きくなり得るため、単一の巨大JSON messageを前提にしない。metadataとbounded chunkに分け、上限を超えるhandoffは明示エラーにする。

### credential境界

- Access cookie/JWTをextensionへ送らない。
- extensionからbusiness write APIを直接呼ばない。
- サーバーに渡すのは確認済みの本文と加工済みの画像だけとし、本文は最終 POST、画像はスロットごとの PUT で送る。
- ページの JavaScript は認証情報を読み取って拡張機能へコピーしない。
- 確認欄の表示は末尾の送信確認境界に従う。手順本文や画像を確認欄の DOM、Web Storage、URL、Product Event に複製しない。

### 完了通知

保存成功の応答または同じ操作の結果照会で確定した `manualId` と保存先の版情報 `cloudRef` を使い、Web が `handoff.completed` を通知する。拡張は送信元、操作、形式、未確定の `operationId`・`claimIntentId`・`draftFingerprint` と完了対象を照合する。

1. 拡張は結果を `completion-pending` として先に永続化する。同じ下書きの別の手順書を指す保存記録は上書きしない。
2. `chrome.storage.local` に下書きごとの `cloudRef` を保存し、IndexedDB の最新の下書きがあればその `cloudRef` だけを更新する。保存した内容の `savedFingerprint` を記録し、既に新しい保存記録がある場合はそれを優先する。
3. 記録後に `completed` として応答する。保存障害のときは未確定の識別情報を保ち、同じ結果で再試行する。

`completion-pending` からの再開は保存・共有・PDF・Officeのすべてで認証済みの状態 GET を使う。以前のタブを閉じ、拡張に手順書 ID しか残っていない場合も、同じ操作の確定結果と保存先の版を照合してから通知する。Web に既に成功の記録がある場合、拡張側がまだ `finalize-pending` でも再送しない。別の操作・手順書や版の応答では通知も再送もしない。

状態 GET の 401 は同じタブの製品ログインへ戻し、復帰後も同じ保存操作を調べる。403・404 は前回のアカウントの確認を促して停止する。結果照会が失敗しても出力・再送・共有リンク作成には進まない。

保存の準備や結果確認の再試行では、拡張の応答を待つ前に前のエラー表示を消し、ボタンを確認中の表示にして再操作を止める。再試行の案内は今回の結果で更新する。状態の照会、完了時の照合、本文・画像の送信条件は変えない。

**保存成功後も端末の原稿を削除しない。** 完了処理が新しい編集を送信時の内容で上書きしたり、消えた下書きを作り直したりすることはない。原稿の削除を前提とした旧仕様は失効した。

### handoff準備完了通知

fragment には `handoff`、`extensionId`、`claimProtocol=2`、`launchId` を置く。`action` の省略時は保存を意味する。共有、PDF、Office は `action` を明示し、Office では `officeFormat` も付ける。未確定結果の回収時だけ `operationId`、`claimIntentId`、`draftFingerprint` を追加する。結果照会専用の場合は `resultOnly=1` も付ける。手順書本文、画像、認証情報、共有トークンは含めない。fragment は HTTP リクエストにもサーバーログにも送らない。

Web の `handoff.page-ready` を受けた拡張は、送信元のオリジン・パス・最上位フレーム・タブ ID、起動 ID、操作、形式、保存した指紋の形式と期限を検査する。起動単位の ready record を保存操作とは分け、引渡し単位の Web Lock で更新する。バックグラウンドは `pageReadyAt` を記録する。編集画面は対象の起動・タブ・自動表示期限を再検証し、8秒以内に一度だけタブをアクティブにして `activatedAt` を記録する。

アクセス認証画面などで通知が届かない場合は、期限後に自動でタブを切り替えず、利用者が「準備画面を表示」を選べるようにする。8秒の待機後に旧画面の通知を受けた場合も、同じ引渡し・起動・タブだけを対象に「準備画面を表示」を閉じ、更新の案内を表示する。ボタンを押した場合も、切替の直前に保存済みの状態をロック内で読み、旧画面・取消済みの起動を手動表示に戻さない。切替中は取消・Esc・再起動を受け付けない。取消や準備失敗で閉じてよいのは、自分が作成した未遷移の空タブだけとする。移動済み、URL 不明、準備済み、既存の回収タブは閉じない。

## 1. Self-service bootstrap

### `POST /api/onboarding/bootstrap`

認証済みの本人に対し、アプリの identity、プロフィール、個人ワークスペース、有効な owner membership を一度だけ準備する。

### Access到達

Access 経路では環境ごとの到達ポリシーを適用する。開発・ステージングは許可対象を限定する。Access の通過だけで業務操作は許可しない。旧仕様の一般利用者向け Access OTP 必須という前提は、[ADR-0041](../03-architecture/adrs/ADR-0041-product-auth-and-administrator-access.md) の製品ログインには適用しない。

### 認証

- 設定済みの製品ログインでは、Worker が有効な製品セッションから本人を識別する。失効・不正な製品セッション Cookie がある場合は 401 で止め、Access 認証へ切り替えない。
- Access 経路では ADR-0028 に従い application JWT の署名、issuer、audience、期限を検証し、`access_user` だけを許可する。service token は拒否する。
- 検証済みの `issuer + subject` で本人を識別する。メールアドレスの一致だけで別の identity を移動・統合・復活させない。未登録の本人に対し、登録を必要とする他の業務 API は 403 を返す。
- 認証の構成と実環境での有効化は別に確認する。以下の保存先・権限・版の検査を両経路で行う。

### request

```json
{
  "operationId": "opaque-random-id"
}
```

ユーザー名、workspace名、roleをclientから必須入力させない。Personal Workspaceの内部名／slugはserverで決定し、初回UXへ露出しなくてよい。

S2 bootstrap実装では`operationId`を16〜128文字のASCII英数字・`_`・`-`に限定し、他fieldを拒否する。`DB`と`ONBOARDING_RATE_LIMITER` bindingが不足すると503で書込み前に停止する。owner pilotのCloudflare Rate Limiting bindingは10回／60秒とし、検証済みissuer+subjectとCloudflare edgeが付与する単一の`CF-Connecting-IP`（Pseudo IPv4で保存された場合は`CF-Connecting-IPv6`）を正規化して、それぞれ別keyへ適用する。接続元signalの欠落・不正、またはlimiterの不明な結果は503で書込み前に停止し、拒否時は429と`Retry-After: 60`を返す。raw IPと識別子はログへ保存しない。binding設定とstagingへのmigration適用は別のdeploy手順であり、API実装だけで有効化済みとは扱わない。production namespaceとD1 IDが未確定の間はplaceholderでfail closedにする。

### atomic operation

次を単一のD1 atomic operation/batchとして扱う。

1. issuer+subjectの既存identityを照合する。
2. disabled/retiredなら403で停止し、自動復活しない。
3. identityが未作成ならapplication identityを作る。
4. profileがなければ作る。
5. active Personal Workspaceがなければ作る。
6. active owner membershipがなければ作る。
7. 必要なauditを記録する。
8. operationIdの結果を確定する。

途中成功を許可しない。

### 冪等性

- 同じactor + operationIdの再送は同じ結果を返す。
- 別operationIdの並行bootstrapでも、issuer+subject単位の一意境界でPersonal Workspaceを二重作成しない。
- 応答消失時にclientは同じoperationIdで照合・再試行できる。

### response

```json
{
  "status": "ready",
  "workspaceId": "server-authoritative-id",
  "workspaceName": "Personal Workspace",
  "createdIdentity": true
}
```

`workspaceName`はactor本人の認可済みactive Personal Workspace（本人が作成し、active owner membershipを持つ行）の現在の保存名だけを返す。operationのworkspaceと既存の`authorized`述語が固定する行を照合し、その同じ行の名前を取得する。client申告名や任意のworkspace IDから名前を取得しない。再送でも同じ保存先の現在名を返し、改名後のbootstrap（別operationIdを含む）ではDBの現在値を正とする。保存確認サマリーはbootstrap完了後・送信確認前に`保存先：{workspaceName}`をtextContentで表示し、空・欠落時、または既存手順書の更新先がbootstrapのworkspaceIdと異なる場合は行を表示しない。保存・共有・PDF・Office出力で同じ表示条件を使い、bootstrapを行わない確定結果回収・pending再送では名前を補完しない。

`createdIdentity`はserver-sideのatomic bootstrap結果から決定し、そのbootstrap operationがapplication identityを新規作成した場合だけ`true`とする。同じoperationの冪等再送では元の結果を返し、別operationによる既存identityのlogin、既存Personal Workspace取得、claimだけの再試行では`false`とする。client申告で上書きできない。既存利用者の場合も同じshapeを返す。

`signup_completed`はbootstrap処理がidentityを新規作成したときだけserverがexactly-onceで記録する。responseを受けたclientからは発行せず、bootstrap再送やresponse lossで二重記録しない。serverは固定namespace、event type、actor identity、bootstrap operationIdから決定的なeventIdを生成し、identity作成を確定したserver-side timestampをoccurredAtとする。同じoperationのretryでは同じeventIdを使う。D1のoperation結果とsignup eventはappend-onlyで、挿入置換、別identity・workspace・operationへの関連先変更、削除を許可しない。冪等retryは既存rowを挿入しない形で同じ結果を返す。

`createdIdentity=true` の operation は、同じ application identity の `identities.created_at` と operation の authoritative `created_at` が一致し、identity作成を示すoperationがidentityごとに一意である場合だけ保存する。既存 identity の login／bootstrap retry は `false` のままで、異なる時刻を直接指定した偽 signup は D1 trigger で拒否する。既存identityの作成時刻にoperation時刻を合わせた直接挿入を、この単純なDB境界だけで過去の正規作成と区別することはできないため、DB writer自体を信頼境界の外へ公開しない。

## 2. Guest draft claim intent

### `POST /api/onboarding/claim-intents`

bootstrap済みactorだけが呼べる。

request:

```json
{
  "operationId": "opaque-random-id",
  "assetCount": 5,
  "expectedWorkspaceId": "11111111-1111-4111-8111-111111111111"
}
```

manual本文、画像、対象URLをintent作成時に送らない。

認可に成功した Worker は 201 で有効期間15分の claim intent を発行し、認証済みの本人と保存先に固定する。

新規保存時は `bootstrap` で確認した本人の個人ワークスペースの UUID を `expectedWorkspaceId` として送る。これは認可を付与する値ではない。Worker と D1 で、現在の主体が作成した有効な個人ワークスペース、本人の有効な owner membership、identity、操作の一致を検証する。初回、同一操作の再送、同時作成の再読込に適用する。未指定や不正な型・形式は 400、別アカウントや別の保存先は 403 で止める。画像と本文は送信しない。

既存手順書の更新では `target` の `workspaceId`、`manualId`、`revisionId`、`expectedUpdatedAt` を使う。別途 `expectedWorkspaceId` があれば一致を求める。確認前後で新規と更新が変わった場合や更新先の識別子・版が変わった場合は送信を止める。既存の権限確認と競合検出を維持する。

response:

```json
{
  "claimIntentId": "opaque-id",
  "expiresAt": "server-time"
}
```

claim intentは新規claim開始に対して単回利用とし、生tokenをログ、analytics、URL queryへ残さない。

serverはclaim結果を、少なくともactor、workspace、claimIntentId、operationId、request fingerprint、manualId、statusと対応づけて保持し、成功response消失後の決定的再照合を可能にする。retry identityは `claimIntentId + operationId + asset slot` で固定する。

### `PUT /api/onboarding/claim-intents/{claimIntentId}/assets/{assetSlot}`

目的: extensionからbounded chunkで受け取った1 screenshotを、認証済みWeb appがsame-origin Worker API経由でprivate R2のclaim stagingへ運ぶ。extensionはAccess JWT／Cookie／OTPを受け取らず、R2またはbusiness APIを直接呼ばない。

認可は検証済みの製品セッションまたは Access の本人、bootstrap済みactive identity、claim intentに固定された同じactor／Personal Workspace、same-origin writeをすべて必須とし、service tokenを拒否する。`assetSlot`はintent作成時の`assetCount`からserverが決めた`0..assetCount-1`だけを受け付け、client指定object keyを受け付けない。

MVP safety limitは、`assetCount <= 100`、1 assetあたり10 MiB以下、claim合計100 MiB以下とする。許可Content-Typeは`image/png`、`image/jpeg`、`image/webp`だけとする。binary bodyを1 asset = 1 bounded PUTで送り、JSON／base64巨大payloadやserver-side multipart/chunk APIを前提にしない。上限超過はbody全体をauthoritative assetにせず413で拒否する。

requestは`Content-Type`、`X-Asset-Byte-Length`、lowercase hex SHA-256 digest、claim `operationId`を必須にする。Workerはstreamを上限内で読み、実byte lengthとSHA-256、PNG/JPEG/WebPのsignatureを再計算し、assetSlot、actor／workspace／intent binding、intent expiry、asset count、claim total sizeを検証する。object keyはclaimIntentIdとassetSlotから決定的なasset IDを導出して固定する。

response:

```json
{
  "assetSlot": 0,
  "sha256": "server-verified-lowercase-hex",
  "byteLength": 123456,
  "contentType": "image/jpeg",
  "status": "staged"
}
```

R2 object keyはresponseへ含めずclient contractにしない。同じactor + workspace + claimIntentId + operationId + assetSlot + digestのretryは同じstaged resultへ収束する。R2 put成功後のresponse lossでは再put前にauthoritative staging recordとR2 metadataをreconcileし、同じdigest／size／fixed metadataなら既存resultを返す。mismatchは409でfail closedにし、別object keyを生成せず、completed claimのassetを上書き・削除しない。

## 3. Guest draft claim

### `POST /api/onboarding/claims/{claimIntentId}`

目的: ローカルguest draftを認証済みworkspaceへ一度だけ取り込む。

入力は既存manual入力上限、step上限、asset上限、文字数制約をすべて適用する。

以下は構造の例。画像を使う場合は、手順側の `assetSlot` と `assets` の対応を検証する。

```json
{
  "operationId": "opaque-random-id",
  "manual": {
    "title": "...",
    "description": "...",
    "steps": [{ "type": "action", "title": "一覧を開く", "instruction": "一覧を開きます。", "actionType": null, "targetText": null, "url": null, "assetSlot": 0, "annotations": [] }]
  },
  "assets": [
    {
      "assetSlot": 0,
      "sha256": "server-verified-lowercase-hex"
    }
  ]
}
```

claim requestでは画像byteを再送せず、staged reference manifestだけを送る。serverは全slotのstaged存在、digest、size、actor／workspace bindingを再検証する。画像本体のupload方式はR2契約に従う。claim全体として、manualが確定したのにasset参照だけ消失する部分成功を許可しない。staged upload + finalizeを使い、finalize前のobjectはauthoritative manual assetとみなさない。R2とD1を単一transactionにできるとは扱わず、次のidempotencyとreconciliation契約で境界を閉じる。

Web は `manual.steps` を `type`、`title`、`instruction`、`actionType`、`targetText`、`url`、`assetSlot`、`annotations` に正規化する。画像なしの手順は `assetSlot: null` とし、記録にない URL や対象文字列は `null` にする。保存済みの手順書を Web で編集する場合は別の draft PATCH で全手順をまとめて更新し、更新日時を照合する。

### Asset identityとR2/D1 reconciliation

- 各assetはclaim内で重複しないserver-authoritativeなasset slotとcontent digestを持つ。object keyは`{workspace_id}/manuals/{claim_intent_id}/{asset_id}.{ext}`とし、asset IDをclaim intentとslotから決定的に導出する。client指定keyやretryごとのrandom値を使わない。
- 同じactor、workspace、claimIntentId、operationId、request fingerprint、asset slotのretryは同じobject keyを使う。別keyへ再uploadしてmanualやassetを二重生成しない。
- R2 put前にD1が同じ固定identityの`reserved`行をatomicに確保し、100MiB上限を予約へ適用する。再upload前にD1のclaim/asset記録を照合する。R2 put成功後に`staged`へ遷移し、R2 putまたはHEADの結果が不明な場合は予約を保持して、同じkey／digest／固定metadataのretryでreconcileする。mismatchはfail closedにして上書きしない。
- finalize結果が不明な場合は、同じ認証主体が`GET /api/onboarding/claims/{claimIntentId}?operationId=...`で`pending`、`expired`、`completed`（completed時は同じ`manualId`）を照会できる。queryは`operationId`だけを受け付け、他workspace／actor／operationはfail closedする。`completed`は元TTL経過後も保存済み結果だけを返し、新しいwriteを行わない。
- finalize POSTの直前に、拡張機能は`handoff.finalize-pending` external messageで同じ`handoffId`に`operationId`、`claimIntentId`、draft fingerprintを保存する。これは既存finalizeの結果回収identityであり、期限後のprepare、asset upload、claim-intent作成、finalize再送を許可する権限ではない。拡張機能の保存状態が`finalize-pending` または `completion-pending` の handoffが、期限後にGETで`completed`を照合し、同じ`manualId`の`handoff.completed`を送信できる。
- ADR-0038 に従い、原本を保持して確定した `cloudRef` を付与する。次の保存では同じ手順書の期待する版を `target` に指定する。詳細は[統一編集器の保存 API](./unified-editor-storage-api.md)を参照する。
- `handoff.recovery`は副作用のない照会で、拡張機能は`status`、`operationId`、`claimIntentId`、`draftFingerprint`、元の`expiresAt`、完了済みの場合だけ`manualId`を返す。Webは再訪時刻でTTLを延長せず、返された元の`expiresAt`を期限判定の正本として扱う。通信失敗、不正な応答、未知statusは結果不明として停止し、通常の保存では明示的な`RECOVERY_NOT_FOUND`だけを元のoperationの通常flowへ戻る根拠とする。結果照会専用の起動では通常の保存に移らない。期限切れoperationのidentityは再発行しない。
- 初回のbootstrap、claim intent作成、asset PUTより前に、Webは`handoff.begin` external messageを一度送信する。拡張機能はhandoffごとに`chrome.storage.local`のoperation identityを排他的に確定し、既存identityの再訪では同じ`operationId`と元の`expiresAt`をread-onlyで返す。同じhandoffを複数タブで開始した場合も、全てのcloud writeはこのcanonical operationIdを使い、期限後に新しいidentityを発行しない。
- D1 の確定済み結果に `manualId` と全画像のスロット・ダイジェスト・保存先を対応付ける。完了済みの再送では同じ手順書の保存結果を返し、新しい手順書や画像を作らない。オブジェクトキーや画像本体は応答に含めない。
- incomplete claimの予約・staged objectの自動cleanupはC sliceの対象外とする。R2 putまたはHEADの結果不明時は予約を保持し、遅延したputが容量制限を越えないようにする。

### validation order

再送復旧を壊さないため、検証順序を固定する。

1. 本人と保存先の権限を検証する。本文を読む前に対象 intent を認可し、読込み中の権限変更に備えて読込み後にも照合する。完了済みの再送にも適用する。
2. claimIntentIdに既存の`completed`結果があるか確認する。
3. `completed`で、同一actor + workspace + claimIntentId + operationId + request fingerprintなら、intentが消費済みまたは元TTL経過後でも保存済みの同じ`manualId`を200で返す。新しいwriteを行わない。
4. `completed`だがoperationIdまたはfingerprintが異なる場合は409で拒否する。
5. 未完了の場合だけ、intentの未期限切れ・未消費・actor/workspace bindingを検証する。
6. manual/step/input上限、禁止情報、request fingerprintを検証する。
7. 全staged assetのidentity／digest／存在をreconcileした後、manual、asset参照、成功結果をD1 transactionで`completed`として記録する。R2 putとD1 transactionをatomicとはみなさない。

### 冪等性と結果不明

- same actor + intent + operationId + fingerprintのcompleted再送は同じmanual結果を返す。
- same intent + different operationIdまたはdifferent fingerprintは409。
- 未完了かつ期限切れのintentは410。guest原本を保持したまま新intentを作成できる。ただし結果不明の`finalize-pending`は、同じhandoff／operation／claim intent／fingerprintのGET照会を先に完了するまで新操作へ誘導しない。
- 応答消失時に別manualを作らない。
- 保存の成否にかかわらず端末の下書きを保持する。

response:

```json
{
  "status": "claimed",
  "manualId": "server-id",
  "cloudRef": {
    "workspaceId": "workspace-id",
    "manualId": "server-id",
    "revisionId": "revision-id",
    "updatedAt": "server-time",
    "contentVersion": "server-content-version"
  }
}
```

`cloudRef` は保存時点の参照情報で、サーバーが確定した3つの UUID、更新時刻と32桁の小文字16進数の `contentVersion` を含む。古い結果などで必要な情報を照合できない場合は版を推測しない。Office・PDF の自動出力を止め、保存先が不完全な下書きを新規保存に切り替えない。

## 4. Output resume

clientはoutput gateを開いた時点で、ユーザーが選んだactionをextension local handoff stateへ保持する。

- `save`
- `share`
- `export_pdf`
- `office`

通常は本人確認、保存先の準備、内容確認、保存完了を経て選択した操作を再開する。Officeは `officeFormat=docx|pptx` を必須とし、未知形式や形式の差し替えを拒否する。生成は[端末 Office 出力契約](./manual-local-office-export-api.md)に従う。

同じ版の保存と共有を相互に再開するときだけ、元の `action` を保存操作の照合に使い、異なる `requestedAction` を完了後の遷移先に使う。`share` は共有設定を開くまでの操作で、リンクは自動発行しない。公開する場合は ADR-0008 の権限・期限・パスコードを別途確認する。

「保存した手順書を開く」は有効な同じ操作の完了記録があれば `/manuals#saved` へ移る。URL に ID、手順、画像は含めない。表示時に目印を履歴から取り除く。同じタブの一意の操作が保存済みで、保存先のワークスペース、手順書 ID、現在の認可済み一覧と一致した場合だけ、一覧から対象の詳細を取得する。選択できなければ一覧で案内し、他の手順書で代用しない。この操作は読み取りに限る。

同じタブで完了画面を再読み込みしたときは有効期限・操作・保存結果の参照がそろっていれば操作ボタンを再表示できる。結果照会専用の操作は除く。保存・出力・共有は再実行しない。同じタブで別の操作へ移動中は、前の操作のログイン遷移、次のアップロード、保存の確定要求、出力につながる完了通知を開始しない。既に送った要求は取り消せないため、未確定のまま残した状態から同じ操作の結果を照会する。 完了済みの通常タブで操作期限を過ぎた場合や再表示に必要な参照が不完全な場合は、元の引き継ぎを再開せず、一覧から確認するよう案内する。期限を延ばさず、手順書や共有設定を自動選択しない。

### PDF の再開（DEC-120）

- `export_pdf` は1～200手順を対象とする。`action` と `requestedAction` の両方が PDF であり、`officeFormat` も `requestedOfficeFormat` もなく、拡張 ID・起動 ID・送信元タブが一致する場合にだけ進める。`requestedAction` の省略時は元の `action` とする。画像確認、認証、保存先準備、送信内容の確認、保存完了の拡張への通知が先に必要。
- 保存直前にタブの `sessionStorage` の既存操作へ、各手順の画像有無を表す `pdfImageMap`（0/1 の文字列、1～200桁）、ブランディング指定時は `pdfLogoId`（UUID または null）だけを追加する。完了通知の成功後に限り `pdfRequestedAt`（ミリ秒）を記録し、`/manuals#export_pdf` へ遷移する。本文と画像は記録しない。
- 受信側は fragment と一時情報を消費する。操作期限内で通知後60秒以内の通常遷移だけを対象とする。再読込・履歴移動、他の保存先、サンプル、期限切れ、確認情報の欠けた復旧では自動表示しない。保存済みで自動表示の条件だけを満たさない場合は、一覧から該当の手順書を開き「PDF・印刷プレビュー」を選べる。
- 認証済み GET で完了結果を再取得し、ワークスペース、手順書、版、更新時刻、内容の版、各手順の画像有無とロゴを照合する。すべての画像を取得・描画してから印刷操作を有効にする。手順の正規化済み参照先だけをリンクにし、本文から URL を抽出しない。
- 一覧から開いた手順書を手動で印刷する場合、下書きの版が明示的に null で表示中の状態が `published` なら、`currentPublishedRevisionId` と表示中の版を照合する。取得時の版、状態、内容、閲覧権限が引き続き一致しなければ印刷しない。拡張からの自動再開には従来どおり保存した下書きの版が必要。
- 「PDF / 印刷」を押したときにも版と閲覧権限を確認する。401・403 では保護された表示を閉じる。版の変更、通信障害、画像やロゴの描画失敗時は印刷を止める。共有リンクを作らず、利用者がブラウザの印刷画面で「PDFに保存」を選んで確定する。

### 前回の結果だけを確認する場合（DEC-120）

- 未確定の保存があり、下書きが変更された、ファイルの出力先・形式が異なる、または元の操作が期限切れの場合に、拡張で前回の保存結果の確認を選べる。保存・共有の同じ版に対する既存の復帰を維持する。拡張は、いま編集中の原稿を検証する前に、前回の結果だけを確認する条件に該当するかを判定する。結果照会では、タイトル・操作文が空、手順が0件、画像が未確認・欠落のいずれでも編集内容の修正を求めない。起動時に前回の識別情報を再照合し、別タブで完了した操作の保存や出力に切り替えない。次の通常の保存・共有・出力には各操作に応じた入力検証と全画像の確認が必要。
- 照会専用のタブでは「前回の保存結果を確認」をタイトルにし、新規保存へ進む説明・工程・確認ボタンの案内は表示しない。未確定、完了、期限切れの各表示でも同様とする。期限切れで編集画面も閉じていた場合は、拡張機能の「この端末の下書き」から手順書を開く。
- `finalize-pending` または `completion-pending` の `handoffId`、元の `action` と形式、拡張 ID、`operationId`、`claimIntentId`、`draftFingerprint` を維持し、新しい `launchId` とタブで照会する。`requestedAction` と `requestedOfficeFormat` は付けない。元の書込み期限は延長しない。
- 編集画面と Web の「前回の保存結果を確認する」を押すと、拡張の起動記録にある `resultOnly: true` と `checkUntil`（UTC の ISO 形式、照会用の最長15分）、Web の `resultOnly=1` に対応する照会を行う。`handoff.recovery` は `launchId` と `resultOnly: true` を必須とし、応答でも区分と識別子を照合する。`handoff.completed` と `handoff.expired` は同じ起動 ID、操作と結果の検証を必要とする。
- `GET` で `completed` を確認したら保存結果だけを反映する。`expired` はサーバーの確定結果と照合する。`pending`、通信障害、権限喪失、結果不明のときは下書きと未確定の操作を残す。新規 bootstrap、本文の取得、画像転送、保存の再送、Office のダウンロード、印刷、共有設定への移動は行わない。確定後は編集画面で利用者が改めて出力を選ぶ。

## エラー契約

| 状態 | HTTP | client動作 |
|---|---:|---|
| 本人の認証が必要 | 401 | 認証導線へ |
| 新規の保存先が未指定または形式不正 | 400 | 最新の編集画面から保存先を確認し直す |
| 確認した保存先と現在の本人の保存先が違う | 403 | 送信を止め、ログイン中のアカウントを確認する |
| human actorではない | 403 | 続行不可 |
| 未登録humanの非bootstrap API | 403 | bootstrapだけを許可 |
| disabled/retired identity | 403 | 自動復活せずサポート案内 |
| bootstrap rate limit | 429 | guest原本を保持し再試行時刻を案内 |
| bootstrap結果不明 | 503/結果不明 | 同operationIdで照合。別workspaceを作らない |
| completed claim の同一再送 | 200 | 保存時の結果を返す。照会専用の場合は元の出力を実行しない |
| completed claimへの別operation/fingerprint | 409 | 再利用拒否、local原本保持 |
| 未完了の claim intent が期限切れ | 410 | 下書きを保持する。結果不明の操作があれば GET で確定してから新しい操作を選ぶ |
| 0.2.0 と旧画面の組合せ | client 拒否 | 送信を止め、保存先の画面の更新後に編集画面から再開する |
| handoff origin/id不正 | client拒否 | payloadを渡さず副作用0 |
| payload不正/上限超過 | 400/413 | guest原本を保持し、修正案内 |
| storage一時障害 | 503 | guest原本を保持し、同operationIdで再試行 |

## ログ禁止

- guest manual本文。
- screenshot本体。
- password、Cookie、Authorization。
- Access JWT / Access cookie / OTP。
- claim生token。
- handoff payload。
- 対象ページの機密URL/query。

## テスト

- 製品セッションと管理用 Access の経路を区別する。不正な製品 Cookie があれば Access へ自動で切り替えない。
- unknown valid human actorがbootstrap以外の業務APIで403になる。
- unknown valid human actorが一度だけPersonal Workspaceへprovisionされる。
- email一致だけでdisabled identityが復活しない。
- bootstrap並行実行でworkspace/owner membershipが二重作成されない。
- guest状態ではD1/R2 writeが0回。
- Access credentialがextensionへ渡らない。
- allowlist外originからのexternal messageでguest payloadを返さない。
- handoffId不一致・期限切れ・未知message typeで副作用0。
- claim成功response消失後の同一再送で同じmanualIdを200で返す。
- completed claimへの別operation/fingerprintを409で拒否する。
- claim失敗時にclient local原本が消えない。
- 0.2.0 は v1 での準備、画像取得、完了・出力を拒否する。現行 Web での 0.1.9 の保存と Office 出力を維持する。
- 保存先の確認後に別のアカウントへ切り替えると、新規保存は画像・本文の転送前に止まる。保存成功後にも端末の原稿が残る。
- 保存・共有・PDF・Office は確認した版に限って再開する。結果照会専用の操作では本文の再送やファイル生成を行わない。

## Web の復帰情報

旧 B 登録 UI は保存先の準備までを扱った。現行 Web は `bootstrap` 完了後に下書きを確認し、利用者の承認を経て保存へ進む。`bootstrap` の成功だけで手順書が保存されたとは扱わない。

同一タブの `sessionStorage` で `meccha-manual:onboarding-operation` に操作の識別子、起動と版、状態、時刻、必要な保存先・保存結果の参照情報を保つ。製品ログインを経由する場合は、戻り先を `/onboarding/continue` に固定し、`meccha-manual:product-login-return` に復帰用の fragment と作成時刻を一時保存する。15分未満の有効な復帰情報を使ったときに消費する。手順本文、画像、認証情報、共有トークンはどちらの記録にも含めない。

### Access 認証後の復帰

DEC-090により、通常Web経路の`handoff.access-return`はhashlessページ表示や通常navigationだけでは送信しない。同じtabの`sessionStorage` handoffを表示した利用者が「保存を再開する」または「保存状況を確認する」を押した場合だけ、下記のsender・handoff・ready・identity・TTL検証を実行してfragment再付与を要求する。初回AccessでWeb側JSが実行されない場合のDEC-092 payloadなしcontent script経路は自動復帰を維持する。

AccessのURLを拡張機能の`tabs.onUpdated`から判定しない。認証後に同一originの`/onboarding/continue`へ戻ったWeb画面が、fragmentを失った状態で利用者の再開操作を受けて`handoff.access-return` external messageを1回送る。初回AccessでWeb側JSが実行されない場合だけ、固定staging originの同path content scriptがpayloadなしの内部`handoff.access-return`を1回送る。拡張機能はsenderの固定origin・`/onboarding/continue`・top-level frame・tab IDと、通常経路では通知のhandoff ID等、初回経路では同じtabに紐づく`pageReadyAt`未確認ready recordおよびlocal metadataから得たhandoff ID・launch ID・拡張ID・operation identity・action・draft fingerprint・元のexpiresAtを照合する。期限内の通常handoff、または期限を過ぎても`finalize-pending`／`completion-pending`の結果回収identityを持つhandoffだけに、照会専用かどうかを維持して同じ操作の fragment を最大3回まで再付与する。復帰通知の有効期限はmetadataのexpiresAtを延長しない。通常のfragment除去、別tab・同tabの別navigation、期限切れの通常handoff、取消済み、完了済み、metadata不一致は復帰の根拠にしない。初回経路のhost permissionは固定staging originだけに限定し、`tabs`／`all_urls`／Access origin権限は持たない。

復帰印は復帰処理で消費し、fragmentへ本文・画像・認証情報・共有tokenを追加しない。復帰に失敗した場合はlocal原本を保持したまま再試行可能な状態を表示し、保存成功やclaim完了を推測しない。
限定配布では固定ステージング以外を接続先にしない。接続先を利用できない場合は開始ボタンを無効にし、本番への自動切替を行わない。

### fragment と操作の期限

同一タブの `sessionStorage` は単一operationの上書き領域ではなく、`version`、`activeHandoffId`、handoffごとの不変な `operationId`／`createdAt`／状態を持つ履歴として保存する。期限切れを観測したentryは `expired` tombstoneとして残し、後続の別handoffを受理しても、同じhandoffのoperationを再発行しない。fragmentなしの再読込は `activeHandoffId` のentryだけを参照する。旧来の単一recordは検証可能な場合だけ履歴の1件へ移行し、JSON解析、重複、形式、保存のいずれかが不確かな場合は副作用0で拒否する。履歴を容量上限で削除して再発行可能にすることはしない。この保証は同一タブの `sessionStorage` が存続している範囲に限る。

Web画面がfragmentを受け取った場合、`handoff` が1つだけ存在し、256bit相当の形式に一致する場合だけ、そのページ訪問時刻を `operationId` のmetadata `createdAt` として固定する。同じhandoffの有効な保存済みmetadataを再訪・再読込で見つけた場合は、既存の `createdAt` を維持してTTLを延長しない。空、形式不正、重複のfragmentは、同一タブの新しいhandoffとして扱わず、既存の `sessionStorage` 値へフォールバックせずに副作用0で拒否する。

期限切れになった操作は、再送、再読込、同じ fragment での再訪でも新しい `operationId` を発行しない。未確定の保存がある間は前回の照合を優先する。編集内容や出力形式が変わった場合と、書込み期限の経過後は「前回の結果だけを確認する場合」に従い、現在の下書きから別の書込みを始めない。

### 期限切れを確認した場合

通常の操作が期限切れになった場合は、検証済みの履歴から同じ操作を再確認し、対象の記録だけを `expired` とする。履歴と `activeHandoffId` を維持し、記録に失敗したら処理を止める。端末側の期限切れだけで未確定の保存結果を確定しない。

### `GET /api/onboarding/claims/{claimIntentId}?operationId={operationId}`

finalize応答が失われた場合は、同じclaim intentの結果を照会する。request bodyは持たず、現在の認証主体、workspace、claim intent、operationIdを照合する。`completed`なら保存時の `manualId` と `cloudRef`を返し、未完了なら`pending`、期限切れなら`expired`を返す。別operationIdは409で拒否し、workspace・actorの境界はfail closedとする。期限後のWeb reload／service worker restartでも、拡張機能のdurable recovery identityと同一claim intent・operation・draft fingerprintを照合できる場合だけ回収する。

ADR-0038の継続保存では、expired応答前にactor/workspace/operationと現時点の権限をUPDATE内でも照合してD1のpendingをterminal expiredへ変更する。競合finalizeが先にcompletedとなった場合はその確定receiptを返す。expired応答は`status,claimIntentId,operationId,workspaceId,expiresAt`だけを含む。Webは成功応答を元の回収identityと共に`handoff.expired`へ渡し、拡張が固定origin／identity／target workspaceを検証してterminal保存したACK後にだけWeb状態をexpiredにする。原本を保持したまま新規handoffを許可するが、旧handoffは再利用しない。local clock、404、権限取消、通信失敗だけでpendingを解除しない。拡張から直接APIへfetchせず、認証とserver結果の転送は既存のWeb/Access coordinatorが担当する。

## ローカル画像注釈の境界（Issue #264）

黒塗りも置換もない場合は、通常の注釈を `steps[].annotations` に正規化して送り、編集できる形で保存する。黒塗りまたは置換が1つでもある画像は、注釈と置換を描画してから黒塗りを重ね、すべてを画像に焼き込む。この画像の注釈は別データで送らない。焼き込んだ部分を後から分離して表示することはできない。

拡張は画像を再描画し、PNG を優先する。上限を超えた不透明な画像だけ JPEG で再試行できる。透過画像の変換や容量の検査で失敗した場合は送信を止める。`page-ready` と永続化する起動情報に注釈本文や元画像を含めない。

## 編集中画像のoutput境界（2026-10-01）

DEC-090のimageStateを持つdraftでは、queued/capturing/failed/unavailable/protectedを含む状態のままoutputを開始しない。noneは明示的な説明のみ、readyは実際のscreenshot参照がある場合だけ許可する。画像追加はdecode前から端末への確定保存までpendingとして扱う。snapshot fingerprintはimageStateのstatus/versionを含め、表示倍率や選択手順などローカル表示状態は含めない。

手順または参照画像に `privacyReview.reviewRequired: true` が残る間は出力を止める。未確認・欠落した画像を省略しない。説明だけの手順にする場合は利用者が明示的に変更する。出力対象外の未参照画像は送らない。画像確認や端末への保存に失敗した場合は同じ下書きを保持する。

### ローカルの色・ロゴの保持（ADR-0038）

`draft.branding`はprepare時にfingerprintへ固定し、色・ロゴ有無だけをWebへ返す。ロゴはCanvas再描画済みPNG/WebPを`handoff.logo.start/chunk`で転送し、認証後の`PUT /api/onboarding/claim-intents/{id}/branding/logo`へ送る。finalizeの`manual.branding:{themeColor,logoId}`を手順書固有のimmutable snapshotとして保存する。チーム全体の設定は変更せず、通常のcloud編集・共有・印刷でも固定版を保持する。詳細と上限・認可は[統一編集器の保存API](./unified-editor-storage-api.md)を参照する。

### 保存準備画面での送信確認（DEC-120）

1. Web は `handoff.prepare` の成功と `draftFingerprint` の一致を確認する。タイトル、手順数、画像数、目的、保存先名、新規／更新、ロゴの有無を表示する。保存先名は `bootstrap` の応答と保存先が一致するときだけ表示する。タイトルと保存先名は `textContent` を使い、手順本文や画像を確認欄に追加しない。
2. 「この内容で保存する」を待つ。保存先名が表示できないときは理由や注意を示し、最初に選べる操作を「やめる」にする。取消時は保存せず、原稿を端末に残す。確認中の二重起動を防ぎ、確認待ちで有効期限を延長しない。未確定で再送可能な同じ保存操作をやり直す場合は「同じ保存を再開する」で確認する。再開の中止は前回の送信を取り消さない。確定結果の回収だけの場合は送信確認を求めない。
3. 承認後に書込み期限を再検査する。15分の期限が過ぎていたら新たな転送を始めない。期限内なら同じ `handoff.prepare` を再実行し、10分間有効な転送用データを準備し直す。
4. 確認時と再準備時で `draftFingerprint`、新規／更新の区分、更新先の `workspaceId`、`manualId`、`revisionId`、`updatedAt`、`contentVersion` を照合する。不一致なら保存や画像・ロゴの転送を開始しない。新規保存は確認済みの `expectedWorkspaceId`、更新は確認済みの `target` に固定する。既存の未確定 intent を再送する場合は同じ保存先・操作を使う。
