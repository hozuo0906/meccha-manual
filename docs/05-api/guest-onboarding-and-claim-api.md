# ゲストオンボーディング・セルフサーブbootstrap・claim API

Status: Accepted

## 目的

アカウント未作成で作ったローカル下書きを、output操作時の認証後に安全かつ冪等にPersonal Workspaceへ移す境界を定義する。

## 境界

ゲスト中のmanual本文、screenshot、capture eventはChrome拡張ローカルだけに存在し、APIへ送らない。

スクリーンショット取得前に、既存の入力欄等のmaskと高信頼DOM個人情報の一時ダミーoverlayを適用する。claimへ渡せる画像はoverlay描画後に取得し、元DOM文字列・入力値・検出候補・画像原本をhandoff metadata、event、ログ、API payloadへ含めない。open shadow root内の通常テキストも候補境界内で対象とし、closed shadow rootは既存のhost全体maskで保護する。`aria-hidden`は視覚的な非表示を表さないため、表示中の値は候補に含める。祖先`opacity: 0`の値は候補にせず、同一テキスト範囲の電話番号・郵便番号候補は重ねて処理しない。paint後のcapture前とcapture後の両境界でMutationObserver、初期shadow root snapshot、候補再走査を維持し、初期snapshotにないroot、対象hostの除去、PII候補に関係する追加・除去・文字列・属性変更、overlayの不透明性・位置・接続・document identityのいずれかを確認できない場合は画像をclaimへ渡さずfail closedにする。legacy `clip`を含むCSS paintも不透明な矩形へ固定し、時計や無関係なclass変更は保護候補に関係しない限り無効化しない。メールアドレス・電話番号・郵便番号の明確な形式と意味ラベル付き表示値以外は自動置換を保証せず、画像OCRやcross-origin iframeも対象外とするため、編集画面で手動マスクを確認する。

サーバーAPIを使い始めるのは、利用者が `保存 / 共有 / PDF出力 / Word出力 / PowerPoint出力` 等を選び、Cloudflare Accessでhuman actorとして認証された後とする。

Access JWT、Access cookie、OTP等のcredentialをChrome拡張へ渡さない。business write APIは認証済みWebアプリoriginからのみ呼び出す。

## 0. Extension -> Web app handoff

### handoff開始

output gateで拡張は次を行う。

1. 256 bit相当の推測困難な `handoffId` を生成する。
2. 同じextension originのdraft IDを名前にするWeb Locks APIの排他lockを取得し、lock保持中に既存handoffの照合、`handoffId` metadataの生成・保存、保存先準備画面タブの作成までを行う。lockを利用できない場合は新しいhandoff URLを作らず停止する。
3. `handoffId`、local draft ID、選択済みoutput action、有効期限、`updatedAt`を除くdraft内容のSHA-256 fingerprintを拡張ローカルへ保存する。
4. owner限定staging配布版では、`https://meccha-manual-staging.meccha-iiyatsu.com/onboarding/continue#handoff=<handoffId>` を通常タブで開く。配布版のconfigとhandoff判定はこのoriginとの完全一致だけを許可し、production・preview・localhost等は拒否する。

`handoffId` はURL fragmentへ置き、HTTP request、Access log、server logへ送らない。manual本文、asset、output内容をURLへ入れない。同じdraft内容のfresh metadataは再利用し、`finalize-pending`／`completion-pending`はfingerprint不一致やTTL経過後も回収を優先する。`completed`は再利用しない。fingerprintは内容同一性に使い、削除CASの`updatedAt`とcanonical JSON比較は維持する。

### 認証後の外部message

WebアプリはCloudflare Access認証後に、manifestの `externally_connectable.matches` へ明示した自社app originから対象拡張へ接続する。

- Web page -> extensionは `chrome.runtime.sendMessage(extensionId, ...)` または `chrome.runtime.connect(extensionId)` を使う。
- extension側は `runtime.onMessageExternal` / `runtime.onConnectExternal` で受ける。
- extensionは `sender.url` のoriginを正規化し、環境別allowlistの自社app originと完全一致することを確認する。
- `handoffId` がlocal storeに存在し、未期限切れ・未完了で、要求されたoutput actionと一致することを確認する。
- message type、schema、最大byte数、chunk sequenceをallowlistする。
- 未知origin、未知message type、handoff不一致、期限切れを副作用0で拒否する。

guest draft / imageは大きくなり得るため、単一の巨大JSON messageを前提にしない。metadataとbounded chunkに分け、上限を超えるhandoffは明示エラーにする。

### credential境界

- Access cookie/JWTをextensionへ送らない。
- extensionからbusiness write APIを直接呼ばない。
- Webアプリページがextensionから受け取ったguest payloadを、同一originの `/api/onboarding/*` へ通常のsame-origin requestとしてPOSTする。
- Cloudflare Accessがrequestへ付与する認証情報をページJavaScriptから読み取る、コピーする、extensionへ渡す設計にしない。
- guest payloadをDOM、localStorage、URL、Product Eventへ複製しない。

### 完了通知

server claimが成功し、Webアプリが`manualId`を受領した後だけ、Webアプリからextensionへ `handoff.completed` を送る。

extensionはsender origin、handoffId、完了対象local draftを再検証してからlocal原本を削除する。server結果が不明な間はlocal原本を削除しない。

### handoff準備完了通知

拡張機能は保存先準備画面をinactive tabで開く。fragmentには必須の`handoff`、`extensionId`、`launchId`を置き、選択した`action`（共有、PDF または Office。Office では `officeFormat` も必須）と、結果回収時だけ必要な`operationId`、`claimIntentId`、`draftFingerprint`を追加する。結果照会専用の場合に限り `resultOnly=1` を付ける。本文、画像、credential、共有tokenはfragmentへ入れない。ページの準備が完了したら、Web pageは`handoff.page-ready`を送信する。拡張側はsender originと`/onboarding/continue`、top-level frame、sender tab ID、launchId、output action、保存済みdraft fingerprintの存在・64桁hex形式、TTL、自動activate期限を検証し、backgroundはpageReadyAtだけをready recordへ記録する。現activeなeditorがrun／launch／tab／期限を再検証し、同じWeb Lock内で一度だけ対象tabをactivateしてactivatedAtを保存する。tabs.update開始後のactivating中は取消・Esc・新しいhandoff開始を受け付けず、失敗時だけpreparedへ戻して再試行する。handoff作成時のdraft fingerprint照合と、claim本体で行うrequest fingerprint検証は別の境界として扱う。launch／tab／準備状態はlaunchごとのready recordへclaim metadataとは別に保存し、claimのoperationやintentを上書きしない。ready recordの検証と更新はhandoff単位のWeb Lockで直列化し、自動activateは8秒以内の一度だけに限定する。古いlaunchId、別tab、別origin、期限切れ、保存済みdraft fingerprintの不在または形式不正、利用者が閉じたattemptは副作用なしで拒否する。Accessログイン画面などでpage-readyを受信できない場合、拡張機能はtimeout後に自動activateを許可せず、利用者の明示操作で対象tabを表示する。cancelまたは準備失敗時は、自分が作成した未遷移のblank tab（URLとpending URLが既知のblank）のみ閉じ、利用者が別ページへ移動したtab、URL不明のtab、準備済みまたは既存回収のtabは保持する。page-ready messageには本文、画像、credential、共有tokenを含めず、拡張機能はそれらをログへ記録しない。

## 1. Self-service bootstrap

### `POST /api/onboarding/bootstrap`

目的: 初回の検証済みhuman Access actorへapplication identity、profile、Personal Workspace、active owner membershipを一度だけ準備する。

### Access到達

- development/stagingは明示allowlist policyを維持する。
- production商用MVPは一般利用者向けAccess applicationでOne-time PINによるself-service本人確認を許可する。
- Access到達は業務認可ではない。
- 未登録human actorはこのbootstrap route以外の業務APIを403で拒否する。
- productionではbootstrapへserver-side rate limitを適用し、監視・停止手順を持つ。

### 認証

- Cloudflare Access application JWT必須。
- `access_user` actorだけを許可し、service tokenを拒否する。
- JWTの署名、issuer、audience、期限等はADR-0028の既存検証を使用する。
- identity keyは検証済み `issuer + subject` とする。
- email一致だけで既存identityをrelocate、merge、reviveしない。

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

`workspaceName`はactor本人の認可済みactive Personal Workspace（本人が作成し、active owner membershipを持つ行）の現在の保存名だけを返す。operationのworkspaceと既存の`authorized`述語が固定する行を照合し、その同じ行の名前を取得する。client申告名や任意のworkspace IDから名前を取得しない。再送でも同じ保存先の現在名を返し、改名後のbootstrap（別operationIdを含む）ではDBの現在値を正とする。保存確認サマリーはbootstrap完了後・送信確認前に`保存先：{workspaceName}`をtextContentで表示し、空・欠落時、または既存手順書の更新先がbootstrapのworkspaceIdと異なる場合は行を表示しない。保存・共有・Office出力で同じ表示条件を使い、bootstrapを行わない確定結果回収・pending再送では名前を補完しない。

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

serverは短命なclaim intentを発行し、認証済みactorとworkspaceへ固定する。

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

認可はverified Cloudflare Access human actor、bootstrap済みactive identity、claim intentに固定された同じactor／Personal Workspace、same-origin writeをすべて必須とし、service tokenを拒否する。`assetSlot`はintent作成時の`assetCount`からserverが決めた`0..assetCount-1`だけを受け付け、client指定object keyを受け付けない。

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

最低限のrequest envelope:

```json
{
  "operationId": "opaque-random-id",
  "manual": {
    "title": "...",
    "description": "...",
    "steps": []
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

`manual.steps`は`type`、`title`、`instruction`、`actionType`、`targetText`、`url`、`assetSlot`を含むexpanded DTOへweb側で正規化し、captureにないURLや対象文字列は`null`にする。既存手順書の編集は別のdraft PATCHで全step配列をCAS更新する。

### Asset identityとR2/D1 reconciliation

- 各assetはclaim内で重複しないserver-authoritativeなasset slotとcontent digestを持つ。object keyは`{workspace_id}/manuals/{claim_intent_id}/{asset_id}.{ext}`とし、asset IDをclaim intentとslotから決定的に導出する。client指定keyやretryごとのrandom値を使わない。
- 同じactor、workspace、claimIntentId、operationId、request fingerprint、asset slotのretryは同じobject keyを使う。別keyへ再uploadしてmanualやassetを二重生成しない。
- R2 put前にD1が同じ固定identityの`reserved`行をatomicに確保し、100MiB上限を予約へ適用する。再upload前にD1のclaim/asset記録を照合する。R2 put成功後に`staged`へ遷移し、R2 putまたはHEADの結果が不明な場合は予約を保持して、同じkey／digest／固定metadataのretryでreconcileする。mismatchはfail closedにして上書きしない。
- finalize結果が不明な場合は、同じ認証主体が`GET /api/onboarding/claims/{claimIntentId}?operationId=...`で`pending`、`expired`、`completed`（completed時は同じ`manualId`）を照会できる。queryは`operationId`だけを受け付け、他workspace／actor／operationはfail closedする。`completed`は元TTL経過後も保存済み結果だけを返し、新しいwriteを行わない。
- finalize POSTの直前に、拡張機能は`handoff.finalize-pending` external messageで同じ`handoffId`に`operationId`、`claimIntentId`、draft fingerprintを保存する。これは既存finalizeの結果回収identityであり、期限後のprepare、asset upload、claim-intent作成、finalize再送を許可する権限ではない。拡張機能の保存状態が`finalize-pending` または `completion-pending` の handoffが、期限後にGETで`completed`を照合し、同じ`manualId`の`handoff.completed`を送信できる。
- `handoff.completed`の原本削除契約はADR-0038で更新した。完了identityを`completion-pending`へ先に耐久保存し、local原本を保持したまま確定cloudRefを付与する。転送中の編集と選択を保持し、次の保存は同じmanualの期待revisionをtargetに指定する。metadata保存やIndexedDBの技術障害では既存の未確定状態を維持し、同じidentityで再試行する。詳細は`unified-editor-storage-api.md`を参照する。
- `handoff.recovery`は副作用のない照会で、拡張機能は`status`、`operationId`、`claimIntentId`、`draftFingerprint`、元の`expiresAt`、完了済みの場合だけ`manualId`を返す。Webは再訪時刻でTTLを延長せず、返された元の`expiresAt`を期限判定の正本として扱う。通信失敗、不正な応答、未知statusは結果不明として停止し、通常の保存では明示的な`RECOVERY_NOT_FOUND`だけを元のoperationの通常flowへ戻る根拠とする。結果照会専用の起動では通常の保存に移らない。期限切れoperationのidentityは再発行しない。
- 初回のbootstrap、claim intent作成、asset PUTより前に、Webは`handoff.begin` external messageを一度送信する。拡張機能はhandoffごとに`chrome.storage.local`のoperation identityを排他的に確定し、既存identityの再訪では同じ`operationId`と元の`expiresAt`をread-onlyで返す。同じhandoffを複数タブで開始した場合も、全てのcloud writeはこのcanonical operationIdを使い、期限後に新しいidentityを発行しない。
- D1のcompleted claimは確定済みmanualIdと全asset slot／digest／object keyを対応づける。completed再送はその同じmanualIdとasset集合を返し、新しいmanual、assetまたはobject keyを作らない。
- incomplete claimの予約・staged objectの自動cleanupはC sliceの対象外とする。R2 putまたはHEADの結果不明時は予約を保持し、遅延したputが容量制限を越えないようにする。

### validation order

再送復旧を壊さないため、検証順序を固定する。

1. 現在のAccess actorとworkspaceを認証・認可する。 本文を読む前に対象 intent を認可し、本文読込中の権限変更に備えて読込後にも照合する。完了済みの再送にも適用する。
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
- claim成功が確認できるまでclientはguest local原本を削除しない。

response:

```json
{
  "status": "claimed",
  "manualId": "server-id"
}
```

## 4. Output resume

clientはoutput gateを開いた時点で、ユーザーが選んだactionをextension local handoff stateへ保持する。

- `save`
- `share`
- `export_pdf`
- `office`

bootstrap + claim成功後にWebアプリ側または拡張機能側で同じactionとOffice形式を再開する。認証完了後に利用者へ最初から作り直させない。Officeは `officeFormat=docx|pptx` を必須とし、未知形式、actionとの不一致、形式の差し替えを拒否する。

`share` はADR-0008の期限・パスコード・権限範囲を必須とする。

### PDF の再開（DEC-120）

- `export_pdf` では実行 action と利用者が選んだ action が同一で、Office 形式を持たず、拡張 ID・起動 ID・送信元タブが一致する場合にだけ進める。画像確認、認証、保存先準備、本文の確認、保存完了の拡張への通知が先に必要。
- 保存直前にタブの `sessionStorage` の既存操作へ、各手順の画像有無を表す `pdfImageMap`（0/1 の文字列、1～200桁）、ブランディング指定時は `pdfLogoId`（UUID または null）だけを追加する。完了通知の成功後に限り `pdfRequestedAt`（ミリ秒）を記録し、`/manuals#export_pdf` へ遷移する。本文と画像は記録しない。
- 受信側は fragment と一時情報を消費する。起動からの操作期限内で通知後60秒以内の通常遷移だけを対象とする。再読込・履歴移動、他の保存先・サンプル、期限切れ、確認情報の欠けた復旧では自動表示しない。
- 認証済み GET で完了結果を再取得し、ワークスペース、手順書、版、更新時刻、内容の版、各手順の画像有無とロゴを照合する。すべての画像を取得・描画してから印刷操作を有効にする。手順の正規化済み参照先だけをリンクにし、本文から URL を抽出しない。
- 印刷ボタンからの出力時にも版と閲覧権限を確認する。401・403 では保護された表示を閉じる。版変更や通信障害を保存成功として扱わない。共有リンクは作らず、印刷ダイアログの確定や PDF ファイルの実保存はブラウザで行う。

### 前回の結果だけを確認する場合（DEC-120）

- 未確定の保存があり、下書きが変更された、ファイルの出力先・形式が異なる、または元の操作が期限切れの場合に、拡張で前回の保存結果の確認を選べる。保存・共有の同じ版に対する既存の復帰を維持する。
- 元の action と形式、拡張 ID、操作 ID、intent、fingerprint を固定し、別の起動 ID とタブで照会する。ready record の `resultOnly: true` と `checkUntil`（照会用の最長15分）、Web 側の `resultOnly=1` を照合する。元の書込み期限は延長しない。読み取り専用の `handoff.recovery` では起動 ID と `resultOnly: true` が必須で、応答でも同じ区分と識別子を確認する。
- 保存結果の GET が `completed` なら同じ対象の完了通知を記録し、`expired` なら期限切れの確定結果を照合する。`pending` と結果不明のときは下書きと操作を保持して再確認する。新規 bootstrap、本文の取得、画像転送、保存の再送、Office のダウンロード、印刷、共有設定への移動は行わない。確認後は編集画面で利用者が改めて出力を選ぶ。

## エラー契約

| 状態 | HTTP | client動作 |
|---|---:|---|
| Access未認証 | 401 | 認証導線へ |
| 新規の保存先が未指定または形式不正 | 400 | 最新の編集画面から保存先を確認し直す |
| 確認した保存先と現在の本人の保存先が違う | 403 | 送信を止め、ログイン中のアカウントを確認する |
| human actorではない | 403 | 続行不可 |
| 未登録humanの非bootstrap API | 403 | bootstrapだけを許可 |
| disabled/retired identity | 403 | 自動復活せずサポート案内 |
| bootstrap rate limit | 429 | guest原本を保持し再試行時刻を案内 |
| bootstrap結果不明 | 503/結果不明 | 同operationIdで照合。別workspaceを作らない |
| completed claimの同一再送 | 200 | 保存済み同一manualIdを返し元outputを再開 |
| completed claimへの別operation/fingerprint | 409 | 再利用拒否、local原本保持 |
| 未完了claim intent期限切れ | 410 | guest原本を保持したまま新intentを作成可能 |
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

- production self-service OTP policyとstaging allowlist policyが分離されている。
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
- claim後にsave/share/exportの元操作へ復帰できる。

## B登録UIのclient実装境界

Bの限定配布版は、output gateから`/onboarding/continue#handoff=<handoffId>`へ遷移する画面と、認証済みWebアプリからのbootstrap呼び出しまでを対象とする。拡張機能はhandoff metadata（draft ID、選択済みaction、有効期限、Office時の `officeFormat`、準備済みtabの `launchId`）をlocal領域へ保持し、本文・画像・credentialを送信しない。

Web画面はfragmentを読み取った直後にURLから除去し、`handoffId`と`operationId`のmetadataだけを同一タブの`sessionStorage`へ保持する。再読込または応答消失では保存済みの同じ`operationId`を再利用する。bootstrap成功時もguest本文は未保存であり、local原本を削除しない。

 ### C Access認証後のhandoff復帰境界

DEC-090により、通常Web経路の`handoff.access-return`はhashlessページ表示や通常navigationだけでは送信しない。同じtabの`sessionStorage` handoffを表示した利用者が「保存を再開する」または「保存状況を確認する」を押した場合だけ、下記のsender・handoff・ready・identity・TTL検証を実行してfragment再付与を要求する。初回AccessでWeb側JSが実行されない場合のDEC-092 payloadなしcontent script経路は自動復帰を維持する。

AccessのURLを拡張機能の`tabs.onUpdated`から判定しない。通常は認証後に同一originの`/onboarding/continue`へ戻ったWeb画面が、fragmentを失った状態で`handoff.access-return` external messageを1回送る。初回AccessでWeb側JSが実行されない場合だけ、固定staging originの同path content scriptがpayloadなしの内部`handoff.access-return`を1回送る。拡張機能はsenderの固定origin・`/onboarding/continue`・top-level frame・tab IDと、通常経路では通知のhandoff ID等、初回経路では同じtabに紐づく`pageReadyAt`未確認ready recordおよびlocal metadataから得たhandoff ID・launch ID・拡張ID・operation identity・action・draft fingerprint・元のexpiresAtを照合する。期限内の通常handoff、または期限を過ぎても`finalize-pending`／`completion-pending`の結果回収identityを持つhandoffだけに、同じfragmentを最大3回まで再付与する。復帰通知の有効期限はmetadataのexpiresAtを延長しない。通常のfragment除去、別tab・同tabの別navigation、期限切れの通常handoff、取消済み、完了済み、metadata不一致は復帰の根拠にしない。初回経路のhost permissionは固定staging originだけに限定し、`tabs`／`all_urls`／Access origin権限は持たない。

復帰印は復帰処理で消費し、fragmentへ本文・画像・認証情報・共有tokenを追加しない。復帰に失敗した場合はlocal原本を保持したまま再試行可能な状態を表示し、保存成功やclaim完了を推測しない。
owner限定staging配布版はstaging B登録UIへ接続する。production originの配布とAccess環境が未準備の場合、clientはCTAを無効化して準備中を表示する。準備状態を推測して本番originを露出させない。Cのguest claim、asset transfer、完了通知はこのB実装の範囲外であり、claim成功までlocal原本を保持する契約を継続する。
### B handoff fragment と operation の期限境界

同一タブの `sessionStorage` は単一operationの上書き領域ではなく、`version`、`activeHandoffId`、handoffごとの不変な `operationId`／`createdAt`／状態を持つ履歴として保存する。期限切れを観測したentryは `expired` tombstoneとして残し、後続の別handoffを受理しても、同じhandoffのoperationを再発行しない。fragmentなしの再読込は `activeHandoffId` のentryだけを参照する。旧来の単一recordは検証可能な場合だけ履歴の1件へ移行し、JSON解析、重複、形式、保存のいずれかが不確かな場合は副作用0で拒否する。履歴を容量上限で削除して再発行可能にすることはしない。この保証は同一タブの `sessionStorage` が存続している範囲に限る。

Web画面がfragmentを受け取った場合、`handoff` が1つだけ存在し、256bit相当の形式に一致する場合だけ、そのページ訪問時刻を `operationId` のmetadata `createdAt` として固定する。同じhandoffの有効な保存済みmetadataを再訪・再読込で見つけた場合は、既存の `createdAt` を維持してTTLを延長しない。空、形式不正、重複のfragmentは、同一タブの新しいhandoffとして扱わず、既存の `sessionStorage` 値へフォールバックせずに副作用0で拒否する。

同じhandoffに紐づく保存済みoperationが期限切れになった場合、再送、再読込、同じfragmentでの再訪のいずれでも新しいoperationIdを発行しない。`finalize-pending`のhandoffは期限後も`recovery`としてoperationId、claimIntentId、draft fingerprintを保持し、GET照会と同じmanualIdの完了通知だけを許可する。編集画面が同じdraft fingerprintの未確定handoffを検出した場合は、そのhandoff URLを再利用する。結果不明のまま新handoff／新operationを作成しない。別のdraft fingerprintは元のlocal原本を保持したまま、既存回収を壊さない別操作として扱う。

### B期限切れ観測時の保存境界

クリック時に保存済みmetadataの期限切れを観測した場合も、fragmentの有無にかかわらず、検証済みの最新履歴から一致するhandoff／operationを再確認し、そのentryだけを`expired` tombstoneとして既存履歴と`activeHandoffId`を保持したまま保存する。保存に失敗した場合は当該ページの操作を停止し、保存成功を前提とした永続化済みとは扱わない。
### `GET /api/onboarding/claims/{claimIntentId}?operationId={operationId}`

finalize応答が失われた場合は、同じclaim intentの結果を照会する。request bodyは持たず、Access actor、workspace、claim intent、operationIdを照合する。`completed`なら同じ`manualId`を返し、未完了なら`pending`、期限切れなら`expired`を返す。別operationIdは409で拒否し、workspace・actorの境界はfail closedとする。期限後のWeb reload／service worker restartでも、拡張機能のdurable recovery identityと同一claim intent・operation・draft fingerprintを照合できる場合だけ回収する。

ADR-0038の継続保存では、expired応答前にactor/workspace/operationと現時点の権限をUPDATE内でも照合してD1のpendingをterminal expiredへ変更する。競合finalizeが先にcompletedとなった場合はその確定receiptを返す。expired応答は`status,claimIntentId,operationId,workspaceId,expiresAt`だけを含む。Webは成功応答を元の回収identityと共に`handoff.expired`へ渡し、拡張が固定origin／identity／target workspaceを検証してterminal保存したACK後にだけWeb状態をexpiredにする。原本を保持したまま新規handoffを許可するが、旧handoffは再利用しない。local clock、404、権限取消、通信失敗だけでpendingを解除しない。拡張から直接APIへfetchせず、認証とserver結果の転送は既存のWeb/Access coordinatorが担当する。

## ローカル画像注釈の境界（Issue #264）

ADR-0038により、注釈はローカル保持に加え、認証後のclaim本文の`steps[].annotations`へ正規化して保存する。claim assetは黒マスクだけを不可逆に焼き込んだ安全なbase rasterとし、注釈は編集可能なmetadataとして公開snapshotにも固定する。`page-ready`とdurable handoff metadataには注釈本文・元画像を保存しない。旧draftの注釈未指定・空状態は従来のcanonical fingerprint形状を維持し、旧cloud画像の焼き込み済み注釈を分離できるとは扱わない。

## 編集中画像のoutput境界（2026-10-01）

DEC-090のimageStateを持つdraftでは、queued/capturing/failed/unavailable/protectedを含む状態のままoutputを開始しない。noneは明示的な説明のみ、readyは実際のscreenshot参照がある場合だけ許可する。画像追加はdecode前から端末への確定保存までpendingとして扱う。snapshot fingerprintはimageStateのstatus/versionを含め、表示倍率や選択手順などローカル表示状態は含めない。

未確認画像を「画像なし」としてsilent dropしない。共有する版を確認し、画像や端末保存に失敗した場合は同じ下書きを保持して回復する。既存の同一origin、Access、workspace、hand-off TTL/nonce、chunk上限と冪等性の境界は維持する。

### ローカルの色・ロゴの保持（ADR-0038）

`draft.branding`はprepare時にfingerprintへ固定し、色・ロゴ有無だけをWebへ返す。ロゴはCanvas再描画済みPNG/WebPを`handoff.logo.start/chunk`で転送し、認証後の`PUT /api/onboarding/claim-intents/{id}/branding/logo`へ送る。finalizeの`manual.branding:{themeColor,logoId}`を手順書固有のimmutable snapshotとして保存する。チーム全体の設定は変更せず、通常のcloud編集・共有・印刷でも固定版を保持する。詳細と上限・認可は[統一編集器の保存API](./unified-editor-storage-api.md)を参照する。


### 保存準備画面の送信確認境界（2026-11-08）

Web coordinatorは`handoff.prepare`成功・draft fingerprint照合後、claim intent作成とasset／logo uploadの前に利用者の「この内容で保存する」を待つ。表示を許す情報はタイトル、手順数、画像数、既存output intentから判定した目的、cloudRefの有無による新規／更新、brandingのロゴ有無だけとする。タイトルは`textContent`で表示し、本文・画像・識別情報をDOMやWeb storageへ追加しない。ワークスペース名を推測しない。bootstrapは従来どおりoperation metadataだけを送る。

確認待ちはTTLを延長せず、続行直前に`ensureFinalizeWriteAllowed`を通す。取消時は以降のcontent writeを行わずlocal原本を保持する。`pending`で同一intentへの再送が必要な場合も確認対象とし、`completed`／`completion-pending`およびGET照会で確定した結果の回収は確認待ちにしない。Webのin-flight guardで準備中・確認待ちの二重起動を抑止する。既存message schema、endpoint、認証・workspace境界、D1制約は変更しない。

PR #289のP2修正: 確認後のwrite許可検査を通過した場合だけ、intent作成・転送の前に同じhandoffで`handoff.prepare`を再実行し、10分TTLの転送snapshotを再準備する。確認表示に使ったfingerprintと再準備結果が一致しない場合は、日本語で下書きの変更を案内してintent作成・画像／ロゴuploadを開始しない。一致時は再準備結果のdraft／assets／cloudRef／brandingを使用する。15分TTL切れでは再準備せず既存の期限切れ案内へ進み、確定結果回収にも再準備を挟まない。
