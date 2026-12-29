# Cloudflare Access / D1 API移行契約

Status: Accepted

## 位置づけ

ADR-0028とIssue #176の目標API契約である。既存の `api-contracts.md`、Phase 1/2 API、Postgres RPC契約は移行前baselineとして保持する。新D1経路が受入条件を満たすまで、旧経路との暗黙fallbackや二重書込みを行わない。

## 共通認証

保護APIはCloudflare Accessが付与する `Cf-Access-Jwt-Assertion` をWorkerで検証する。

検証項目:

- 署名と許可されたalgorithm
- issuer
- application audience
- token type
- issued-at
- not-beforeはclaimが存在する場合に検証し、欠落だけでは拒否しない
- expiration
- subjectとcommon_nameのactor別shape

email、任意header、未検証payloadだけで認証しない。ブラウザJavaScriptへJWTを複製しない。

M1のDI spikeは `createAccessAuthenticator` を境界とする。認証器は起動時に設定済みissuerとJWKS URLを検証し、同じ認証器のverify／authorize呼出しでJWKS resolverを再利用する。認証済みのuser actorだけをissuer+subject lookupへ渡し、lookup結果はactive／disabled／unknown／unavailableに分類する。active以外は業務主体として返さず、disabled／unknownは403、repository障害は503とする。service tokenはmachine allowlistの`GET /health/config`だけに許可し、identity lookup、session、workspace、manualへの写像を行わない。M3まで実HTTP request pathへ接続しない。

Cloudflare Accessのidentity-based application tokenとservice-token application tokenはいずれも `type: "app"` になり得るため、検証後のactorを `access_user | service_token` として明示し、token typeだけでactorを決めない。

- 人間向け業務APIは `access_user`、`type: "app"`、trim後非空の `sub`、`common_name` 不在の3条件すべてを必須にする。空の `sub`、service token固有の `common_name`、actor種別が曖昧なtokenを403で拒否する。D1 identityはtrim後のsubject非空制約と `UNIQUE(issuer, subject)` を持つ。
- `service_token` は `type: "app"`、空文字の `sub`、trim後非空の `common_name` の3条件すべてを必須にし、`/health/config` 等の明示allowlistしたmachine専用routeだけに許可する。session/workspace/manual API、identity bootstrapを403にし、D1 application identity、workspace membership、roleへ写像しない。
- machine専用routeは業務データを返さず、状態変更を行わず、許可routeを列挙してdefault denyにする。

### ブラウザのAccess認証遷移

- Access保護中のブラウザAPIが終端401（`ACCESS_JWT_REQUIRED`、`ACCESS_JWT_INVALID`、またはAccess応答を同じ401へ正規化したもの）を返した場合、ブラウザは共有認証versionを更新し、`authentication-changed` 通知を兄弟タブへ一度だけ送る。通知には終端Access失効を示すreasonを含める。
- 通知を受けたタブは、通知versionと現在versionを比較できる場合は一致した通知だけを採用し、保護中のメモリUI、進行中要求の採用、遅着応答を無効化する。不一致の遅い通知は無視し、versionを比較できない場合は安全側で同じ破棄を行う。versionなしの終端通知でも受信側の保存領域から現versionを取得できればそれを終端の基準として保持し、取得できない間はversion付き通常通知も採用しない。終端Access通知ではアプリ独自password formへ戻らずAccess再認証画面を表示する。version読取・保存に失敗しても元のAccess401と通知処理を別の失敗へ置き換えず、403権限拒否と503一時障害は終端認証失効へ混同しない。
- logoutは`currentSession`を消去する前に、その要求の認証方式を確定して保持し、Access要求では終端401をAccess再認証、503・通信失敗・lock失敗・失効確認不明を再試行可能な状態として分類する。成功応答を受けるまでlogout完了とは表示せず、Access要求でpassword formを表示しない。Access logoutの開始時、成功時、結果不明時は同じ認証versionの`authentication-changed`通知を`reauthentication-required` reasonで送信し、兄弟タブは保護UIと進行中応答を破棄したまま`/api/session`を再取得せず再認証画面に留める。後着した同versionの通常通知はこの保護状態を解除しない。legacy logout/loginの通常通知は従来どおり再調整する。

## External provider callback

`POST /v1/webhooks/stripe` と `POST /v1/integrations/discord/interactions` は外部providerがAccess JWTを送れないため、hostname applicationより具体的なexact pathごとのself-hosted applicationへ分離し、path別Access Bypass（`Bypass / Include Everyone`）を設定する。hostname全体、共通prefix、wildcard pathへBypassを適用しない。Access Bypassは到達だけを許可し、認証・認可の代替にしない。

処理順序は次のとおりとする。

1. exact POSTとbody上限を確認する。
2. raw bodyのprovider署名・署名対象timestampを副作用なしで検証する。
3. 有界parse/schema検証とprovider固有allowlist検証を行う。
4. provider event/interaction ID、payload digest、receiptと再実行可能なwork/outboxを単一のatomic operationでauthoritative storeへ保存し、`received` にする。
5. guard commit成功後だけproviderへ成功応答する。
6. 保存済みoutboxからQueue、外部API、業務D1、entitlementその他の副作用を開始する。

guard commitだけを業務処理前に唯一許すstate changeとする。receipt/workは `received`、lease付き`processing`、`retryable`、`reconcile_required`、`completed`、`dead_letter` で管理する。一時失敗・期限切れleaseは同じworkを再開し、外部APIの結果不明は照合完了まで自動再送せず、上限到達は監査・アラート・明示再開対象にする。同じID・同じpayload digestの再送は状態に応じて既存workの維持・再開・照合・冪等successとし、新しいworkを作らない。同じID・異なるdigestは拒否する。

別method、subpath、body超過、署名欠落・不正、期限外はparse前、payload不正・ID欠落・allowlist不一致はguard commit前に拒否する。Access user、service token、D1 identity、workspace membershipへ写像しない。通常アプリAPIと `GET /health/config` はAccess保護を維持する。OQ-031の方式決定、実装、schema/migration、並行再送・途中失敗・結果不明negative test完了前はpath別Access Bypassを有効化しない。

外部副作用はlease generationでfenceする。receipt/effect由来のstable idempotency/correlation keyはoutboxのatomic保存時に確定し、lease generationをまたぐretryでも同じkeyを使う。sinkがidempotency keyを強制できる場合はsink側で重複を拒否し、強制できない場合はeffect単位のsingle-writer境界と決定的correlation markerによるoutcome reconciliationを必須にする。未知結果のまま同じeffectを自動再送せず、D1 preflight/searchだけを二重実行防止の根拠にしない。CAS成功後停止・lease takeover・旧worker復帰のnegative/recovery testで、expired/old generation workerをdispatcher/single-writer境界へ入れず、sink callを最大1系統にし、二重Issue・二重entitlement・二重課金を作らない。OQ-031のstore/coordinator選択は独立callbackマイルストーンC1に残し、実装で推測しない。

M2ではこの2つのexact POST pathを常時 `503 CALLBACK_MIGRATION_IN_PROGRESS` とし、body読取、Origin／署名処理、KV／Queue／D1、外部fetch、`waitUntil`、成功ackへ進めない。path別Access BypassはOFFを維持する。OQ-031の順序と全回復条件は保持し、store/coordinatorの選択・callback本体の有効化・全callback試験を独立callbackマイルストーンC1へ移す。M5でcallbackが無効な候補は503と副作用0だけをnegative proofとし、C1有効化前に元のrecovery試験全件と別リリース判断を要求する。

## Application session

`GET /api/session` は検証済みAccess identityをD1のapplication identity、profile、active workspace membershipへ解決する。

Access modeのsession応答は、`MANUAL_ASSETS` bindingが利用できる環境だけ `manuals.status: "ready"` とし、bindingがない環境では `manuals.status: "migration"` を返す。`migration` の環境では、claim（画像0件を含む）、manual list/detail、draft PATCH、`/manuals`、cloud manual static assetをすべて `503 MANUAL_MIGRATION_IN_PROGRESS` でfail closedにし、認証・D1/R2書込み・保存済み内容の返却を開始しない。bootstrapと既存の移行中エラー契約は維持する。

- Access JWTなし・不正・期限切れ: 401
- Access認証済みだが未招待または未登録: 403
- service-token actor、空の `sub`、`common_name` を持つtoken: 人間向け業務APIでは403
- disabled identity: 403
- active identityでworkspaceなし: 認証済み空状態
- 上流鍵取得またはD1障害: 503
- 内部JWT、subject、email、binding情報をエラーへ含めない

ブラウザの保護API呼出しには`X-Requested-With: XMLHttpRequest`を付ける。Cloudflare AccessのAJAX session-management仕様では、期限切れsubrequestは401として扱い、画面の再入場または期限切れ案内へ遷移する。session応答の`authMode`（`access`または`product`）を認証方式の正本とし、`manuals.status`や`members.status`を認証方式の判定に使わない。Access modeで認証済みだった画面が401（JSON／非JSON）を受けた場合、ブラウザは旧workspace・手順書・進行中応答を破棄し、保護対象アプリの`/`へ再入場する「ログインし直す」導線を表示する。product modeで期限切れ401を受けた場合は製品ログイン画面へ戻る。固定のAccess内部endpointをアプリ契約へ埋め込まない。legacy session modeの非JSON 401はAccess再認証へ正規化しない。仕様根拠: [Cloudflare Access session management](https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/)。

独自password login、refresh token交換、Supabase sign-out APIは廃止対象とする。ログアウトはAccess session終了導線を使い、アプリ側状態と進行中応答を破棄する。

Access modeの `POST /api/auth/logout` はSupabaseへ接続せず、認証済みAccess userに `200 { "status": "ok", "redirectUrl": "/cdn-cgi/access/logout" }` を返し、成功応答には競合する`__Host-mm_access`／`__Host-mm_refresh`の削除を付ける。ブラウザはそのURLへ遷移してAccess sessionを終了するが、URLの受領自体をcookie失効完了の証明とは扱わない。遷移前、途中の401／503／通信失敗、結果不明ではlegacy cookieを自動削除せず、同じversionの保護通知を維持し、service token、未認証request、allowlist外actorは拒否する。

## Workspace API

既存URLは可能な限り維持する。

| API | 認可 |
|---|---|
| `GET /api/workspaces` | active application identity。所属中workspaceだけ |
| `POST /api/workspaces` | active identity。同一origin、JSON、入力上限 |
| `GET /api/workspaces/{id}/members` | active workspace member |
| `POST /api/member-join-code` | active identity。短命・単回使用 |
| `POST /api/workspaces/{id}/members` | owner/admin |
| `PATCH /api/workspaces/{id}/members/{userId}` | owner/admin。owner変更は禁止 |
| `POST /api/workspaces/{id}/owner-transfer` | active owner本人。standard workspaceのみ（DEC-114） |

WorkerはD1 queryへactor IDとworkspace IDを必ず渡す。存在しないworkspace、別workspace、停止memberは存在を推測できない応答へ統一する。

`POST /api/workspaces`のD1 atomic batchは、最初の`INSERT SELECT`でactive identityを再確認する。Access認証後、batch開始前に主体がdisabledへ変わり、このidentity fenceが0行になった場合は`403 ACCESS_ACTOR_FORBIDDEN`へ写像する。その他の業務上の403（通常の`forbidden`）は`403 ACCESS_FORBIDDEN`のままとし、ブラウザは認証主体失効として保護shell全体を終端化しない。

`GET /api/session`と`GET /api/workspaces`の所属workspace一覧は最大1000件までを完全な一覧として返し、1001件目を検出した場合は `409 WORKSPACES_LIMIT_EXCEEDED` とする。D1 repositoryでsentinel行を取得して超過を検出し、先頭1000件だけの成功応答へ切り詰めない。

## 管理責任者の移管（DEC-114）

`POST /api/workspaces/{workspaceId}/owner-transfer`は同一origin・JSON必須で、bodyは`{ "targetUserId": "UUID" }`の1項目だけを受け付ける。成功は`200 { "status": "ok" }`。認証済みのactive owner本人から、同一のactiveなstandard workspaceに所属するactive identity・active membershipのadmin/editor/viewerへだけ移管する。対象はowner、元ownerはadminになる。Personal Workspaceはcreated_byと本人ownerの境界を維持して拒否する。

| HTTP | code | 意味 |
|---|---|---|
| 400 | OWNER_TRANSFER_INPUT_INVALID | targetUserIdの欠落・非UUID・余分なfield |
| 403 | OWNER_TRANSFER_FORBIDDEN | 現在のactive owner本人でない、workspaceが不明・非active・別tenant（同一応答） |
| 409 | OWNER_TRANSFER_TARGET_INVALID | 非メンバー、別workspace、removed/invited、identity disabled、既存owner（同一応答） |
| 409 | OWNER_TRANSFER_SELF | 自己移管 |
| 409 | OWNER_TRANSFER_PERSONAL_WORKSPACE | Personal Workspace |
| 409 | OWNER_TRANSFER_CONFLICT | batch前の認可・対象変更、permit競合、直接変更件数0件 |
| 503 | OWNER_TRANSFER_UNAVAILABLE | storage障害・結果検証不能。下位例外は返さない |

認証失敗・service actor・disabled actor、origin、JSON形式、body上限は共通の401/403/400/413/415契約を使う。owner以外には対象・kindを照会した結果を返さず、owner確認後にPersonal→自己→対象の順で分類する。認証の資格情報優先順位は共通契約に従い、この専用endpointはD1のみを使用する。legacy Supabase RPCへfallbackしない。

permit発行、昇格、降格、`member.updated`監査（actor=元owner、target=新owner、固定metadata）、permit削除を1回のD1 batchで確定する。各DMLの直接変更件数をSQL内で検査し、途中失敗・0件は全体rollbackする。通常add/updateは引き続き`409 OWNER_TRANSFER_REQUIRED`で「管理責任者に移管」導線を案内する。メール送信は行わない。

UIはactive ownerに自分以外のactive非ownerメンバーへのボタンを表示する。対象と自身のadmin降格をconfirmで明示し、保存中は二重実行を防ぐ。成功後、409競合・503結果不明・通信失敗時は自動再送せず一覧を取得して役割を照合する。認証切替時の古い応答破棄・結果照合は既存メンバー変更契約を維持する。

## Manual API

manual detailはmanual、表示対象revision、active steps、active identity/workspace/member roleを1つのD1 `SELECT`（JSON1 aggregationを含む）で取得し、同一snapshotの値だけをDTOへ組み立てる。別queryの結果を合成しない。

manual、revision、stepの既存HTTP URLと日本語UIエラー契約は可能な限り維持する。Postgres SECURITY DEFINER RPCは、単一の条件付きSQL、`D1Database.batch()`、schema constraint/triggerを組み合わせたD1対応のatomic operationと用途別repository methodへ置換する。interactive transaction APIの存在を前提にしない。

- C sliceのcreateはguest claim finalizeだけで、単独manual create／draft create endpointは公開しない。manual list/detailは認証済みworkspace所属へ限定する。
- update: workspace、role、draft state、期待version、全step内容を同じ`PATCH /api/workspaces/{workspaceId}/manuals/{manualId}/draft`のatomic operationで照合する。入力は`title`、`description`、`steps`、`expectedUpdatedAt`の固定DTOで、step配列の順序をpositionとし、既存stepは`id`、新規stepはid省略、`assetId`は同じworkspaceのmanual imageだけを許可する。競合は409で入力値を保持する。
- updateのD1 batchは各DML直後の`SELECT changes()`で直接変更件数を照合する。trigger副作用を含む`meta.changes`をCAS成功判定へ使わず、保存成功を誤って409へ写像しない。
- publish: manual pointerと期待draft IDを再照合し、公開版を不変化
- next draft: 期待published IDから複製
- archive: 期待manual versionを照合し、内容を保持して非破壊化
- step mutation: draft lock、200件上限、position、URL、body上限を維持し、個別step操作ではなくdraft PATCHへ集約する。detail responseの各stepは、asset参照がある場合だけ認可済み同originの`assetUrl`（`/api/workspaces/{workspaceId}/assets/{assetId}`）を返す。
- step URLは空値を`null`として扱い、HTTP/HTTPSだけを許可する。userinfo、空白・制御文字、backslash、壊れたauthority、範囲外port、`xn--` punycode hostnameを拒否する。Workerは入力を拒否する前にWHATWG `URL`で検証し、`toString()`のASCII正規形（空port・先行ゼロport・標準port、query/fragment encodingを含む）を保存する。入力と正規化後のURLはそれぞれ2048 code point以内、正規化後のserialized budgetも2048以内とし、WorkerとD1 direct RPCの境界を一致させる。

結果不明時の自動再送禁止、古い応答破棄、同一origin、JSON body上限、response上限は維持する。

## CSRF / browser state

- 通常のブラウザ状態変更APIは同一originを必須にする。Stripe/Discordの2 exact callback pathはserver-to-server例外とし、`Origin`をcredentialや認証根拠にせずprovider署名を正とする。
- Access cookieがあることだけをCSRF対策にしない。
- Cookieや認証状態が変化した場合、進行中の旧session応答をUIへ反映しない。
- 状態変更の認証世代が変わった場合は再送しない。
- workspace選択は表示上のhintであり、認可根拠にしない。

## Negative contract

各protected APIで次を検証する。

- JWTなし・不正・期限切れ
- issuer/audience不一致
- service-token JWT、空の `sub`、`common_name` を人間userへ誤写像しない
- 空の `sub` だけ、`sub` 不在、`common_name` だけ、非空 `sub` と `common_name` 併存の曖昧なactorを全routeで拒否する
- nbfなしservice-token JWTをmachine routeでは受理し、人間向け業務APIでは403にする。存在する `nbf` が未来なら拒否する
- application identityなし・disabled
- 未所属・停止member
- viewer mutation
- 別workspaceとresource ID差し替え
- owner喪失
- version競合
- D1 timeout、途中失敗、response破損
- 重複送信と結果不明（draft PATCHは`expectedUpdatedAt`と返却`contentVersion`をGETで照合してから再開する）
- claim finalizeの結果不明時は`GET /api/onboarding/claims/{claimIntentId}?operationId=...`で同一actorの`pending`、`expired`、`completed`を照会でき、completedでは同じ`manualId`を返す。queryの余分な項目、actor／workspace／operationの不一致は拒否する。

## Migration gate

Supabase runtime呼出しを削除する前に、新経路が対応する正常系・異常系・競合・途中失敗テストを満たすことを同一headで確認する。C sliceではAccess/D1/R2のmanual list/detail、guest claim、draft PATCHを有効化し、未実装のpublish/archive/share/PDFは個別契約のまま停止する。M4のD1 schema、atomic rollback、認可negative test、API/E2Eが同一headで成功した後だけ再開する。新経路が未完成の間、productionや外部ユーザーへ公開しない。

Capture/mobile-preview routeはmanual migrationとは別契約で、Access modeでも `503 BROWSER_EGRESS_NOT_VERIFIED` を返す。検証済みegressが有効になるまでSupabase fallbackやBrowser Run通信を行わない。

### M3 review boundary update (2026-09-08)

- Access modeの`POST /api/auth/logout`はAccess JWTの検証だけで完了し、D1のapplication identity解決には依存しない。
- Access modeの`GET /api/session`は`members.status: "migration"`も返し、メンバー管理UIをmember APIの移行完了まで無効化する。
- capture/mobile-previewはAccess modeでも、Access JWT、D1 application identity、same-origin、workspace roleの認可確認を先に行う。認証済みowner/admin/editorに限り`503 BROWSER_EGRESS_NOT_VERIFIED`を返し、未認証・権限外の要求は認証・認可エラーを返す。legacy sessionへfallbackしない。

### Issue #283 D1 member route and product shell update (2026-10-04)

- D1 application routeの`GET/POST /api/workspaces/{workspaceId}/members`と`PATCH /api/workspaces/{workspaceId}/members/{userId}`は、Access／product actorを同じD1 workspace repositoryへ渡す。workspace固定query、active identity、membership、owner/admin mutation境界をWorkerとD1 constraintで再確認し、旧Supabase member handlerへfallbackしない。
- メンバーの追加では権限に初期値を置かず、管理者を選んだ場合は追加前に確認する。同じ本人・認証方式・所属先と追加権限が変わらなければ、形式エラーを訂正する間は選んだ権限を表示と送信の両方で維持する。送信を始めるときは入力したコードと選択を外す。権限がなくなった場合、切替・移行・無効化時には入力を引き継がない。
- 担当者の利用停止や権限変更だけでは、発行済みのリンクを明示停止したことにならない。期限内に権限が戻る場合を考慮して、不要なリンクを停止し結果を照合してから交代する。保存先を選び、配布リンクの管理で発行時の題名と控え番号を照合する。管理権限がなければ、発行者またはその保存先の管理者へ依頼する。移管可能な領域で管理責任者を移管した後も元の管理責任者は管理者として残る。利用停止は別の操作。
- [配布リンクの検索](api-contracts.md) は製品／Accessの認証後、選択した保存先・本人・有効な所属と役割をD1上で照合する。権限がなくなった場合は検索結果を残さない。確認の取消では停止を送信せず、タブ復帰後の照会で未停止の別番号を自動停止しない。個人領域の原稿一覧にチームの原稿を混ぜない。
- `GET /api/session`の`members.status`はmember APIが有効なD1 routeでは`"ready"`を返す。外部または別workspaceの一覧は同一の`404 WORKSPACE_MEMBERS_NOT_FOUND`へ分類し、権限外のmutationは`403 ACCESS_FORBIDDEN`とする。通常メンバーAPIのownerロール付与・変更は拒否し、移管はDEC-114の専用APIに限定する。
- 製品ログインのroot shellは製品／Access sessionでメールが返らない場合に架空のメールや個人情報を補わず「アカウント」と表示する。手順書リンクはD1 canonical `/manuals`へ遷移し、旧rootのSupabase作成入口やmanual POST 405を呼ばない。product logout後もprovider設定に応じた製品ログイン導線を維持し、password formへ戻さない。

製品OAuth callback応答（成功302、JSON／HTML失敗）は参照元送信を抑止するReferrer-Policy: no-referrerを付ける。製品認証のD1 transaction開始・読取・消費、session失効のストレージ例外は503／AUTH_STORAGE_UNAVAILABLEに分類し、秘密値を返さない。消費CASの更新0件は409／AUTH_TRANSACTION_REPLAYEDとして区別する。

PR #287（2026-11-08）: 成功302のLocationはcanonical originの `/?auth=complete&return=...` とし、`return`には検証済みtransactionの固定許可pathだけを渡す。完了先rootのHTMLもno-store／no-referrerと既存CSPを維持し、元操作への参照元送信を抑止する。rootのAPP_JSは既存認証Web Lock内で認証世代nonceを更新し、BroadcastChannel通知後に元pathへ置換遷移する。通常の `/api/session` 応答契約は変えず、再取得で通知を反復しない。完了マーカーや戻り先にtoken・主体を含めず、これらを認可に使用しない。lock／nonce保存不能時は通知を試みてログイン案内に留まり、claim／outputを開始しない。失敗callbackは従来のJSON／HTML・cookie保持・安全な再試行先を維持し、この成功経路へ移さない。
