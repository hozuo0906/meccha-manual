# 決定ログ

Status: Accepted

### DEC-091: Product auth first-party session foundation

- Date: 2026-10-03 / Issue #283 / ADR-0041
- Decision: GoogleとSIWCを同じfirst-party session境界へ接続し、既存`identities(issuer, subject)`とD1 Personal Workspace bootstrapを再利用する。`auth_sessions`と`oauth_transactions`はhash・期限・一回消費だけを保存し、Access service token／healthを製品cookieから分離する。Googleはverified email、SIWCはconfidential `client_secret_basic`とclient ID scoped subjectを使う。メール確認、明示的link、SIWC商用client登録・plan usage、remote migrationとsecret bindingは次unitとする。
- Evidence: `apps/worker/src/product-auth.ts`, `migrations/0008_product_auth_sessions.sql`, `tests/product-auth.test.mjs`

### DEC-094: Product auth bootstrap refusal and storage failure mapping

- Date: 2026-10-03 / Issue #283
- Decision: Product auth callback maps a disabled identity to `403 AUTH_IDENTITY_FORBIDDEN` and a suspended or deleted Personal Workspace to `403 AUTH_WORKSPACE_UNAVAILABLE`, both without issuing a session. D1 session-read and bootstrap storage failures map to `503 AUTH_STORAGE_UNAVAILABLE` with a Japanese retry instruction. `workspace.created` is emitted only when the Personal Workspace row is created and has no prior creation audit.
- Reason: Preserve fail-closed identity and workspace boundaries while giving callback and logout callers an actionable response, and keep provisioning audit logs idempotent across re-login.
- Evidence: `apps/worker/src/product-auth.ts`, `apps/worker/src/infra/d1/onboarding-repository.ts`, `tests/product-auth.test.mjs`

### DEC-096: Product auth callback referrer and storage failure boundaries

- Date: 2026-10-04 / Issue #283 / PR #284
- Decision: Product auth success redirects and callback JSON/HTML errors send `Referrer-Policy: no-referrer`. OAuth transaction and session storage `prepare`/`bind`/`run` failures map to `503 AUTH_STORAGE_UNAVAILABLE` without issuing a redirect or session; validation and replay responses remain unchanged.
- Reason: Prevent callback `code`/`state` values from entering a later same-origin `Referer` header and keep transient D1 failures retryable without leaking implementation errors.
- Evidence: `apps/worker/src/index.ts`, `apps/worker/src/product-auth.ts`, `tests/product-auth.test.mjs`, `tests/product-auth-browser.test.mjs`, `tests/office-auth-runtime-browser.test.mjs`

### DEC-097: 製品認証limiterとconsume済みcallback戻り境界

- Date: 2026-10-04 / Issue #283 / PR #284 / Codex Review 5401676113
- Decision: 製品認証開始ではlimiter結果が明示的に`success: false`の場合だけ`429 AUTH_RATE_LIMITED`へ分類する。binding欠落、limiter例外、不正または不明な結果は、OAuth transactionを作成する前に再試行可能な`503 AUTH_RATE_LIMIT_UNAVAILABLE`へ分類する。transactionを検証してconsumeした後のnonce binding失敗などcallbackエラーは、再検証済みの固定`return_path`だけを引き継ぎ、不正または外部の保存pathは破棄して表示・redirectしない。
- Reason: quota拒否とlimiter利用不能を区別し、consume済みtransactionのreplay保護を維持しながら、改変されたtransaction dataを信頼せずOffice／onboardingの再試行contextを保持するため。
- Evidence: `apps/worker/src/product-auth.ts`、`tests/product-auth.test.mjs`、`docs/05-api/api-contracts.md`

### DEC-099: 製品provider設定時の業務route認証境界

- Date: 2026-10-04 / Issue #283
- Decision: `cloud-manual-router.ts` と `share-link-router.ts` は、製品sessionが解決できず製品cookieも存在しない場合、製品provider設定済みかつAccess assertionなしならAccess検証へfallbackせず`401 SESSION_REQUIRED`を返す。自然期限切れでブラウザからcookieが消えた場合も同じ境界とする。Access assertionがある場合は従来どおりJWT、service主体、identity、D1の検証へ進める。不正・失効した製品cookieは引き続きAccessへfallbackしない。
- Reason: 製品ログインの期限切れをAccess設定不足の`503 ACCESS_CONFIG_UNAVAILABLE`へ誤分類せず、製品ログインを再開できる状態へ戻しながら、明示されたAccess認証と業務のtenant・service主体境界を維持するため。
- Evidence: `apps/worker/src/cloud-manual-router.ts`、`apps/worker/src/share-link-router.ts`、`tests/cloud-manual-c.test.mjs`、`tests/share-link-backend.test.mjs`、`docs/05-api/api-contracts.md`

### DEC-100: 製品provider設定時の業務route dispatchとD1欠落境界

- Date: 2026-10-04 / Issue #283 / PR #284 / Codex Review 5402031810
- Decision: 製品providerが設定されたmanual／share業務routeは、D1 bindingの有無から独立してdispatchする。D1が欠落した場合はmanual helperの`503 D1_UNAVAILABLE`、share helperの`503 SHARE_MIGRATION_IN_PROGRESS`へ到達させ、製品cookieの期限切れ401へ誤分類しない。request credentialの優先順、legacy password cookieのSupabase route、Accessのservice／machine／tenant境界は維持する。
- Reason: provider設定済みの製品専用環境でDB bindingが一時的または移行中に欠落しても、業務APIを404へ変換せず、既存helperが定義したstorage障害として利用者へ返すため。認証方式の選択をDB availabilityに結び付けないことで、legacy／Accessの既存境界も変えない。
- Evidence: `apps/worker/src/index.ts`、`apps/worker/src/product-auth.ts`、`tests/product-auth.test.mjs`、`docs/05-api/api-contracts.md`

### DEC-101: 製品認証providerの上流障害とtoken／JWKSエラー分類

- 日付: 2026-10-04 / Issue #283 / PR #284 / Codex Review 5402139079
- 決定: Google／SIWCのtokenまたはJWKS endpointのHTTP `429`／`5xx`、接続失敗、timeoutは再試行可能な`503 AUTH_PROVIDER_UNAVAILABLE`として保持する。実際のcode拒否など4xxだけを`401 AUTH_CODE_INVALID`へ写像する。JWTのissuer／audience／署名などの検証失敗は`401 AUTH_IDENTITY_INVALID`とし、transactionとJWTのnonce不一致など既存のnonce境界は既存の拒否分類を維持する。bounded provider fetchで既に分類した`ProductAuthError`（timeout、上流障害、応答上限超過を含む）は保持する。検証済み固定`return_path`、transactionの一度限りconsume境界、秘密値非露出は変更しない。
- 理由: providerの可用性障害やJWKSの通信／サイズ障害を利用者のcodeまたはidentity拒否へ変換せず、callbackの安全なonboarding／Office再試行先と障害分類を維持するため。
- 根拠: `apps/worker/src/product-auth.ts`、`tests/product-auth.test.mjs`、`docs/05-api/api-contracts.md`

### DEC-095: Product auth route and callback return boundaries

- Date: 2026-10-03 / Issue #283 / PR #284
- Decision: Product route selection follows the request credential: a valid legacy password cookie remains on the Supabase route while a product cookie selects D1 and is never allowed to fall back to password or Access after validation failure. Google accepts only the documented canonical HTTPS issuer and exact legacy bare issuer, storing the canonical HTTPS issuer with the same `sub`. After a state, verifier, nonce, and transaction return path are verified, browser callback failures keep their Japanese error status/message and expose a link to that fixed same-origin path so onboarding and Office handoff sessionStorage survives cancel and retry; invalid or untrusted transactions use the generic Japanese error page instead. Unexpected D1 failures use a safe retryable 503 while retaining the verified return link.
- Reason: Prevent a configured provider from hijacking legacy password sessions, avoid issuer-based duplicate identities, and preserve the user's selected Office format across a provider cancel or retry without introducing an open redirect.
- Evidence: `apps/worker/src/index.ts`, `apps/worker/src/product-auth.ts`, `tests/product-auth.test.mjs`, `tests/office-auth-runtime-browser.test.mjs`, `docs/05-api/api-contracts.md`

| ID | 日付 | 決定 | 理由 |
|---|---|---|---|
| DEC-093 | 2026-10-01 | 初回Access復帰でfragment再付与後の旧document由来の遅着`hashchange`は、`event.newURL`のfragmentと現在の`location.hash`が一致しない場合に無視する。現在のfragmentと一致するhash-only遷移は従来どおりCTAを無効化して再読込し、遷移先を再検証する | `history.replaceState`後の遅着イベントがhashless画面を再読込すると、初回復帰のbootstrapではなくresume経路が選択され、保存操作が失敗し得るため。stale eventの副作用を0回にし、通常のfragment遷移の安全境界を維持する |
| DEC-090 | 2026-10-01 | DEC-091の通常Web経路は、hashlessなページ遷移だけでは`handoff.access-return`を送らず、同じtabの`sessionStorage` handoffを表示した画面で利用者が「保存を再開する」または「保存状況を確認する」を押した場合だけ、既存のsender／handoff／ready／identity／TTL検証を通してfragment再付与を要求する。初回AccessでJSが実行されないDEC-092のpayloadなしcontent script経路は自動復帰を維持する | `performance.navigation`の`navigate`だけをAccess復帰の証明にすると、同一originの通常navigationを認証後returnと誤認して同tabへfragmentを再付与するため。Webの明示意図を復帰の入口に限定し、通常navigationの自動復帰0回、期限切れ通常handoffのwrite拒否、結果回収identityのGET専用、local原本保持を維持する |
| DEC-091 | 2026-10-01 | Access認証後のhandoff復帰はURL監視に依存せず、同一originのWeb画面からの`handoff.access-return` external messageを、senderのtop-level frame・tab ID、handoff ID・launch ID・拡張ID・operation identity・action・draft fingerprint・元のexpiresAt・既存ready recordで再検証する。通常handoffは元の期限内、`finalize-pending`／`completion-pending`はGET専用の結果回収identityがある場合だけ、同じfragmentを最大3回まで再付与する。本文、画像、credential、共有token、Access URL観測権限は追加しない | Access redirectでfragmentが失われても、最小権限のまま認証後のWeb画面から対象tabを証明できるため。通常の期限切れ書き込みと別tab・通常fragment除去・完了済みhandoffの誤復帰を拒否する |
| DEC-092 | 2026-10-01 | DEC-091の初回Access復帰に限り、固定staging originの`/onboarding/continue`へ完全一致するMV3 content scriptと同originだけのhost permissionを追加する。hashlessかつ初回`navigate`のcontent scriptは識別子を送らず、service workerがsenderのtab IDに束縛された`pageReadyAt`未確認のready recordを一意照合し、保存済みmetadataから同じfragmentを最大3回まで再付与する。DEC-091の「host permissionを追加しない」はこの初回経路の範囲で失効する | Accessが初回URLを302して`ONBOARDING_JS`を一度も実行させず、hashlessで同originへ戻す場合でも、Webへhandoff capabilityやextension IDをquery／fragmentで追加露出せず同じintentを回復するため。staging以外のorigin、Access URL、tabs permission、本文・画像・credential・tokenは追加しない |
| DEC-075 | 2026-09-20 | B登録UIのhandoff metadataは同一タブの`sessionStorage`にhandoffごとの履歴として保持し、`handoffId`ごとに一意な`operationId`を再利用する。metadataは作成から15分で、期限切れtombstoneの保存に成功した場合に限り`expired`へ遷移し、期限切れの同じIDを再開・再送せず、拡張機能で新しいhandoffを発行してやり直す | A-B-Aのタブ内遷移で別handoffの操作を混同せず、期限切れ・結果不明の再送で新しいoperationを発行しない。本文・画像・下書きはsessionStorageへ移さず、正式origin／Accessが未準備の場合は登録操作を無効化して準備中を表示する。tombstoneの保存に失敗した現在ページはfail closedとし、再読込後の失効状態の耐久性は保証しない。hash-onlyのfragment遷移はCTAを即時無効化して再読込し、遷移先を再検証する。 |
| DEC-076 | 2026-09-20 | B owner pilotのruntimeは既存legacy `wrangler.jsonc`から分離した`wrangler.onboarding.jsonc`を使い、`apps/worker/src/index.ts`、環境別の完全一致`APP_ENV`／`APP_BASE_URL`、staging専用D1、10回／60秒のrate-limit bindingを固定する。productionのD1 ID、Access audience、rate-limit namespaceが未確定の間はplaceholderでfail closedにする | legacy Supabase／Discord runtimeへ影響させず、stagingの限定検証だけを可能にする。host反映やwildcardによるWeb UI有効化を拒否し、production資源作成・migration・deployやCの実装をこの準備で承認しない。 |
| DEC-077 | 2026-09-21 | owner限定staging配布版のChrome拡張は、`https://meccha-manual-staging.meccha-iiyatsu.com`だけを登録UI handoff先として固定し、production、preview、localhost、userinfo、port、path、query付きoriginを拒否する。configとhandoffは同じ固定値を参照し、配布版のmanifest versionは`0.1.1`とする | staging B登録UIへ接続できる reviewable な配布導線を用意しつつ、production公開や任意originへの接続を防ぐ。本文・画像・credentialは拡張から送信せず、Cの保存・claimは有効化しない。 |
| DEC-074 | 2026-09-20 | bootstrapの`created_identity=1`はidentity作成時刻と一致するoperationに限定し、identityごとに一意化 | `onboarding_bootstrap_operations`のD1 trigger／partial unique indexで、直接挿入・偽signup・並行再送の境界を検査する。既存identityの作成時刻を知るDB writerによる歴史的挿入までをこの境界だけで証明しない。 |
| DEC-001 | 2026-07-31 | リポジトリ名は `meccha-manual` | ユーザー指定 |
| DEC-002 | 2026-07-31 | 対象は日本人オフィスワーカー | ユーザー指定 |
| DEC-003 | 2026-07-31 | Supabaseを使う（DEC-064でSuperseded） | 当時のユーザー指定。移行前の判断記録として保持 |
| DEC-004 | 2026-07-31 | Cloudflareを使う | ユーザー指定。Workers/Browser Run/R2を使える |
| DEC-005 | 2026-07-31 | Chrome拡張を第一方式にしない | システム内ブラウザ方式を核にする |
| DEC-006 | 2026-07-31 | AI APIは初期OFF | 従量課金と機密情報送信リスクを避ける |
| DEC-007 | 2026-07-31 | 共有リンクはデフォルトOFF | 情報漏えいリスクを下げる |
| DEC-008 | 2026-07-31 | 個人利用ではなくワークスペース所属を前提にする | 課金、権限、監査を一貫させる |
| DEC-009 | 2026-07-31 | 設計は全部入り、開発は段階的に進める | 品質ゲートを通しながら進める |
| DEC-010 | 2026-07-31 | ロゴは「め」+ 紙 + 手順番号の方向で暫定制作 | ユーザー要望とUIUX提案 |
| DEC-011 | 2026-08-02 | stagingとproductionを分離し、production反映はstaging合格後の明示承認にする | 本番データ、secret、migration、Browser Run費用を分離して事故を防ぐ |
| DEC-012 | 2026-08-02 | Discord Webhookは開発報告の片方向通知に使い、指示受付はBot/Issue bridgeとして別設計にする | WebhookだけではDiscordから指示を受信できないため |
| DEC-013 | 2026-08-02 | ファイル本体はCloudflare R2を第一候補にする | 操作記録スクショが増えやすく、R2の容量/egress条件が向いている |
| DEC-014 | 2026-08-02 | Stripeは月額3,300円税込みのProプラン想定にするが、Webhook実装まで外部設定は後回し | アプリ側 `/v1/webhooks/stripe` が未実装のため |
| DEC-015 | 2026-08-02 | `SUPABASE_SERVICE_ROLE_KEY`、DB password、JWT Secretはまだ登録しない | 不要な強権secretを早期に持たないため |
| DEC-016 | 2026-08-02 | Discordからの指示はCloudflare Workerで受け、GitHub Issueへ変換する | Discord単独承認を避け、PR/Issueの監査可能な流れへ乗せるため |
| DEC-017 | 2026-08-02 | feature/fix/review/chore/phase branch push時にPRを自動作成する | AI駆動開発でユーザーに毎回PR作成作業を戻さないため |
| DEC-018 | 2026-08-02 | Discord通知は日本語とCodex所感を基本にする | ユーザーがDiscordだけで状況と次アクションを判断できるようにするため |
| DEC-019 | 2026-08-02 | Discord Interactionは署名検証後にdeferred responseを先に返し、許可確認、重複確認、Issue作成、followup更新をbackgroundで処理する | Discordの3秒応答制限で「アプリケーションが応答しませんでした」になることを防ぐため |
| DEC-020 | 2026-08-02 | Wrangler deployでDashboard runtime variablesを消さないため `keep_vars` と必須secret宣言を使う | GitHub merge後の自動deployでDiscord runtime設定が消えることを防ぐため |
| DEC-021 | 2026-08-02 | Discord buttonから直接PR mergeは行わず、まずはPR閲覧、レビュー依頼、修正依頼、マージ依頼の記録までにする。通常の実装・PR・mergeに一律のowner承認を求める一般承認部分だけはDEC-067で部分的にSupersededとし、商用リリース前は親セッションの実SHA・依存順・品質ゲート確認、商用リリース後は外部反映ごとのユーザー事前承認に従う | GitHub checks、監査ログ、branch protectionを正本にし、Discordボタンからの直接merge禁止と既存の別承認境界を維持するため。owner承認を含む旧条件は2026-08-02時点の記録として保持し、一般承認部分の更新日と根拠をDEC-067に記録する |
| DEC-022 | 2026-08-02 | PRごとにサブエージェント品質loopを通す | 実装、UIUX、テスト、辛口レビュー、リファクタリングレビュー、ドキュメント記録の判断を分離するため |
| DEC-023 | 2026-08-02 | R2 bucket作成前にbucket名、binding名、object key、公開禁止方針を固定する | 存在しないR2 bindingによるdeploy失敗とファイル公開事故を防ぐため |
| DEC-024 | 2026-08-02 | Phase 1本番開発へ入る前に着手前ゲートとユーザー承認を必須にする | 認証、RLS、ワークスペース境界のP0リスクと無承認着手を防ぐため |
| DEC-025 | 2026-08-02 | PCの電源に依存しない作業はCodex Cloud、Codex web、GitHub Codespacesで行う | ローカルCodex DesktopだけではPC電源OFF中に新しいコード編集を継続できないため |
| DEC-026 | 2026-08-02 | ワークスペースとメンバーの識別子・作成監査項目を更新不可とし、認証用RPCの実行権限を`authenticated`へ限定する | owner/admin更新権限を利用したテナント境界やowner対象の差し替えと、匿名ロールへの不要な関数公開を防ぐため |
| DEC-027 | 2026-08-02 | Issue作成時はGitHub Actionsで即時トリアージし、`approved-for-codex` ラベル付きIssueだけ `CODEX_ACCESS_TOKEN` でCodex自動実装する | 15分ポーリングの無駄を減らし、OpenAI API従量課金ではなくCodex/ChatGPT利用枠でクラウド実装を進めるため |
| DEC-028 | 2026-08-02 | R2 bucket名を用途ごとの `meccha-manual-*-staging` / `meccha-manual-*-prod` に固定し、同じbinding名で環境を分離する（[ADR-0018](../03-architecture/adrs/ADR-0018-r2-bucket-binding-contract.md)） | Workerコードを環境共通にしつつ、誤った環境のobjectを参照しないため |
| DEC-029 | 2026-08-02 | 正式運用では`main`マージをproduction候補の確定とし、production deployは自動開始しない。prelaunch暫定例外はDEC-035を正とする | マージと本番反映の承認を分離し、環境取り違えを防ぐため |
| DEC-030 | 2026-08-02 | 初期課金は無料、`BILLING_FEATURE_ENABLED=false` とし、Pro候補は月額3,300円税込みにする（[ADR-0022](../03-architecture/adrs/ADR-0022-free-first-stripe-billing.md)） | 外部課金設定より先にWebhook、entitlement、席数の安全境界を整えるため |
| DEC-031 | 2026-08-02 | migrationのPhase固有静的検査と共通安全検査を分け、production適用を別承認にする | 既存検査との重複を避けながら、破壊的構文と誤適用を早期に止めるため |
| DEC-032 | 2026-08-02 | Browser Run sessionはDurable Objectが直列管理し、Live View短命化、全redirect SSRF再検査、入力値非保存、終了時破棄を必須にする。DNS再解決だけでは完了とせず、application bytes送信前の実接続拘束をWebRTC/WebTransportを含む全通信種別へ適用する。1経路でも実現不能なら任意URL・承認済みhost・mobile previewを含む全Browser Run起動とnavigateをfail closedにする。検証済みflagをtrueからfalseへ戻す緊急停止では、新規拒否に先立ちegress kill switchで既存Browserの全通信を即時遮断し、Live Viewを失効して再発行を拒否し、全Durable Objectへ終了commandを送って全sessionのclose完了まで再試行・監査する | セッション残留、DNS rebindingによる内部ネットワーク到達、機密入力保存をP0として防ぐため |
| DEC-033 | 2026-08-02 | R2 Storageはdomain portとinfra adapterを分離し、manual/step識別子はサーバー側metadataに限定してR2 custom metadataへ複製しない | Cloudflare SDK型の侵入と、R2 metadataへの不要な識別情報・任意入力の保存を防ぐため |
| DEC-034 | 2026-08-02 | staging/productionでGitHub Environment、Worker、Supabase、R2、Stripe、Discord設定を分離し、現在のSupabase projectは暫定dev/stagingとして扱う | production資源を作成する前に接続先とデータ境界を固定し、環境取り違えを防ぐため |
| DEC-035 | 2026-08-02 | 正式運用ではstaging/production候補SHAを証跡で結び、productionは手動dispatchとGitHub Environment `production` required reviewersを必須にする。外部ユーザー/実データがないprelaunch期間だけはowner判断で`main`の暫定Worker自動deployを許可し、最初の登録・本番公開前に必ず解除する | 開発初期の速度と、公開後の無承認deploy防止を段階で両立するため |
| DEC-036 | 2026-08-02 | 既存accountの`tattoo-studio-crm.workers.dev`配下は当面の技術的サブドメインとし、独自ドメイン切替は別承認にする | 技術URLを恒久的な公開URLと誤認せず、route変更をproduction deployから分離するため |
| DEC-037 | 2026-08-07 | 料金体系を都度払い550円、パーソナル月額3,300円、チーム月額9,900円とする。申込方式のPayment Links部分はDEC-038でSuperseded（[ADR-0023](../03-architecture/adrs/ADR-0023-pricing-and-stripe-link.md)） | 単発利用、個人継続利用、チーム利用を分け、Browser Run・Storage・席数の原価を上限で制御するため |
| DEC-038 | 2026-08-08 | entitlement付与に固定Payment Linkを使わず、購入試行ごとの30分有効なCheckout SessionとStripe Linkを使う（[ADR-0023](../03-architecture/adrs/ADR-0023-pricing-and-stripe-link.md)） | 再利用可能URLとアプリ側intent期限のずれで、支払いだけ成立して権利が付かない状態を防ぐため |
| DEC-039 | 2026-08-09 | 最新SHAのCodex合格証跡として正式review、依頼後の👍、bot・時刻・Reviewed commitを照合した重大問題なしコメントを受理し、コメント形式では`/quality-gate`を明示実行する | Codexの応答形式差で合格済みPRが停止することを防ぎつつ、古いSHAや第三者コメントの流用を防ぐため |
| DEC-040 | 2026-08-08 | WorkerログアウトはCookie削除だけでなくSupabase Authの現在セッションを失効し、401と接続・上流障害をUIで区別する。複数タブの認証変更は通知して進行中応答を無効化し、workspace作成後は現在sessionを再取得して作成主体と照合する（[ADR-0010](../03-architecture/adrs/ADR-0010-worker-cookie-auth-harness.md)） | refresh tokenの残存、障害をログアウトと誤表示する不整合、別タブや応答順序による異なるユーザー・古いworkspace一覧の混入を防ぐため |
| DEC-041 | 2026-08-09 | `www.meccha-iiyatsu.com`はブランド/LP専用Static Assets Worker、`meccha-manual.meccha-iiyatsu.com`は認証付きアプリWorkerとして分離し、Cookie・deploy・障害範囲を共有しない（[ADR-0024](../03-architecture/adrs/ADR-0024-domain-and-publication-boundary.md)） | 今後のアプリ追加を同じURL規則で拡張し、LPのサブパス要件が認証アプリのroutingとCookie境界へ影響しないようにするため |
| DEC-042 | 2026-08-09 | refresh token交換を同一originの専用POSTへ分離し、login/logout/refreshを同じWeb Lockで直列化する（[ADR-0010](../03-architecture/adrs/ADR-0010-worker-cookie-auth-harness.md)） | 古いrefresh応答による別ユーザーCookieへの巻き戻りと、refresh後の業務API途中失敗による回転済みtoken喪失を防ぐため |
| DEC-043 | 2026-08-10 | 現在workspaceはuser IDと最新active所属で検証したタブ内選択として保持し、認可根拠にしない。同一ユーザーの再ログインでは選択と結果不明ロックを維持する。作成RPCまたはブラウザまでの応答消失・不正成功応答は確定失敗とせず、競合する一覧更新より結果不明ロックを優先して一覧確認を案内する。一覧が保留中POSTと同じslugを先に確認した場合は、その操作を確認済みとして遅延応答による再ロックを防ぐ（[ADR-0010](../03-architecture/adrs/ADR-0010-worker-cookie-auth-harness.md)） | 共有ブラウザでの別ユーザー選択持越しと、作成済みworkspaceの重複再作成を防ぐため |
| DEC-044 | 2026-08-10 | workspace名はECMAScript相当のtrim後にUnicode code pointで1〜64文字とし、slugとともにDB制約と`create_workspace` RPCでも強制する。forward migrationは既存名を制約検証前に正規化・補正する。所属一覧は固定field・正確な総数・最大1000件で取得する。session並行取得では5秒timeoutを設け、片方の401を他方の失敗より優先する。上流4xxは既知の入力不正・競合だけを400へ写像し、予期しない4xxはサービス障害として区別する（[ADR-0010](../03-architecture/adrs/ADR-0010-worker-cookie-auth-harness.md)） | 直RPCによる入力契約迂回と自己アカウントDoS、不完全・無上限な応答buffer、更新可能な期限切れの誤分類・無期限待機、設定障害の入力不正表示を防ぐため |
| DEC-045 | 2026-08-10 | Phase 1のメンバー追加は招待メールを送らず、メール確認済みの登録済みユーザーをメールアドレスで直接追加する。owner/adminだけがadmin/editor/viewerの追加・変更・停止を行い、owner付与・移管・停止・削除は専用移管フローがAcceptedになるまでAPIとDBで拒否する。メンバー一覧は明示操作時に最大1000件取得する | 未決の招待・メール送信境界を実装せずFR-003を成立させ、アカウント列挙、テナント越境、last-owner喪失を防ぐため |
| DEC-046 | 2026-08-11 | メンバーのadmin昇格と利用停止は対象者・影響を示す確認操作を必須とし、自己停止はUIで拒否する。保存中の認証変更は、同一ユーザーなら保留中処理の決着後に一覧を再照合し、別ユーザーなら旧状態を破棄する | 誤操作による権限昇格・利用不能と、別タブ認証変更で変更結果が不明なまま再操作されることを防ぐため |
| DEC-047 | 2026-08-11 | DEC-045のメール直接追加を廃止し、本人が発行する256 bit・10分有効・単回使用の参加コードへ置換する。発行者へBearerコードの影響と1対1共有を警告し、期限到達時は平文をDOM/stateから消去、再発行は失効確認を必須とする。発行中の認証変更は同一ユーザーなら遅延結果を確定し、別ユーザーなら平文を破棄する（[ADR-0025](../03-architecture/adrs/ADR-0025-consent-based-member-join-codes.md)） | アカウント存在判定と同意なしの強制所属、期限切れコードの誤共有、認証競合による平文越境を防ぎ、メール送信なしでも本人同意を検証するため |
| DEC-048 | 2026-08-11 | Phase 1共通シェルは反復ナビを飛ばす本文スキップ、日本語のページ内ナビ、現在のワークスペース、live region、可視フォーカス、44px操作領域、200%ズーム向け再配置を共通契約にする。本人権限はメンバー全件を暗黙取得せず、未確認状態を明示し、メンバー一覧の明示取得後に表示する。手順書と操作記録は提供開始まで操作不能な「準備中」とする | キーボード・拡大表示・支援技術の利用者が現在位置と処理状態を把握し、一覧の個人情報を必要前に取得せず、未提供機能を誤操作しないようにするため |

| DEC-049 | 2026-08-12 | 既存のIssue起点Codex runnerを維持し、Business OS専用の署名job runnerを別workflowとして並設する。Business OS runnerは`codex/*` branchとdraft PRまでを担当し、production deploy、rollback、DB migration、secret変更は既存のOwner承認工程へ引き渡す（[ADR-0026](../03-architecture/adrs/ADR-0026-business-os-cloud-runner.md)） | 既存運用を壊さず、repository・期限・予算・operation・書込pathをBusiness OSの承認単位で監査するため |
| DEC-050 | 2026-08-12 | Phase 1 readinessは最新Workers型のstrict typecheck、Wrangler bundle dry-run、重要な失敗条件のproduction code変異、fixture APIを使う実Chromium 4ロールE2Eを必須にする。外部Supabaseのmigration・資格情報・テストデータは使わず、動的RLS検証は承認対象のIssue #38へ分離する | 静的snippetだけの合格を防ぎつつ、外部環境を無承認で変更せずに認証・権限UI・アクセシビリティの実行可能性をPRごとに保証するため |
| DEC-051 | 2026-08-14 | 手順書一覧のSupabase応答上限は1000件かつ1 MiBとし、その他のSupabase JSON応答は512 KiBを維持する | title最大64 Unicode code pointがJSON制御文字として最大6 byteへ展開しても1000件一覧を取得可能にしつつ、一般応答の無制限buffer拡大を避けるため |
| DEC-052 | 2026-08-14 | 手順書詳細は200 active steps・8 MiB、draft description 10,000文字、step title 128文字、instruction 4,000文字、target 256文字、URL 2,048文字を上限とし、manual/revision/stepのwriteはSECURITY DEFINER RPCへ集約する | 201件目の件数異常判定を含め、DB有効な最大長文字列がJSON制御文字escapeで1 code pointあたり最大6 byteへ展開しても詳細APIが読める一方、bufferを8 MiBで打ち切り、複数tableの部分更新・Worker境界迂回も防ぐため |
| DEC-053 | 2026-08-14 | 手順書write body上限を64 KiBとし、step PATCHは取得時のupdatedAtをrevision lock内で照合する楽観的更新にする。使い捨てPostgreSQLでは同じupdatedAtの2更新を同時実行し、1件だけ成功することを必須検証とする | 10,000 Unicode code pointの日本語説明を正当に受理しつつ、同じ旧versionを基にした並行更新が互いの変更を黙って上書きすることを防ぐため |
| DEC-054 | 2026-08-17 | 長期AI開発のライブな現在地はGitHub Issue #70へ集約し、新しいセッションは `AGENTS.md` の正本優先順位に従ってIssue #70・対象Issue/PR・commit・CI・review threadを照合する。コードやCI等の実状態を正本へ昇格せず、正本との矛盾時は作業を停止して `open-questions.md` へ登録する | 会話上限や端末停止後もGitHubから安全に再開しつつ、実装逸脱を正本として固定化する事故を防ぐため |

DEC-014とDEC-030の単一Pro価格部分はDEC-037で更新する。課金機能を初期OFFにする安全境界は継続する。

## DEC-060: 手順書削除契約は非破壊アーカイブから開始する

- Status: Accepted
- Date: 2026-08-18
- Decision:
  - 現段階のFR-004削除導線は、`status = archived`と`archived_at`だけを更新する非破壊アーカイブとして提供する。
  - 表示中manualの`updatedAt`とrouteのworkspaceをmanual row lock内で照合し、owner/admin/editorだけが実行できる。
  - revision pointer、下書き、公開版、step、asset参照は保持し、同じtransactionで`manual.archived`を監査する。
  - 復元と物理削除はOQ-028を解決するまで実装・有効化しない。
- Reason: 完全削除の関連資源・猶予・復旧契約が未確定のため、一覧から除外する利用者目的を満たしつつ、不可逆なデータ損失と競合更新の隠蔽を防ぐため。
- Evidence: Worker/API、RPC権限・workspace・楽観lock・監査SQL、editor/viewer/結果不明Playwright。

## DEC-059: 公開と次draft作成は表示中revisionをDB lock内で照合する

- Status: Accepted
- Date: 2026-08-18
- Decision:
  - 公開APIは表示中draft revision ID、次draft作成APIは表示中published revision IDを必須入力とする。
  - RPCはmanual rowをlockして現在pointerと期待IDを照合し、公開対象の状態変更とpointer更新、または公開版からのmetadata・active steps複製とpointer更新を同一transactionで行う。
  - 期待IDを受け取らない旧公開・draft作成RPCは`authenticated`から実行できないようにする。
- Reason: 詳細取得後に別操作でpointerが切り替わっても、古い画面から意図しないrevisionを公開・複製しないため。
- Boundary: 公開URL、共有リンク、staging/production migration適用、production deployは含めない。

## DEC-058: draft metadataと作成UIを競合・遅延応答から保護する

- Status: Accepted
- Date: 2026-08-15
- Decision:
  - draft基本情報のPATCHは表示時の`updatedAt`を必須とし、manual rowとdraft rowのlock取得後に照合する。同じversionからの後続保存は409で拒否する。
  - 手順書作成の入力エラーではフォームDOMを維持し、説明等の未保存入力を破棄しない。
  - 作成成功後は一覧キャッシュを無効化し、一覧へ戻る時に再取得する。
  - 作成応答前に画面またはworkspaceが変わった場合、遅延応答で元workspaceの詳細へ遷移しない。
  - 作成結果不明は作成元workspace単位のメモリ状態として保持し、workspaceを往復しても元workspaceの再取得と重複作成防止案内を維持する。
  - 結果不明状態より前に開始した一覧取得は、後発の重複作成防止案内を上書きせず、新しい一覧取得で結果を再照合する。
  - 初回詳細取得中の権限失効・所属喪失も読込中のまま残さず、安全なエラー状態へ遷移して権限を再取得する。
  - 初回詳細取得中に一覧やworkspace画面へ移動済みでも、元workspaceの所属喪失が確定したら表示中の権限UIを安全側へ再描画して権限を再取得する。
  - Unicode code point上限超過時は入力直前の受理済み値へ戻し、途中入力によって既存末尾を削除しない。
  - 2026-09-05追記: 閲覧プレビューは詳細APIで取得した保存済みrevisionだけを表示し、下書きと公開版を区別する。開閉時は編集フォームDOMと元の`updatedAt`を保持し、未保存入力を失わない。開閉だけで保存・公開APIを呼ばず、手順書内容をbrowser storageへ保存しない。
- Evidence:
  - Worker/API/SQL/Playwrightの競合・入力保持・遅延応答・一覧再取得テスト。
  - 使い捨てPostgreSQLで同じdraft versionからの2並行更新を実行し、1件だけ成功することを確認する。
- Boundary:
  - staging/production migration適用とproduction deployは行わない。

## DEC-061: Browser Run実起動よりfail-closed基盤と非保存draft変換を先行する

- Status: Accepted
- Date: 2026-08-18
- Decision:
  - OQ-006のactual-peer P0検証が完了するまで、操作記録開始、Live View、navigate／reload、mobile previewは認証・workspace role確認後に`503 BROWSER_EGRESS_NOT_VERIFIED`で拒否する。
  - 現段階のWorkerへBrowser Run／Durable Object bindingや、環境変数だけで検証済み状態をtrueにする経路を追加しない。
  - repo-sideでは保存可能eventのallowlist正規化と、外部AIなしの決定的な日本語draft step生成を先行する。
  - 入力値、未知field、Cookie、Authorization、機密target labelを正規化eventとdraftへ複製しない。navigation URLはpathにも秘密値が埋め込まれ得るため、origin／path／query／fragmentを含むURL全体を保存しない。
- Reason:
  - #57の実Browser E2E完了条件を勝手に緩めず、SSRF P0境界を維持したまま独立検証できる操作記録コアを進めるため。
- Boundary:
  - #84をmergeしても#57はcloseしない。Browser Run実起動、Live View、Durable Object、DB永続化、R2、staging／production反映は後続とする。

## DEC-062: Browser Run session guardrailsをP0実証候補として隔離評価する

- Status: Proposed
- Date: 2026-08-19
- Decision:
  - Cloudflare公式APIの`guardrails.allowedDomains`はoutbound HTTP/S制限候補として隔離stagingで評価する。
  - 公式契約だけではWebSocket、Service Worker、download、WebTransport/QUIC、WebRTC ICE/STUN/TURN、DNS rebinding後のactual peer送信前拒否を保証したと扱わない。
  - Issue #86の全10経路が送信前拒否または起動時無効化を証明するまでOQ-006と製品側fail-closedを維持する。
- Reason:
  - hostname allowlistの存在と全通信のactual peer拘束は同義ではなく、未証明経路からのSSRFをP0として防ぐため。
- Boundary:
  - PR CIではBrowser Runを起動しない。live実証は隔離staging、明示確認、専用token、合成fixtureだけで行い、production・実顧客サイトへ接続しない。

## DEC-063: RLS用immutable previewをAccessで保護する

- Status: Accepted
- Date: 2026-08-30
- Decision:
  - Cloudflare Git integrationのnon-production branch buildは無効のまま維持する。
  - Cloudflare Git integrationのproduction branchは `main`、deploy commandは `npx wrangler versions upload` とし、push時もactive deploymentへ自動promoteしない。
  - `wrangler.jsonc` は `preview_urls: true` を明示し、Phase 1 RLS Live Gateも同じimmutable version upload経路を使う。
  - preview wildcardはCloudflare Accessでdeny-by-default保護し、Cloudflare account membersと`staging` Environmentのpreview専用service tokenだけを許可する。
  - 未認証health拒否、Access付きhealthのstaging境界一致、同一originへのRLS E2Eを順に検証し、redirect、別origin、HTTP、資格情報欠落はfail closedにする。
  - preview URL、Worker version ID、外部ID、テストデータ識別子、資格値、個人情報をログ、artifact、summary、Issue、PR、文書へ記録しない。
  - production trafficとactive deploymentは変更せず、Issue #92のbackend分離negative proofとmain merge holdは継続する。
  - 上記main merge holdのうちIssue #92由来のblanket部分は後続DEC-064で失効し、Access deny-by-default等のその他保護は維持する。
- Reason:
  - 公開previewを閉じたままではimmutable versionを必要とする正式RLS gateが成立しないため、non-production branch自動buildを停止し、`main`は非promoteのversion upload、live gateはAccess保護された明示uploadに限定する。
- Boundary:
  - Access application/policy/service token、GitHub Environment/secretsの登録、live RLS実行、production deploy、Issue #92 closeはrepo-side変更に含めない。


## DEC-064: 認証・業務DBをCloudflare Access / D1へ統一する

- Status: Accepted
- Date: 2026-08-30
- Decision:
  - Cloudflare AccessのメールOTPを初期の招待制ログインにする。
  - WorkerはAccess application JWTの署名、issuer、audience、expiration、issued-at、token typeを検証し、not-beforeはclaimが存在する場合だけ検証する。`access_user` は `type: "app"`、trim後非空 `sub`、`common_name` 不在、`service_token` は `type: "app"`、空文字 `sub`、trim後非空 `common_name` の各3条件すべてを必須にし、曖昧なactorを全routeで拒否する。
  - Cloudflare D1を業務データとファイルメタデータの正本にする。
  - workspace membershipとowner/admin/editor/viewerはD1で管理し、Workerが全業務queryで再認可する。
  - private R2、Durable Objects、Browser Runは既存Cloudflare方針を維持する。
  - アプリ独自password、password hash、refresh tokenを保持しない。
  - ADR-0001/0004/0010に加え、ADR-0003/0011/0018/0019/0024/0025/0027のSupabase/Postgres/RLS固有部分をADR-0028でSupersededにし、各ADRのCloudflare・R2・domain分離・同意・fail-closed安全原則は維持する。
- Supersedes:
  - DEC-034のSupabase project分離と、現行Supabase projectを暫定dev/stagingとする部分。環境分離原則はAccess application／D1へ置換して維持する。
  - DEC-040のSupabase Auth session失効・session再取得に依存する方式と、DEC-042のrefresh token交換・専用refresh endpoint・login/logout/refreshを旧Web Lockで直列化してアプリがCookieを発行／削除する方式。
  - DEC-050の動的RLS検証を別gateとする部分。Issue #176のD1境界gateへ置換する。
  - DEC-051のSupabase／PostgREST応答としての上限契約。
  - DEC-052のmanual／revision／step writeをSECURITY DEFINER RPCへ集約する実装方式。
  - DEC-063のIssue #92由来blanket main merge holdだけを失効させる。Access deny-by-default、non-production build停止、version upload-only、fail closed、production非変更、秘密値非記録はPreservesとして維持する。
- Preserves:
  - DEC-034のstaging／production資源分離。
  - DEC-040／042のうち、検証済みsessionの認証世代が変わった後の古い応答を破棄し、旧shellと保護データを即時に隠し、状態変更を自動再送せず、401と上流障害を区別する安全原則。Access cookie／refresh tokenをアプリから操作しない。
  - DEC-050のstrict typecheck、bundle dry-run、production code mutation、実Chromium 4ロールE2E、外部環境の無承認変更禁止。
  - DEC-051／052の件数・byte・文字数・200 step上限、応答の有界化、部分更新防止、atomic write。D1での実現方式と検証はIssue #176 M4で確定する。
  - DEC-063のAccess deny-by-default、immutable non-promote upload、fail closed、秘密値非記録、production非変更。
  - DEC-063のAccess境界と現行Accepted Phase 1 RLS Live Gate。pre-M5では `.github/workflows/phase1-rls-live.yml` とrunbook `docs/08-operations/phase1-rls-live-gate.md` の `Status: Accepted` を維持し、現行gateはIssue #215の文書・checker整合PRとは別にownerが明示承認した場合だけ登録済みの既存staging/test入力で実行できる。Issue #215のPRではworkflow dispatchとlive証跡生成を行わず、新規project、test user、資格情報、Environment、Secretを作成・登録しない。future M5ではSafety記載の5操作を同一commit/rollback unit内で完了する。
- Current gate:
  - Issue #92は2026-08-30にcompleted closeされた。DEC-063に記録した#92由来のblanket main merge holdは履歴として保持するが、DEC-064により失効した。Access deny-by-default、non-production build停止、version upload-only、fail closed、production非変更、秘密値非記録の保護はPreservesとして継続する。
  - Issue #176 M5の実immutable preview negative proofが完了するまでは、staging合格、production資源作成・migration・deploy、外部招待を禁止する。これはIssue #92の再openやblanket holdの復活を意味しない。
- Reason:
  - runtime、認証、DB、Storage、preview保護のcontrol planeをCloudflare中心へ集約し、production資源作成前に環境分離と運用を単純化するため。
- Safety:
  - Access到達許可をworkspace認可と同一視しない。
  - Postgres RLS置換はWorker認可とworkspace固定D1 queryのnegative testをP0 gateにする。
  - 旧Supabase経路へのfallback、二重書込み、production変更、実データ移行、外部ユーザー招待をこの決定だけでは行わない。
  - 旧 `phase1-rls-live.yml` はpre-M5では現行Accepted live gateとして維持する。future M5 replacement PRでは、Issue #176 M5 replacement gateと対応docsがmainへ着地する同一commit/rollback unit内で、(1) replacement gateと対応docsの着地、(2) 旧 `.github/workflows/phase1-rls-live.yml` の削除、(3) runbookの `Status: Superseded` 化、(4) source-of-truth checkerとworkflow checkerのcanonical存在必須からcanonical/renamed旧identity再追加拒否への反転、(5) workflow本体、`scripts/check-workflows.mjs`、`scripts/check-cloudflare-source-of-truth.mjs`、`tests/cloudflare-access-fetch.test.mjs` の同一PR scope化を同時に完了する。着地後の別変更、M6への持越し、replacement未着地のまま先行退役を禁止する。
  - service tokenはmachine専用routeだけに限定し、D1 identity/workspace/roleへ昇格させない。
  - StripeとDiscordのexact callback pathだけをpath別Access Bypassへ分離する。hostname全体やwildcard pathへBypassを適用せず、Bypassを認証・認可の代替にしない。Workerはexact method/body上限、raw body署名・署名対象timestampの副作用なし検証、有界parse/schema・allowlist検証の後、provider ID、payload digest、receiptと再実行可能なwork/outboxを単一のatomic operationで保存する。guard commit成功後だけproviderへ成功応答し、保存済みoutboxからQueue、外部API、業務D1、entitlementその他の副作用へ進める。
  - 通常アプリAPIと`GET /health/config`はAccess保護を維持し、callbackをAccess user、service token、D1 identity、workspace membershipへ写像しない。
  - receipt/workは `received/processing/retryable/reconcile_required/completed/dead_letter` の状態機械で扱う。一時失敗・期限切れleaseは同じworkを再開し、結果不明は照合前に自動再送せず、completed再送は冪等success、同じID・異なるdigestは拒否とする。通常ブラウザwrite APIだけに同一Originを必須とし、callbackでは`Origin`を認証根拠にしない。M2ではcallbackを503・副作用0で無効化し、OQ-031をC1で解決する。store/coordinator選択、atomic receipt/work、schema/migration、dispatcher、並行再送・途中失敗・結果不明negative testは独立callbackマイルストーンC1で完了させる。完了までpath別Access Bypassを有効化しない。

- Evidence:
  - [ADR-0028](../03-architecture/adrs/ADR-0028-cloudflare-access-d1.md)
  - GitHub Issue #176
  - [Cloudflare移行ロードマップ](cloudflare-migration-roadmap.md)

## DEC-065: M1 Access identity verifierの依存とDI境界

- Status: Accepted
- Date: 2026-09-05
- Decision:
  - JWTの署名検証は`jose` v6.2.12をruntime依存としてexact pinする。RS256、設定済みissuer／audience、設定済みHTTPS JWKS、exp／iat／存在するnbf、typeを検証し、JWT内の`jku`等から鍵URLを選ばない。
  - `createAccessAuthenticator`が作る認証器内でJWKS resolverを再利用し、request間のuser dataをmodule-globalへ保存しない。
  - 検証後actorを`access_user | service_token`に固定し、issuer+subjectでのapplication identity lookupはuserだけに限定する。service tokenは明示allowlist health routeだけに許可し、identity lookupを0回にする。
  - 設定envの前後空白は既存の設定窓口と同様に除去するが、issuer／JWKS URLの末尾slash等のURL正規化は行わず、署名済みissuer／subjectは原文字列で扱う。
- Reason:
  - 暗号実装を自作せず、Workers対応の署名検証と鍵cacheを既存ライブラリへ委譲し、issuer／subjectをemailや未検証headerから分離するため。
- Boundary:
  - M1はDI spikeと検証可能なローカルfixtureに限定し、実HTTP path／UIの切替、D1 schema／migration、OTP／招待、production Access変更を含めない。

## DEC-066: 実装担当は独立タスク単位で運用しGitHubを引き継ぎ正本にする

- Status: Accepted
- Date: 2026-09-09
- Decision:
  - 親PMは`gpt-6-astra`（既定reasoning `high`）、作業担当は`gpt-5.6-luna`（既定reasoning `high`、ユーザーが明示的に変更した場合を除く）とする。task作成前に親・担当のmodel／reasoningを選択・記録し、作成後に実行設定を取得して確認する。プロンプト本文への記載だけで切替済みとは扱わない。各作業単位は新しい独立タスクとして作成し、担当はサブエージェントを使わず、次タスクを自己増殖させない。
  - 作業担当は限定範囲の実装・テスト・文書編集を行い、親は報告後にbranch／PR／head SHAと検証結果を実取得・照合する。必要な修正は新しい独立タスクへ指示し、親の直接修正はユーザー明示時に限る。
  - GitHubを別PCから復元できる作業正本とし、秘密値を除外した必要成果物を専用branchへcommit・pushしてremote SHAを確認する。未検証の途中作業はWIPとして保存し、通常はPR本文またはコメントとIssue #70の両方へrepo／branch／SHA／未完了／次マイルストーン／再現コマンドを記録する。PR未作成などの例外はIssue #70へ理由と作成条件を記録する。
- Reason:
  - 独立した作業単位と実取得による検証を分け、会話・端末・ローカルcheckoutに依存せず、安全に再開できるようにするため。
- Boundary:
  - 本判断は運用と引き継ぎの規則であり、製品コード、依存、deploy、merge、DB migrationの承認を追加しない。push失敗、未検証、設定未確認は完了扱いにしない。

## DEC-067: 商用リリース前後の開発操作承認を切り替える

- Status: Accepted
- Date: 2026-09-09
- Decision:
  - 商用リリース前は、Astra highの親PMが変更の正当性、依存順、必要な品質ゲートを実SHAで確認すれば、ユーザーへの都度確認なしに通常の作業継続、commit、push、Pull Request作成・更新、mergeを行ってよい。保護ブランチ、必須CI、review thread、その他の安全条件は迂回しない。
  - 商用リリース後は、push、Pull Request作成・更新、mergeなどの外部反映ごとにユーザーの事前承認を得る。承認待ちでは可逆的な差分・テストによる具体案の準備は可とするが、外部反映前に対象SHA／差分を提示し、未push成果物だけを残して終了しない。承認待ちが必要なら明示する。終了前push必須の規則は、作業開始前に得た具体的な承認範囲がある場合に限り適用する。
  - 商用リリースの実施時は、日時、リリース識別子、根拠をIssue #70へ記録して承認境界を切り替える。記録が不在または曖昧な場合は商用リリース状態を未確認とし、未リリースと決めつけた自動mergeを行わず、read-only確認と提案を先に行う。
  - 最初の商用公開そのもの、production反映、課金、secret変更、機密情報保存、破壊的操作などの既存の別承認境界は変更しない。古い一般的な「owner承認待ち」だけを理由に、商用リリース前の通常のpush、Pull Request作成・更新、mergeを停止しない。
- Reason:
  - 開発中の検証済み変更を不要な都度確認で滞留させず、商用公開後の変更権限をユーザー承認へ戻し、公開・課金・機密情報・破壊的操作の安全境界を維持するため。
- Boundary:
  - 本判断は開発操作の承認切替だけを対象とし、最初の商用公開、production反映、課金、機密情報保存、破壊的操作、既存の必須品質ゲート、branch protection、CI、review threadの扱いを変更しない。
- Supersedes (partial):
  - ADR-0016の2026-08-02時点の制約のうち、実装・mergeを親セッションの判断とユーザー承認に優先させる一般承認部分だけを更新する。本番deployに関する別承認境界は対象外とする。
  - DEC-021の2026-08-02時点の記録のうち、owner承認を通常の実装・PR・mergeの一般要件とする部分だけを更新する。Discordボタンからの直接merge禁止、GitHub checks・監査ログ・branch protectionを正本とする境界、その他の別承認境界は失効させない。

## DEC-068: Chrome拡張only・guest-first PLG MVPへ再編する

- Status: Accepted
- Date: 2026-09-12
- Decision:
  - MVPの操作記録はChrome Extension Manifest V3だけを使い、Cloudflare Browser Run / Browser Session / Live Viewへfallbackしない。
  - 初回利用者は認証前にPC／スマホ／タブレットのresponsive表示で操作を記録し、manual本文、screenshot、編集内容をローカルだけに保持する。guest contentをD1/R2へ書き込まない。
  - `保存 / 共有 / PDF出力` 等のoutput選択時に初めてsignup/loginを要求し、検証済みAccess `issuer + subject`を正本としてPersonal Workspaceをatomic・冪等にbootstrapする。guest draftをclaimした後、選択済みoutputへ復帰する。
  - Access credentialはChrome拡張へ渡さない。認証済み自社Web originだけを許可したhandoffを使い、claim成功確認前にlocal guest原本を削除しない。
  - 商品設計はFree / Pro / Teamを第一候補とし、Chrome拡張capture時間を利用者向け課金軸にしない。`single_export`はMVPでDeferred、旧3,300円／9,900円は再評価候補とする。
  - Product Eventは`docs/05-api/product-events.md`を唯一のpayload正本とし、入力値、URL本文、Cookie、Authorization、screenshot本文を送らない。
- Supersedes:
  - DEC-005の「Chrome拡張を第一方式にしない」決定と、DEC-032／DEC-061／DEC-062のBrowser Runを現行MVP runtime・release gateとして扱う部分。既存のSSRF、全通信egress、hard-expiry安全契約は将来再導入時のLegacy gateとして維持する。
  - DEC-008のworkspace所属をguest作成前の前提と解釈する部分。認証後の業務データをworkspaceへ固定する認可境界は維持する。
  - DEC-014／DEC-030／DEC-037およびADR-0023の固定価格・Browser Run時間・`single_export`初期offer部分。Stripe署名検証、Webhook正本、冪等性、結果不明照合の安全契約は維持する。
  - DEC-064のproduction商用MVPを招待済みhumanだけに限定し、unknown human bootstrapを常時無効にする部分。development／staging allowlist、Access JWT検証、issuer+subject正本、disabled／retired identity拒否、Worker/D1 deny-by-defaultは維持する。
- Reason:
  - アカウント作成前に利用者自身のChromeで手順書作成価値を体験できるようにし、不要なクラウドブラウザ原価と既存ログイン／VPN／IP制限との不整合をMVPから外すため。
- Evidence:
  - [ADR-0030](../03-architecture/adrs/ADR-0030-plg-mvp-product-delivery.md)
  - [ADR-0031](../03-architecture/adrs/ADR-0031-chrome-extension-first-capture.md)
  - [ADR-0032](../03-architecture/adrs/ADR-0032-value-first-guest-onboarding.md)
  - [ADR-0033](../03-architecture/adrs/ADR-0033-extension-first-pricing-simplification.md)

## DEC-069: Guest claim screenshotのMVP safety limitを固定する

- Status: Accepted
- Date: 2026-09-13
- Decision:
  - 認証済みWeb appからWorkerへのstaged screenshot uploadは1 asset = 1 bounded binary PUTとする。
  - `assetCount <= 100`、1 assetあたり10 MiB以下、claim合計100 MiB以下とし、`image/png`、`image/jpeg`、`image/webp`だけを許可する。
  - 上限超過は413、同じslotのdigest／size／fixed metadata不一致は409でfail closedにする。
- Reason:
  - JSON／base64や未上限streamによるメモリ・容量濫用を避け、通常の手順書screenshotをMVPで運べる保守的な上限を明示するため。
- Boundary:
  - pre-auth guest upload、extensionからの直接API/R2 upload、server-side multipart/chunk uploadは許可しない。実需要が上限を超えた場合だけ別設計で再評価する。

## DEC-070: Codex Review後の同一PR修正loopをGitHub Actionsへ限定する

- Status: Accepted
- Date: 2026-09-13
- Decision:
  - exact PR headへのCodex connector reviewを契機に、trusted unresolved P0／P1／P2だけをbounded promptへ入れ、同一PR branchを最大3 roundまで自動修正する。
  - Codex processへGitHub write credentialを渡さない。trusted runnerがtests、remote exact-head再照合、fast-forward push、thread返信／resolve、exact-head再Review要求を担当する。
  - clean review、duplicate review、fork／別repository、non-main base、許可外branch、stale headはno-opまたはfail closedとし、force push、main直接push、gate迂回を行わない。
- Reason:
  - Review返却後の人手による再開待ちを減らしつつ、任意コメントのprompt injection、credential漏洩、外部更新との競合、無限repair、review gateの形骸化を防ぐため。
- Boundary:
  - `github-actions[bot]` の `@codex review` commentがCodex integrationを起動するかは初回実runで確認する。起動しない場合は再Review要求を記録して停止し、review証跡を自動生成しない。本loopはmerge、deploy、migration適用、外部設定、billing、secret、Chrome Web Store公開を行わない。

## DEC-071: Chrome拡張captureの表示metadataと一時障害回復の契約を明確にする

- Status: Accepted
- Date: 2026-09-20
- 関係: click labelを固定semantic値へ戻す境界のうち、安全な短い操作名をguest下書きへ反映する範囲だけDEC-084で部分的にSuperseded。入力値・秘密値を保存しない境界は継続する。
- Decision:
  - click eventのlabelは固定semantic値へ正規化する。ただしDEC-084で定める安全な短い操作名の候補だけは、その決定で定める範囲に限りlocal event／draftの生成文へ反映する。placeholder、本文、入力欄の現在値は保存しない。
  - navigationのsession storageとrecovery journalが同時に失敗した場合は、同一session IDに限定した一時fallbackへ保持し、後続storage操作またはfinishでevent IDの重複排除を行って一度だけmergeする。service worker終了をまたぐメモリ状態のdurabilityは保証しない。
  - scrollは開始時の既存要素をseedし、動的に追加された未知要素は初回位置だけをseedして、その一回の方向イベントは生成しない。
- Reason:
  - 表示由来の個人情報をlocal draftへ持ち込まず、storageの一時障害でnavigationを失わず、未知scroll baselineを0と仮定した誤記録を避けるため。
- Boundary:
  - 入力値、秘密値、URL、ページ文字列はfallbackへ含めない。fallbackは現在の1セッション内に保持し、成功保存または終了で破棄する。本変更でイベント件数上限は新設せず、外部APIと追加依存は導入しない。worker終了後の完全durabilityは保証しない。

## DEC-072: Bootstrap Product Event envelopeをD1のoperation結果から決定する

- Status: Accepted
- Date: 2026-09-20
- Decision:
  - `signup_completed`の`event_id`は固定namespace、event type、既存application identity IDの長さ、application identity ID、bootstrap `operation_id`をlength-delimitedに連結した値とする。application identityはTEXTとして既存境界を維持し、operation IDのASCII allowlistと長さ区切りで連結の曖昧性を防ぐ。
  - `occurred_at`はbootstrap operationの`created_at`と同じserver-side authoritative timestampとし、D1 triggerでinsert/update時に一致を検証する。operationの`created_at`は後から変更できない。
- Reason:
  - event IDをactorの外部識別子やclient入力から生成せず、D1に確定保存したapplication identityとoperation結果から再送時も同じ値にする。DB trigger自身がenvelopeを再計算できるため、直接D1書込みでも別ID・別timestampを保存できない。
- Boundary:
  - 対象はS2 onboarding bootstrapの`onboarding_signup_events`だけであり、client-generated Product Eventの契約は変更しない。D1 migrationの追加・編集だけではremote環境への適用済みを意味しない。

## DEC-073: Bootstrap operationとsignup eventのtenant／append-only境界をD1で固定する

- Status: Accepted
- Date: 2026-09-20
- Decision:
  - `onboarding_bootstrap_operations`への保存は、application identityがworkspaceの`created_by`であり、workspaceがactiveなPersonal Workspaceで、同じidentityのactive owner membershipが存在する場合だけ許可する。独立したforeign keyだけではcross-tenant、standard workspace、owner不一致を防げないため、D1 triggerで拒否する。
  - operation結果と`onboarding_signup_events`はappend-onlyとし、削除を拒否する。signup eventのapplication／operation／workspaceは確定後に別bootstrap operationへ移動できない。
  - SQLiteの`INSERT OR REPLACE`がDELETE triggerの設定差で既存rowを置換できないよう、既存operation／event keyへのBEFORE INSERTを拒否する。Workerの同一operation再送は`WHERE NOT EXISTS`で挿入文を空振りさせ、既存結果を照合して返す。
- Reason:
  - bootstrapの確定結果を別tenantのworkspaceへ直接挿入・移動・削除して再送判定を変えられないようにし、`createdIdentity`とserver-generated eventのexactly-once結果を保持する。
- Boundary:
  - 対象はS2 onboarding bootstrapの2 tableとそれらが参照する既存identity／workspace／membershipの整合性だけである。既存のworkspace identity、workspace kind、owner保護triggerを再定義しない。remote D1へのmigration適用やproduction変更は含まない。

## DEC-078: C sliceのcloud manual保存DTOとasset再送境界を固定する

- Status: Accepted
- Date: 2026-09-22
- Decision:
  - guest claimのfinalizeと既存手順書編集は、手順の種類・見出し・本文・操作種別・対象・URL・asset参照を含むserver-side expanded DTOへ正規化する。既存手順書の更新は`PATCH /api/workspaces/{workspaceId}/manuals/{manualId}/draft`へ集約し、`expectedUpdatedAt`、全step配列、workspace／revision固定集合をD1 batchで照合して一度に保存する。409では入力中の値を破棄せず、GETで`contentVersion`を照合して再開する。
  - staged imageは1件ごとのbounded PUTとし、`X-Asset-Byte-Length`、実bodyのSHA-256、PNG/JPEG/WebP signatureを検証する。R2 keyは`{workspace_id}/manuals/{claim_intent_id}/{asset_id}.{ext}`の4要素に固定し、asset IDはclaim intentとslotから決定的に導出する。同じslotの再送は固定ID・key・5項目metadata・size・digestが一致した場合だけ同じ結果を返し、R2 PUT結果不明はhead照合なしに成功扱いしない。
  - C sliceのsessionはMANUAL_ASSETS bindingが存在する環境だけ`manuals.status: ready`とし、未設定環境は`migration`のままfail closedにする。`members.status: migration`、publish/archive/share/PDFの有効化は含めない。production D1/R2への適用や本番binding準備は含めない。
- Reason:
  - 個別step保存は途中成功後の再送で編集中の値を失うため、revision全体のCASへ集約する。R2とD1の不一致や並行PUTによるtenant越境・容量超過を固定metadata、D1制約、同一operation照合でfail closedにする。
- Boundary:
  - Claim用のassetSlotはfinalize中だけ許可し、D1保存後のAPI応答やR2 metadataへguest handoff ID、extension ID、URL本文、入力値、秘密値を含めない。共有、公開、削除、PDF、production操作は対象外とする。

### DEC-078-C: claim asset reservation before R2 PUT

- 状態: Accepted
- 日付: 2026-09-23
- claim assetはR2 PUT前にD1の`reserved`行をatomicに確保し、reserved/staged/completedを合計して100MiBを超えないようにする。PUT後は同じ固定asset ID、object key、digest、metadataを照合してstagedへ遷移する。結果不明時は予約を保持し、同じkeyの再送でreconcileする。遅延したPUTによる容量超過を避けるため、未確認の予約を自動削除しない。

### DEC-078-E: same-handoff operation identity and asset slot accounting

- Status: Accepted
- Date: 2026-09-23
- Decision:
  - Webの最初のcloud writeより前に`handoff.begin`を送り、拡張機能の`chrome.storage.local`を正本としてhandoffごとのcanonical `operationId`を排他的に確定する。同じhandoffを複数タブで開始しても、全タブは同じoperationを採用し、既存identityの再訪・期限後はread-onlyで扱う。
  - editorの保存開始は、同じextension originのdraft IDを名前にしたWeb Locks APIの排他lockを取得してから、既存handoffのlookup、handoff生成、metadata保存、登録画面タブ作成までを一つの区間で実行する。Web Locksを取得できない場合は副作用なしで停止する。
  - draft fingerprintは`updatedAt`を除く内容（id、タイトル、説明、手順、画像、mask）のSHA-256とし、同じ内容を再保存したeditor間でcanonical handoffを再利用する。削除CASのcanonical JSONと`updatedAt`比較は従来どおり保持し、実内容の編集は別fingerprintとして新handoffへ分離する。
  - 拡張機能の`handoff.asset.start`は同一handoff・slotを直列化し、並行digest完了でtransferの100MiB会計を二重計上しない。slot間のparallel chunksは維持する。
- Reason:
  - `sessionStorage`はタブごとに分離され、finalize lockだけではbootstrap、claim intent、asset PUT後の最大100MiB orphanを防げない。slot単位の会計競合も、同一slotのparallel startで既存値を同時に見失う。
- Boundary:
  - operationのserver idempotency、claim API／D1／R2の認可契約、TTL後のGET-only回収、変更draftのCASは変更しない。外部messageは既存schemaの`handoff.begin`を追加し、既存のsender／handoff／action検証を適用する。未確定の`finalize-pending`／`completion-pending`はTTL後・編集後も既存回収を優先し、`completed`は再利用しない。旧metadataは既存fingerprintを照合するread-only互換に留め、新形式へ自動移行しない。

### DEC-078-D: finalize完了後のTTL回収identity

- Status: Accepted
- Date: 2026-09-23
- Decision:
  - finalize POST直前に、拡張機能の`chrome.storage.local`へ同じhandoffの`operationId`、`claimIntentId`、draft fingerprintを`finalize-pending`として保存する。保存対象は結果回収identityだけで、期限後のprepare、asset upload、claim-intent作成、通常finalizeを許可しない。
  - Web reload・service worker restart・handoff URL再訪では、同じidentityを復元してclaim statusをGETする。`completed`だけを同じmanualIdの完了通知へ進め、`pending`、`expired`、未知結果を新規operationの作成で解消しない。編集画面は同じdraft fingerprintの未確定handoffを再利用する。
  - `handoff.recovery`は`status`、operation／intent／fingerprint、元の`expiresAt`、completed時のmanualIdを返すread-only照会とし、Webは元の期限を優先する。通信失敗・不正応答・未知statusは結果不明として同じ照会を再試行し、`RECOVERY_NOT_FOUND`でも期限切れoperationのidentityは再発行しない。
  - draft fingerprintのCASと同一manualId通知の冪等性を維持し、別operation／intent／fingerprintはfail closedにする。local原本は同じmanualIdの完了確認まで削除しない。
- Reason:
  - finalize処理と応答通知が15分TTLをまたぐと、保存済みmanualがあるのに拡張側の最初の完了通知が期限拒否され、再試行で重複handoffを作る危険がある。結果回収identityを先に永続化し、既存completed結果だけを期限後に回収することで、書込み権限を広げずにこの不整合を閉じる。
- Boundary:
  - D1/R2の新しい書込み経路、TTL延長、production反映、共有・公開・削除は含めない。`expired`または結果不明を未確認のまま新規claimとして再開しない。

### DEC-078-F: claim完了とlocal draft削除のCAS境界

- Status: Accepted
- Date: 2026-09-26
- Decision:
  - `handoff.completed`はclaimの完了identityを`completion-pending`へ先に`chrome.storage.local`へ保存し、local draft削除はその後のIndexedDB CASとして実行する。
  - 削除直前に`updatedAt`またはfingerprintが一致しない場合、または原本が既に存在しない場合は、draft削除を成功扱いにせず原本を保持したまま、確定済みclaimのmetadataを`completed`として耐久保存する。`completed`は同一manual／identityの再通知を冪等成功として扱い、編集画面は旧handoffを未確定として優先せず、同じdraft IDの新しいhandoffを開始できる。
  - `chrome.storage.local`またはIndexedDBの技術障害はdraft変更と分類せず、既存の未確定状態（`finalize-pending`または`completion-pending`）を維持して同じidentityで再試行する。TTL後のGET-only recoveryとidentity／manual一致検証は維持する。
- Reason:
  - 画像転送から完了通知までの編集でCASが不一致になった場合、確定済みclaimを`finalize-pending`へ残すと、編集画面が古いhandoffを再利用して新しいdraftを保存できない永久ループになる。完了の耐久保存と削除CASを分離して、確定済みclaimと新しい編集を両立させる。
- Boundary:
  - D1/R2 claim、manual内容、asset、TTL、共有・公開・削除APIの契約は変更しない。local draftの削除だけを確定済みclaimのCAS付き後処理として扱う。

## DEC-061: D1共有リンクはimmutable snapshotと短期grantで提供する

- Status: Accepted
- Date: 2026-09-26
- Decision:
  - 共有発行は明示確認、期限、passcodeを必須にし、draft revision/content versionをCAS照合した同一D1 batchで公開snapshotとshare linkを作る。draft編集は公開内容を変更しない。
  - token/grantは256 bit乱数のdigestだけ、passcodeはsalt付きPBKDF2-HMAC-SHA-256で保存する。匿名経路は `/s/` 配下に限定し、本文・assetごとにgrant、期限、失効、workspace、manual、発行者active membershipを再検証する。
- Reason:
  - 下書き漏洩、古いgrantの再利用、R2公開URLの失効迂回、複数タブの二重発行を同時に防ぐため。
- Boundary:
  - production binding、Access policy、remote migration、deploy、PDF、課金は対象外とする。

## DEC-079: 拡張編集画面はブランド状態表示と認証後handoffを正本にする

- Status: Accepted
- Date: 2026-09-27
- Decision:
  - 拡張編集画面は採用済みのロゴ・キャラクター、淡い水色・淡い緑、墨色の本文を使い、手順画像を中心に表示する。保存状態は編集中／保存中／保存済み／保存失敗を明示し、機密マスクの保存・共有継承を案内する。
  - 保存・共有のhandoffは本文・画像をmetadataへ入れず、Access認証と同一originの保存先準備が成功した場合だけclaimへ進む。handoff先は自社UIの準備中表示を先に描画し、認証前の本文・画像送信、Cloudflare Access迂回、管理URL公開、無期限待機、偽進捗を許可しない。
  - handoff fragmentでWebへ渡してよい値は、必須の`handoff`・`extensionId`・`launchId`と、選択した`action`、結果回収時だけの`operationId`・`claimIntentId`・`draftFingerprint`に限る。本文、画像、credential、共有tokenはfragmentと`handoff.page-ready` messageへ入れず、ログにも記録しない。認証後のclaim APIへの本文・asset転送は既存のclaim契約に従う。登録画面はinactive tabで準備し、launchごとのready recordをclaim metadataから分離して保存する。`handoff.page-ready`は固定origin、top-level frame、sender tab、launch、action、保存済みdraft fingerprintの存在・64桁hex形式、TTLを検証し、Web Lock内でpageReadyAtだけを記録し、現activeなeditorがrun／launch／tab／期限を再検証した後に一度だけ対象tabをactivateしてactivatedAtを保存する。tabs.update開始後のactivating中は取消・Esc・新しいhandoff開始を受け付けず、失敗時だけpreparedへ戻して再試行する。handoff作成時のdraft fingerprint照合とclaim本体のrequest fingerprint検証は別境界として扱う。自動activateは8秒の期限内だけ許可し、期限切れ・Accessログイン待ち・cancelはmanual表示へ切り替え、late readyでフォーカスを奪わない。
  - 認証失敗、結果不明、期限切れはlocal原本を保持し、正確な再試行または結果確認を案内する。既存draftの画像が欠ける場合は最後の画面で補完せず、再記録を案内する。
- Reason:
  - 画像中心の編集と保存・共有へのhandoffで、利用者が現在の状態と次の操作を判断できるようにし、認証境界と機密情報の保存契約を維持するため。
- Boundary:
  - capture側で操作ごとの画像IDを収集する実装、Workerの静的brand asset配信、cloud manual／share viewerの画面統合は各担当の変更で本決定を参照する。外部AI、Access設定、共有リンク自動発行、PDF/HTML出力は対象外。
## Capture cleanup補足（DEC-071）

- Status: Accepted
- Date: 2026-09-20
- `cancel_failed`をキャンセル意図と一時画像削除／window復元の再試行状態として扱い、service worker再起動後もfinishへ戻さず、session・journal・IDB cleanup完了後だけidleへ遷移する。

## DEC-080: capture event送信中の離脱警告を失敗確定時へ限定する

- Status: Accepted
- Date: 2026-09-27
- Decision:
  - 通常の`capture:event`送信中はbeforeunloadを阻止しない。送信失敗が判明して保存成功を確認できないeventと、retainで保持した未保存batchだけを離脱警告・再試行保護の対象にする。再送成功を確認するまで失敗保護を保持する。
  - event IDごとの送信世代を照合し、古いACKが新しい送信の失敗保護やtracked eventを解除しない。background側の画像処理を含む通常ACK遅延は失敗確定と混同しない。
  - サイト自身のbeforeunload登録は拡張側で変更せず、通常遷移で記録を失わないためにpagehideと既存のbackground ACK経路を維持する。
- Reason:
  - 非同期ACK待ちだけで全リンク遷移に「このサイトを離れますか？」を表示すると、通常操作の導線を阻害する。一方、保存失敗とretain中のbatchは離脱前に利用者へ再試行を促す必要があるため、確定した失敗だけを保護する。
- Boundary:
  - backgroundのcapture保存、画像上限、Worker／DB／Access契約、サイト自身の警告文言は変更しない。ブラウザが警告を無視した場合の永続化は保証しない。

### DEC-081: ローカル画像注釈と共有assetの焼き込み

- Status: Accepted
- Date: 2026-09-27
- Issue: #264
- Decision: 注釈はlocal draftに限定し、既存maskと共通rendererでPNGへ焼き込んでからclaimする。空の注釈は旧canonical形状を維持し、非空の正規化注釈だけをfingerprintへ含める。本文・画像・注釈はhandoff metadataへ保存しない。編集中の空文字は許可し、保存時に空の文字要素を削除する。プレビュー枠は固定比率で画像全体をcontain表示し、近傍からdecodeする。専用画像編集画面は元画像の解像度を使う。
- Evidence: `apps/extension/editor/image-editor.js`、`tests/extension-editor-browser.test.mjs`、ADR-0036。

### DEC-082: 記録保存後の表示障害からの復旧案内

- Status: Accepted
- Date: 2026-09-30
- Issue: #265 / PR #269
- Decision: `capture:finish`が`draftId`を返した保存成功後は、popup／sidepanelで終了操作の再試行を表示しない。`restorePending`があれば復元案内を優先し、編集画面を開けず下書き一覧に保存済み項目が確認できる場合だけ一覧から開く導線を表示する。一覧が空または取得できない二重障害では、存在しない下書きを案内せず、同じ画面を開き直して確認する復旧案内を表示する。sidepanelは一覧更新が失敗しても保存成功後の記録中操作を残さない。
- Evidence: `apps/extension/popup/popup.js`、`apps/extension/sidepanel/sidepanel.js`、`tests/extension-release-blockers.test.mjs`、`docs/05-api/api-contracts.md`。

### DEC-083: 共有停止の結果不明保持と同一リンク再試行

- Status: Accepted。停止結果が分からない場合のURLの扱いと再試行手順はDEC-129で更新。
- Date: 2026-09-30
- Issue: #271
- Decision: 共有停止の4xxはAPIの案内を表示する。5xx、通信切断は結果不明として共有リンクと`shareLinkId`を画面に保持し、画面を閉じずに同じリンクの停止を再試行する。結果不明を新しい共有リンク作成や別の識別子の停止で解消しない。
- Reason: 停止要求がサーバーへ到達したか、停止後の応答だけが失われたかを画面から判定できない場合に、リンクを失って再発行したり、利用者が停止済みリンクを使い続けたりする誤操作を防ぐため。
- Boundary: APIの権限判定、D1の停止処理、匿名viewerのgrant再検証、production反映、deploy、共有リンク公開は変更しない。

### DEC-084: Chrome拡張の短い操作名を限定的に下書きへ反映する

- Status: Accepted
- Date: 2026-10-01
- Decision:
  - 表示用captionは表示可能な原形を保持し、機密判定は用途別のprivacy viewで行う。メール判定用sourceでは、ECMAScriptの`\s`に含まれる`Cc`（TAB／LF／VT／FF／CR）を空白へ写像し、それ以外の`Cc`（C1 controlを含む）は除去する。`Cf`は除去し、メール候補の値照合ではUnicode combining mark（`U+034F`を含む）だけを除去する。電話番号・secret判定では`Cc`、`Cf`、Unicode combining markを除いた安全viewを使い、emailのUnicode字形は表示用captionへ反映する前に変更しない。
  - `Cc`除去の記述は電話番号・secret・URL等の値判定用privacy viewとメール判定用sourceの非layout controlを指す。メールlayout判定では`\s`相当の空白を保持し、`@`の両側が空白の通常caption（`保存 @ 次へ`）は保持する。一方、片側だけlayout空白で反対側がUnicode `L`／`N`／`M`のmailbox文字なら、改行・空白で分断されたメール候補として拒否する。
  - clickの対象がbutton、link、menuitem、またはinputのbutton／submit／reset／imageで、短い操作名を安全に取り出せる場合だけ、aria-label、関連label、title、対象要素自身の可視テキスト、input button／submit／resetのHTML `value`属性、input imageの`alt`属性を候補にする。inputのvalueはこのcaption境界に限って扱い、テキスト入力の現在値は読まない。
  - 候補は空白・制御文字を正規化し、40 Unicode code pointを上限とする。メールアドレス、URL、電話番号、郵便番号、token、password、カード情報などの高信頼な機密候補は固定semantic値へ戻す。
  - privacy viewのUnicode decimal digitは固定のzero一覧を持たず、Unicode `Nd`カテゴリの連続runを最大64 code pointだけ後方探索して10進値へ写像する。Unicode data上の隣接した数学用数字を含む10桁単位のrunを対象とし、boundを超える未知のrunはfail closedで固定semantic値へ戻す。メールのlayout補助判定とdomain組成はUnicode `L`／`N`／`M`カテゴリを扱い、`@`直前隣接と改行・空白後のdomainを検査する。メール候補の照合では`M`を除いてもlayout空白を保持し、`@`後の空白だけを値照合で詰める。privacy viewからはUnicode `Cc`を除去してC1 controlを挿入したsecretや電話番号の検出を分断させない。
  - selectの選択値、テキスト入力の現在値、placeholder、対象要素外の本文は取得しない。inputのvalueはbutton／submit／resetのcaption候補としてだけ扱う。buttonやlinkの短い日本語名でも氏名・住所を完全判定できないため、曖昧な候補は利用者が手順文を確認・修正できる前提とする。
  - 安全な候補はローカルeventとguest下書きの生成文にだけ反映し、既存のサーバー側capture APIのgeneric target契約、入力値非保存、外部AI API初期OFFを変更しない。
- Reason:
  - 「参照」のような操作名を手順へ反映し、利用者が記録結果を修正しやすくする一方、表示値・入力値・機密情報を無制限に下書きへ持ち込まないため。
- Boundary:
  - 一般的な氏名・住所の完全自動判定やスクリーンショット内の静的文字列置換は本決定の対象外とし、画像の自動ダミー置換は別の小さな作業単位で高信頼DOM候補だけを扱う。
  - 入力値・DOM本文・画像原本をログ、event、handoff metadata、D1/R2へ複製しない。住所・氏名の自由記述、画像OCR、共有・公開・保存先の認可は対象外。

- 2026-10-01 review補足: caption内に複数の`@`がある場合も各候補を順に検査し、先行する通常文の`@`で後続の改行・空白分断メール候補を隠さない。既存の40 code point上限と固定semantic fallbackを維持する。
- 2026-10-01 review補足: 固定semantic fallbackと、同じ文字列を持つ実caption（例: `メニュー`、`入力欄`）を下流で混同しないよう、拡張機能内のclick eventだけ任意の`labelSource: "caption"`を付与する。既存eventの未指定値はsemantic fallbackとして扱い、capture APIの汎用`対象`契約は変更しない。

### DEC-088: スクリーンショット内の高信頼DOM個人情報を一時ダミー表示へ置換する

- Status: Superseded
- 現行契約: ADR-0040。以下は自動overlayの履歴であり、新規記録には適用しない。
- Date: 2026-10-01
- Issue: #272
- Decision:
  - 既存の入力欄・canvas・iframe・shadow配下のopacity maskを維持し、追加の自動置換はメールアドレス・電話番号・郵便番号の明確な形式と、`氏名／名前／住所／電話／メール`の意味ラベルに対応する`dt/dd`・`th/td`の表示値に限定する。表示viewportと交差する候補overlayは1回のcaptureにつき64件までとし、既存の画像100件・手順200件のcapture上限とは別に、生成するoverlay数を固定する。
  - capture直前にviewport上の同じ位置へ固定ダミー値を描画する一時overlayを追加し、元DOMの文字列・入力値・イベント・ページ状態は変更しない。overlayの接続、対象要素とoverlayの幾何、document identityをcapture後に検証し、検証失敗や復元失敗は画像保存を成功扱いにしない。
  - open shadow root内の通常テキストも64件の候補上限で走査し、closed shadow rootは既存のhost全体maskで保護する。祖先`opacity: 0`、不透明描画を確認できない半透明・filter・blend・clip・maskは候補外またはfail closedとする。OCR、画像内文字、複雑なレイアウト、cross-origin iframe、外部AI、新しい権限は対象外とする。
- Reason: 実在の業務画面に含まれる代表的な連絡先や氏名を元ページの操作を壊さずcapture pixel上だけで置き換え、未検出を自動保護済みと誤認させないため。
- Boundary: 入力値・DOM本文・画像原本をログ、event、handoff metadata、D1/R2へ複製しない。住所・氏名の自由記述、画像OCR、共有・公開・保存先の認可は対象外。

### DEC-089: PII overlayの候補集合と描画境界をcapture直前まで検証する

- Status: Superseded
- 現行契約: ADR-0040。以下は自動overlayの履歴であり、新規記録には適用しない。
- Date: 2026-10-01
- Issue: #272 / PR #277
- Decision:
  - 初期候補が0件でもMutationObserverを登録し、paint後のcapture前とcapture後の両境界でopen shadow rootを含む候補集合を再走査する。初期snapshotにないshadow rootの出現、対象hostの除去、PII候補に関係する追加・除去・文字列・属性変更は、最終候補が空でもfail closedにする。同一mutation batchで追加・除去された可視text nodeがboundedなsplit PIIを形成する場合も、node除去後を含めてfail closedを維持する。observer callback時にrecord targetが空になっていても、追加・除去node自身から有限の可視候補を照合し、hidden本文は読まない。時計や無関係なclass変更など、保護候補に関係しないDOM変更は無効化しない。
  - composed treeの属性変更に伴う候補存在確認は最大4096 DOM nodeを別予算として走査し、走査が上限を超えた場合は候補の有無を確定せずfail closedにする。候補overlayの生成上限64件とは独立させ、PII候補を含まない64件超の子nodeに対する無関係なclass変更は許可する。65件目の候補、または4096 nodeを超える走査は画像を保存しない。
  - `aria-hidden`は視覚的な非表示とは扱わず、表示中の候補を保護する。祖先`opacity: 0`など実際に描画されない候補は対象外とする。
  - overlayは背景画像、`background-clip: text`、legacy `clip`、角丸、影を無効にした不透明な矩形として描画し、computed styleと対象範囲を検証する。clip解除後のpixelをcapture前後の両境界で確認できない場合は画像を保存しない。
  - 同一テキスト範囲が電話番号と郵便番号の形式に一致した場合は候補を重ねず、郵便番号として1回だけ置換する。
  - inline要素（空またはdisplay:contentsの可視inline要素を含む）で分割された表示上連続するtext nodeは同じrender boundary内に限り最大128 node・1024文字・256 text rangeの有限候補として連結する。block／br／非表示の境界は連結せず、CSSのwhite-spaceがnormal／nowrapでcollapseする空白・改行は照合用に1つの空白へ正規化して元のDOM offsetへRangeを戻す。pre-lineでは空白・タブをcollapseするが改行は保持し、pre／pre-wrapの改行は保持して連結しない。MutationObserverの一時候補も各text nodeのwhite-space規則を使って同じrender boundaryへ写像し、PIIの不確かな境界または継続が予算を超えた場合はfail closedとする。hidden nodeの本文は候補へ取り込まず、同じ表示位置に続く有限範囲の可視nodeがPIIの継続を示す場合だけfail closedにする。budget境界では次の可視nodeの`@`等の有限markerを併せて確認し、長い単一nodeの末尾からPIIが継続する場合も保存しない。PIIを含まないhidden/help/menu境界は内容を連結せず記録可能とし、単一text nodeの既存検出は維持する。
- Reason:
  - capture中のDOM追加、アクセシビリティ属性と視覚表示の混同、CSS paintによる部分露出、同一範囲の二重overlayで元の個人情報がpixelへ残る経路を閉じるため。
- Boundary:
  - 候補は高信頼なDOM文字列に限定し、OCR、画像内文字、cross-origin iframe、外部AI、新しい権限は対象外。元DOM、入力値、候補文字列はログ・event・handoff metadataへ保存しない。
MutationObserverの追加・除去nodeまたはcharacterDataのoldValue／変更後valueからsplit PIIを照合する有限予算へ到達して候補を確定できない場合は、未知の大規模mutationとしてcaptureをfail closedにする。有限値内のASCII local-part直後の`@`またはleading `@`直後のASCII domainを含む明らかなemail partial markerは、区切り文字・後続文字に関係なく出現時点で拒否し、孤立した日本語文中の`@`は記録可能とする。oldValueと変更後valueは別の有限履歴系列として扱い、これは静的な長文PII-free DOMの記録可否とは分離する。

numeric fragmentの履歴はcapture期間だけprivacy mutation state内に保持し、同じrendered parentで実際に隣接する可視nodeだけを連結する。変更後の可視valueはchildListとcharacterDataのrecord種別をまたいで同じ系列として照合し、oldValueは別系列に保つ。周囲の空白・句読点および有限の普通文はnumeric coreを含むnodeの判定境界としてだけ扱い、連結時の原文から無条件に除去しない。普通文を含むnodeもnumeric coreがある場合だけ候補へ加え、numeric separatorだけの可視nodeはhyphenまたは空白に限ってbounded sequenceの一部として保持し、それ以外の非numeric separatorでは連結を止める。capture中は同じparentの現在可視textも同じ128 node・1024文字の有限snapshotで確認し、初期から存在したprefixと後続追加の組み合わせを取りこぼさない。予算を超えた未知のmutationはfail closedとし、removeSensitiveMasksで履歴を解放する。

### DEC-086: 記録中サイドパネルの現在地表示と終了後の復旧境界

- Status: Accepted
- Date: 2026-10-01
- Issue: #272 / PR #273
- Decision: 記録中は現在の手順番号、操作内容、画像の記録状態を常に表示し、新しい手順が追加されたときは最新位置へ追従する。利用者が過去の手順を閲覧している場合はその位置を保ち、「最新の手順を見る」から明示的に追従へ戻す。記録終了に成功して編集画面を開けた場合だけサイドパネルを閉じる。編集画面を開けない、復元が必要、終了結果が不明、またはブラウザが閉鎖APIを提供しない場合は、記録確認と再試行のためサイドパネルを残す。
- Reason: 記録中の最新操作と画像保存の成否をスクロールせずに判断できるようにし、過去の手順を確認している利用者の閲覧位置を奪わないため。終了後の表示障害を保存成功や終了完了と混同させず、復旧導線を残すため。
- Boundary: 手順画像の取得・保存処理、local draftの構造、Cloudflare Access／D1／R2、production反映、サイドパネルを提供しないChromeバージョンのUI変更は対象外とする。閉鎖API非対応時は利用者へ不自然な成功表示をせず、表示中の記録確認を優先する。
- Evidence: `apps/extension/sidepanel/sidepanel.js`、`apps/extension/sidepanel/sidepanel.css`、`apps/extension/editor/editor.js`、`apps/extension/background/service-worker.js`、`tests/extension-sidepanel-browser.test.mjs`、`docs/05-api/api-contracts.md`。
- 2026-10-01 review補足: `tabs.create`の成功だけでは編集画面の表示完了とみなさず、editorの`draftStore.get`と初回render後に送る`editor:ready`をtrusted extension originのeditor pathと同じ`draftId`で照合する。取得・render失敗またはreadyタイムアウトでは保存済みlocal draftと記録確認のためサイドパネルを残す。現在地表示のsticky範囲は`liveSection`だけに限定せず、保存済み下書き一覧を含むshell全体とし、終了・一時停止・再開で変わる固定フッター高さはResizeObserverから追従処理へ渡す。

### DEC-087: 手順編集の画像追加と編集画面の操作配置

- Status: Accepted
- Date: 2026-10-01
- Issue: #272
- Decision: 手動追加した手順には、PNG、JPEG、WebP（1画像10MiB以下）の画像を選択して追加できる。追加前に形式とヘッダーの寸法を確認し、寸法を確認できないファイルはdecode前に拒否する。canvasへ再エンコードし、PNG・WebPでは透明度を保持する。PNGが上限を超える場合だけ白背景へ平坦化してJPEGへ再エンコードし、元ファイル名、EXIF、その他のファイルメタデータは下書きへ保存しない。画像の追加・差し替えに失敗した場合は既存の手順・画像・選択状態を保持し、再試行できる案内を表示する。
- Decision: 画像は縦横12,000px以下かつ4,000万画素以内、下書き全体で100件・合計100MiB以内に制限する。共有されている画像を差し替える場合は対象手順だけに新しい画像を割り当てる。画像の確認・保存中は処理中であることを表示し、制限超過や保存失敗は元の画像を残して再試行できる状態にする。
- Decision: 画像の差し替えが成功した場合は、差し替え対象の画像を開いていた編集dialogだけを閉じる。差し替え後の異なるbitmapへ、差し替え前dialogの注釈・黒塗りを保存しない。別画像の編集中dialogは保持する。差し替え失敗時は既存画像と編集状態を保持し、利用者が別のcontrolへ移動していなければ差し替え操作へフォーカスを戻す。
- Decision: 保存・共有の準備画面では、自動処理で隠せない情報が残る可能性を案内し、利用者が画像を確認して必要な箇所を黒塗りできる導線を表示する。個人情報の自動検出・置換そのものは別の決定で扱う。
- Decision: 編集画面はタイトル、説明、保存状態を上部にまとめ、手順一覧と内容を分ける。画像は元の縦横比を保って表示し、画像編集のツールと保存・キャンセルを固定した役割の領域へ配置する。注釈の保存形式、画像のclaim、handoff metadata、外部AI APIの契約は変更しない。
- Reason: 手順を追加した直後に利用者が任意の画像を迷わず添付でき、既存画像の機密情報をファイルメタデータごと持ち込まず、画像編集時も現在地と確定操作を見失わないようにするため。
- Boundary: 画像内の個人情報の自動検出・置換、記録中のスクロール、保存handoff、Worker、DB、Access、production反映はこの決定の対象外とする。
- 2026-10-01 UX補足: 画像編集dialogの読み込み中はキャンセル操作へフォーカスを置き、読み込み完了後の選択ツールへのフォーカス復帰は利用者が別操作へ移っていない場合だけ行う。クラウド編集では保存状態を保存操作の近くに表示し、未保存時は変更を反映するための保存を案内する。共有リンクの作成は引き続き明示操作と保存済み内容を前提にする。

### DEC-090: 画像中心の編集と記録画像の状態を一貫させる

- Status: Partially Superseded
- 自動mask・架空値表示部分はADR-0040でSuperseded。画像状態・予約・編集・保存の境界は継続する。
- Date: 2026-10-01
- Decision: 編集は選択した一手順を中央に表示し、左を移動、右を文脈に合う道具、上部を保存先・保存状態・共有に固定する。追加は選択直後、移動・削除・取り消し後も手順IDで位置を保持する。画像追加はdecode開始から端末への確定保存まで処理中とし、その途中の保存・共有から新しい画像を黙って省かない。
- Decision: 通常のinput/textarea/selectの値は実業務DOMへ代入せず、検証済みの一時描画層で架空値に置換する。枠・ラベル・checkbox/radioの状態は残す。秘密値は読まず固定の保護表示にする。不明な欄やcanvas/iframe/closed shadowは安全な保護と要確認を区別する。カスタム編集領域・変形した入力欄等の安全な置換を証明できなければfail closedとする。DEC-088/089の候補走査、mutation、capture前後検証は緩和しない。
- Decision: 同じ記録・同じDOM対象の架空値は有限の端末内対応で保ち、原文対応表を永続保存・送信しない。現段階はnavigationをまたぐentity対応や任意の氏名検出を保証しない。一般の画像内文字を自動変換済みとは表示しない。
- Decision: 500ms以内の次の撮影は即座に捨てず、上限内で予約する。対象document・event世代・DOM・入力・scrollが変わった場合は過去の手順へ現在の画像を付けず、理由を残す。終端状態を含む各step.imageStateを端末に保存し、未処理・失敗・安全な未対応保護・意図的画像なしを区別する。
- Decision: クリック対象の矩形はtop frameの可視geometryを検証できる場合だけ注釈として追加し、色を編集できる。説明は「【参照】をクリック」のように自然な日本語にする。
- Boundary: 外部AI、追加の拡張権限、実顧客データ、remote DB migration、公開・deployを追加しない。現段階のロゴ・テーマ設定は端末プレビューに限定し、workspace設定・保存済み画像編集・共有/PDFの整合は別の実装段階で契約と試験を揃えるまで完成扱いにしない。
- Verification: [100点の独立UIレビュー基準](../02-ux/manual-editor-review-rubric.md)。各評価者80点以上と必須安全条件を別々に満たす。未実行の実Chrome検証や実SSOをNode/static検査で代用しない。

### 2026-10-01: DEC-090の架空値対応をADR-0039で更新

Status: Superseded（ADR-0040）。以下は旧自動aliasの履歴。

同一DOMに限った対応から、同一記録・種類・正確な表示値の対応へ更新する。元値はisolated worldを出ず、HMACと割当はtrusted session内だけに保持する。navigationを跨ぐ表示値の一致であり、同姓同名の人物同一性は推定しない。原文・HMAC・秘密鍵は手順書、ログ、networkへ含めない。

### 2026-10-03: 0.1.9の明示画像保護と端末Office出力

- Status: Accepted
- Decision: ADR-0039と`recording-value-alias-contract`をSupersededとし、新規記録は撮影時に画像を加工せず端末へ保持する。入力値そのものは操作文・eventへ保存せず、置換と黒塗りは利用者が画像編集で明示適用する。手動maskは継続し、Office出力は最新のannotation・replacement・maskをflattenしたedited画像だけを使う。
- Boundary: Word／PowerPointはログインなしのlocal-only downloadとする。snapshot変更、画像decode、flatten、生成失敗は古い生成物や画像欠落を成功扱いにせず日本語で再試行を案内する。PDFはFR-014の認証・claim後output gate、公開OFF、共有cloud認証を維持する。
- Evidence: `apps/extension/editor/editor.js`、`apps/extension/editor/editor.html`、`apps/extension/sidepanel/sidepanel.html`、`tests/extension-office-wiring.test.mjs`、`tests/extension-office-export-browser.test.mjs`、`tests/cloud-office-export-browser.test.mjs`、`tests/office-export.test.mjs`、`docs/05-api/manual-local-office-export-api.md`。SSOなしChromeでのlocal downloadとfixtureへのcloud POSTなしを確認し、実Word／PowerPointアプリの読込・描画は未実行と記録する。

### 2026-10-03: Office出力を認証済みhandoff後に限定

- Status: Accepted
- Decision: ユーザーの明示回答により、Word／PowerPointも既存のoutput gateを通す。guestには作成・編集を許可し、形式選択時は `outputAction=office` と `officeFormat=docx|pptx` をhandoffへ固定して、ログイン・Personal Workspace claim後に同じ形式へ戻る。認証済みsessionでは再ログインを要求しない。Office completionは既存の `finalize-pending` の operation／claim intent／draft fingerprint／cloudRef、固定staging origin・continue path・top-level tab・launch recordを照合した通知だけを受理し、一度だけlocal snapshotから生成する。料金は既存plan契約の確認に限り、Stripe／paywallは追加しない。
- Supersedes: 2026-10-03のOffice local-only no-login境界（履歴として保持）。
- Boundary: 認証前のlocal draftとキャンセル復帰、共有リンク自動OFF、画像の明示置換・黒塗り、既存PDF認証境界を維持する。暗号proofや新DB／envは追加しない。
- Evidence: `apps/extension/editor/handoff.js`、`apps/extension/editor/editor.js`、`apps/extension/background/cloud-claim.js`、`apps/extension/background/service-worker.js`、`apps/worker/src/onboarding-assets.ts`、`tests/extension-cloud-claim.test.mjs`、`tests/extension-office-wiring.test.mjs`、`docs/05-api/manual-local-office-export-api.md`、`docs/05-api/guest-onboarding-and-claim-api.md`、`docs/09-delivery/open-questions.md`。
### 2026-11-07: 自動置換なしの土台回収と旧実装の除去

- Status: Accepted
- 回収元: main `3c62ca5`を起点に、PR #279を含むPR #282 head `573b921`の最終treeを回収する。PR #280／#284とmigration 0008は含めない。
- ADR-0040を現行契約とし、製品appsから呼出しのない`capture/screenshot.js`の自動分類・overlay・HMAC割当と専用mask試験を除去する。caption・幾何allowlist、recorderのprivateValueContext、既存加工済み画像の互換表示、手動の黒塗りは保持する。
- 旧alias名のstate/browser試験は自動alias boundaryを呼ばず、入力値非収集・自動経路不在を確認する現行回帰なので保持する。semantic browser試験はraw pixel保持とcaption保護へ同期する。
- migrationは0006→0007を含む。remote適用・deploy・mergeは行わず、検証結果と未確認項目を新規Draft PRへ記録する。


## DEC-098: 製品OAuthのtransaction cookieを並行開始ごとに分離する

- Status: Accepted
- Date: 2026-10-04
- Issue: #283 / PR #284
- Decision:
  - Google／ChatGPTの各startは、providerとboundedなstateのSHA-256から導出したtransaction固有のSecure・HttpOnly・SameSite=Lax cookie名へPKCE verifier／nonceをbindする。同じproviderの二つのpending startがあっても、callbackはstateに対応するcookieだけを読む。
  - callback／errorは、そのstateから導出できるtransaction cookieだけを消去する。形式不正・未知stateでは別pending transactionのcookieを消去せず、既存のstate hash、PKCE verifier／nonce hash、consume CAS、期限、provider token検証の境界を維持する。
  - product OAuth成功時は競合するlegacy Supabase access／refresh cookieを端末から消去する。Supabase remote logoutは追加せず、成功後のproduct logoutはD1 product sessionの失効とproduct cookieの消去を既存契約どおり行う。callback失敗ではlegacy cookieを消去しない。
- Reason: 固定provider cookieの上書きで別tabのpending loginを壊したり、先行callbackのerror cleanupで後続loginを壊したりする経路を閉じる。product logout後のreloadで旧legacy accountへ戻らない状態遷移を、provider remote状態に依存せず端末cookie境界で保証する。
- Boundary: D1 schema／migration、provider登録、remote Supabase／Google／ChatGPT logout、production secret binding、実provider SSOは変更しない。state／verifier／nonce／legacy credentialのraw valueはログやD1へ保存せず、文書にも記録しない。
- Evidence: `apps/worker/src/product-auth.ts`、`apps/worker/src/index.ts`、`tests/product-auth.test.mjs`、`docs/05-api/api-contracts.md`、`docs/04-data/d1-and-storage.md`、`docs/04-data/d1-workspace-schema.md`、`docs/03-architecture/adrs/ADR-0041-product-auth-and-administrator-access.md`。

## DEC-102: D1 member routeと製品ログインroot導線を現行契約へ同期する

- Status: Accepted
- Date: 2026-10-04
- Issue: #283 / PR #284
- Decision:
  - D1 application routeのmember一覧・追加・更新は、Access／product actor、workspace固定query、active membership、owner/admin mutation境界を同じD1 repositoryで検証し、旧Supabase member handlerへfallbackしない。`GET /api/session`の`members.status`は有効化後に`ready`を返す。
  - product／Access sessionにメールがないroot shellは「アカウント」と表示し、手順書リンクをcanonical `/manuals`へ固定する。旧rootのSupabase作成入口を製品ログイン後の導線に残さず、手順書POST 405をUIから誘発しない。
  - provider passwordが無効な製品環境では、logout後もprovider-only loginを維持し、架空のメールやpassword formを表示しない。
- Reason: 実Google SSO後のrootでメール未設定表示とメンバー権限loadingが停止し、logout後にpassword formへ戻る不整合を、D1現行契約の状態・認可・canonical manual surfaceへ最小修正するため。
- Boundary: guest導線、manual新規作成API、外部staging設定、remote migration、実ユーザー操作データ、秘密値、production反映は変更しない。
- Evidence: `apps/worker/src/index.ts`、`apps/worker/src/app-assets.ts`、`tests/m3-http-d1.test.mjs`、`tests/app-auth.test.mjs`、`docs/05-api/cloudflare-access-d1-api.md`。

## DEC-104: Cloud Office画像はWorker CSP許可済みのdata URLでdecodeする

- Status: Accepted
- Date: 2026-10-04
- Issue: #283 / PR #284
- Decision: Cloud manualの画像取得は、既存のsame-origin asset fetchで得たBlobを`FileReader.readAsDataURL`でdata URLへ変換してから`Image.decode`へ渡す。Workerの`img-src 'self' data:`は維持し、`blob:`をCSPへ追加しない。Office生成は既存どおりブラウザ内で行い、asset URLへ秘密値を付加しない。
- Reason: 実Worker CSPではBlob URLが画像decodeで拒否される一方、CSPで許可済みのdata URLはdecodeできるため。data URL化は既存の画像importと同じFileReader経路で、認可・tenant境界・画像寸法・画像予算・編集済み画像のflattenを変更しない。
- Boundary: Office download helper、auth、asset保存、staging／production設定、native Officeアプリ描画はこの決定の対象外。IABのdownload event未取得は生成成功とは扱わず、CFTのdownload証跡と分離する。
- Evidence: `apps/worker/src/cloud-manual-assets.ts`、`tests/cloud-office-export-browser.test.mjs`

## DEC-103: D1 trigger加算を含むmanual保存の直接変更件数照合

- Status: Accepted
- Date: 2026-10-04
- Issue: #283 / PR #284
- Decision:
  - manual draft PATCH、claim finalize、既存manual更新claim、share snapshot作成のD1 batchでは、各DML直後に同じbatch内で`SELECT changes()`を実行し、その直接変更件数を期待値と照合する。
  - D1 `meta.changes`はtriggerによる副作用を含むため、CASの成否判定には使用しない。transaction、workspace／actor認可、再送時のcompleted receipt、途中失敗rollbackは既存契約を維持する。
- Reason: `manual_revision_sync_draft`などのtriggerがmanual rowを更新すると、remote D1の累積変更件数だけが増え、保存済みなのに409へ写像されるため。
- Boundary: migration、trigger定義、R2、Office出力、staging／production設定は変更しない。D1 batchの直接変更件数照合とそのSQLite回帰mockだけを更新する。
- Evidence: `apps/worker/src/infra/d1/d1-types.ts`、`apps/worker/src/infra/d1/cloud-manual-repository.ts`、`apps/worker/src/share-link-router.ts`、`tests/cloud-manual-c.test.mjs`、`tests/share-link-backend.test.mjs`。

## DEC-105: Product provider-onlyログインUIの可視性と状態表示

- Status: Accepted
- Date: 2026-10-04
- Issue: #283 / PR #284
- Supersession (partial): DEC-110により、下記Decisionのうち「取得失敗または不正応答でProduct sessionが未確認の場合は、既存のメール／パスワード入力へ戻す」部分だけを失効する。初回表示・再読み込みを含むprovider設定未確認時はpassword formを表示せず、日本語エラーと再試行を示す。フォームの可視性、provider数の表示、空設定時の案内、その他の境界は本決定のまま維持する。
- Decision:
  - provider設定の取得中はメール／パスワードフォームを表示せず、「ログイン方法を読み込んでいます。」と案内する。取得失敗または不正応答でProduct sessionが未確認の場合は、既存のメール／パスワード入力へ戻す。
  - `password=false` のProduct環境では `.form[hidden] { display: none; }` を明示して、`.form { display: grid; }` による実表示の上書きを防ぐ。エラーメッセージは隠しフォームの外に置き、フォームを隠している間も表示できるようにする。
  - providerが1つだけならprovider名を案内し、2つのproviderが利用できる場合だけ「または」を表示する。provider設定が空の場合は読み込み中のままにせず、利用できるログイン方法がないことと次の問い合わせ先を案内する。
- Reason: provider-only画面でのパスワードフォームの一瞬の表示、不要な区切り、provider名と案内の不一致、隠しフォーム内のエラー消失を防ぎ、ログアウト後・期限切れ後にも利用可能な認証導線を実表示するため。
- Boundary: provider登録・secret、session／API契約、Cloudflare Access、staging／production設定、AI／ChatGPT利用枠は変更しない。
- Evidence: `apps/worker/src/app-assets.ts`、`tests/app-auth.test.mjs`、`tests/product-auth-browser.test.mjs`。unit 115/115、product-auth browser 5/5、worker-runtime 71/71、Worker harness、diff-checkを確認した。`npm ci`はWindowsのnode_modules lock unlink EPERM、`npm run check`はworktree内でnpm shimの解決失敗が残るため、これらは未確認のままとする。
## DEC-106: Product provider取得失敗時の再試行表示

- Status: Accepted
- Date: 2026-10-04
- Issue: #283 / PR #284
- Supersession (partial): DEC-110により、下記Boundaryの「Product session未確認時の既存password formへの復帰」部分だけを失効する。provider設定未確認時は、Product sessionの確認状態にかかわらず初回表示・再読み込みを含めpassword formへfallbackせず、日本語エラーと再試行を示す。Product session確認済みでのprovider取得失敗時のエラー・再試行・入力値・return path保持は本決定のまま維持する。
- Decision: Product session確認済みのログイン画面で`/api/auth/providers`の非2xx応答、空応答、通信失敗が起きた場合は、provider-onlyの状態を維持したままエラーと再試行操作を表示する。再試行成功時だけprovider導線を復元し、同じ画面の入力値とURLのreturn pathを保持する。古いlogin renderの遅着応答は現在のrenderへ反映しない。
- Reason: provider取得失敗後に非表示のpassword form、空のproviderボタン、読み込み中表示が残り、Google／ChatGPTへ進めなくなる状態を解消するため。
- Boundary: Product session未確認時の既存password formへの復帰、legacy Supabase／Access認証、provider設定、API応答契約、staging／production設定は変更しない。
- Evidence: `apps/worker/src/app-assets.ts`、`tests/app-auth.test.mjs`、`tests/product-auth-browser.test.mjs`

## DEC-107: 認証資格情報の優先順位とOAuthログイン一時データの上限付き整理

- Status: Accepted
- Date: 2026-10-04
- Issue: #283 / PR #284
- Decision:
  - Worker route は request credential を環境設定の fallback より先に評価する。product cookie は不正値を含めて product route を選び、Access assertion は Access の issuer・audience・JWKS と human actor の active identity、workspace、role 認可へ進む。product cookie がなく Supabase が設定済みの legacy cookie がある場合は、Access／provider 設定が同時に存在しても Supabase password route を選び、Supabase 未設定の legacy cookie は根拠にしない。
  - OAuth start は provider、origin、return path、rate limit の拒否後にだけ、既存の `expires_at <= 現在時刻` かつ解釈可能な期限切れ transaction を最大100件削除する。削除と新規 INSERT は同一 D1 batch とし、失敗は `503 AUTH_STORAGE_UNAVAILABLE`、部分成功なしとする。未期限切れ consumed transaction、auth session、identity、workspace、既存10分期限契約は変更しない。
- Reason: Access 設定の存在だけで valid legacy session を D1 へ誤進入させず、期限切れ OAuth state の無制限蓄積を bounded cleanup で抑えながら、認証境界と結果不明時の fail-closed を保つため。
- Boundary: schema／migration、cron、retention 期間、環境変数、provider secret、remote 認証設定は追加・変更しない。
- Evidence: `apps/worker/src/index.ts`, `apps/worker/src/product-auth.ts`, `tests/product-auth.test.mjs`, `docs/05-api/api-contracts.md`, `docs/04-data/d1-and-storage.md`, `docs/04-data/d1-workspace-schema.md`, `docs/01-product/requirements-traceability.md`

## DEC-108: OAuth startのcanonical origin検証とブラウザ復帰

- Status: Accepted
- Date: 2026-10-04
- Issue: #283 / PR #284 / Codex Review 5403958304
- Decision:
  - Product OAuth startはprovider、request URLのoriginと設定済み`APP_BASE_URL`の完全一致、許可されたreturn pathを、rate limiter呼出しとD1 cleanup／INSERTより前に検証する。preview、workers.dev、その他のaliasは`400 AUTH_ORIGIN_INVALID`または入力拒否として副作用なしで停止する。
  - HTMLを要求するstart失敗は、既存のlogin画面のCSSとsecurity headersを使った日本語の復帰画面を返し、検証済みcanonical originの許可return pathだけを「元の画面へ戻る」に使う。runtime設定が未取得でも、request originが既存allowlistの正規originと一致する場合だけそのoriginを使い、aliasや未検証URLにはリンクしない。JSON clientのbodyとstatus分類は維持する。
- Reason: OAuth開始前のorigin／return境界を副作用より先に固定し、alias経由の開始とopen redirectを拒否する。ブラウザではraw JSONへ遷移させず、失敗理由と利用者の次操作を日本語で示し、同じOffice handoffへ安全に戻れるようにする。
- Boundary: callback検証、provider設定、limiter／D1の既存status分類、migration、secret、deploy、Office出力仕様は変更しない。
- Evidence: `apps/worker/src/product-auth.ts`, `apps/worker/src/index.ts`, `tests/product-auth.test.mjs`, `tests/product-auth-browser.test.mjs`, `docs/05-api/api-contracts.md`, `docs/03-architecture/adrs/ADR-0041-product-auth-and-administrator-access.md`, `docs/01-product/requirements-traceability.md`

## DEC-109: Access migration guardとmixed credentialのentry dispatch

- Status: Accepted
- Date: 2026-10-04
- Issue: #283 / PR #284 / Codex Review 5404074857
- Decision: Access migration guardはlegacy password login／refreshの503を維持し、`/api/auth/providers`の`password`をAccess設定時にfalseへ同期する。既存legacy cookieのsession／logoutはproduct cookie、Access assertion、configured legacy cookieの順で選択する。`/s/`配下の公開share viewer、token／grant API、assetだけはcredential-selected routeから独立してdispatchし、share管理APIとmanual業務routeの認証境界は維持する。
- Reason: 移行中にUIが停止中のpassword loginを案内する矛盾、legacy cookie logoutがAccess assertion要求へ誤分岐する欠陥、legacy cookieによる公開share viewerの404を同時に解消し、既存のfail-closed境界を変えないため。
- Boundary: Access／Supabase／Productのprovider設定、D1 schema、migration、外部認証、tenant query、共有OFF／token／grant認可、deployは変更しない。
- Evidence: `apps/worker/src/index.ts`, `tests/product-auth.test.mjs`, `tests/share-link-backend.test.mjs`, `docs/05-api/api-contracts.md`, `docs/01-product/requirements-traceability.md`

## DEC-110: Access logoutのlegacy cookie境界と初回provider失敗の再試行

- Status: Accepted
- Date: 2026-10-04
- Issue: #283 / PR #284 / Codex Review 5404149929
- Decision:
  - Access assertionを伴うlogoutはAccess assertionの検証成功後だけ`__Host-mm_access`／`__Host-mm_refresh`を削除する。invalid assertion、検証障害、途中失敗ではlegacy cookieを削除しない。product cookieの優先とSupabase logoutの署名検証境界は維持する。
  - 初回表示・再読み込みを含むprovider設定未確認状態ではpassword formへfallbackしない。`/api/auth/providers`の成功応答で`password: true`を確認した場合だけpassword formを表示し、失敗時は日本語エラーと再試行を示す。再試行ではrender世代、入力値、return path、focusを維持する。
- Reason: Access logout後のreloadでlegacy accountが復活する競合と、provider設定障害をpassword対応済みと誤認して停止中backendへ送る初回UIを解消するため。
- Boundary: Supabase remote logout、provider設定、D1 schema、migration、環境変数、依存、Access設定、production／staging反映は変更しない。
- Evidence: `apps/worker/src/index.ts`, `apps/worker/src/app-assets.ts`, `tests/product-auth.test.mjs`, `tests/app-auth.test.mjs`, `tests/product-auth-browser.test.mjs`, `docs/05-api/api-contracts.md`, `docs/05-api/cloudflare-access-d1-api.md`, `docs/01-product/requirements-traceability.md`


## PR #287: 製品ログイン再訪と入力フォーカスの復帰境界

- Status: Accepted
- Date: 2026-11-07
- Issue: #283 / PR #287 / review comments 4501953348・4501953350
- Decision: 製品認証のHTML `/manuals` 再訪だけを固定ログイン先へ戻し、APIの401・権限拒否・storage障害は保持する。provider再取得成功時は表示済みpasswordフォームのフォーカスと入力を保持し、初回表示だけ初期フォーカスを置く。
- Reason: ブックマーク再訪時のJSON行止まりと、遅いprovider応答でpassword入力先が可視email欄へ移る不具合を解消する。認証fallbackやcookie境界は緩めない。
- Evidence: `tests/product-auth.test.mjs`、`tests/app-auth.test.mjs`。local書込み障害のため保存済みGit sourceをメモリ上で検証し、GitHub保存後のCIと最新SHAレビューを別確認する。

### 2026-11-08: PR #280の状態・回復UIを現行契約へ回収

- Status: Accepted
- Decision: #280 `a44dde8..f750a3d` のUI hunkだけを認証base `cc83e1a` へ適合させる。開始・終了・復旧のbusy制御、実scroll領域への追従、選択目次の復帰、欠落下書き、一覧loading/error/retry、共有読者とLPを対象とする。期限切れhandoffは旧操作を再送せず、原本から新しく始める既存境界を番号付きで案内する。
- Boundary: ADR-0040の無加工画像＋利用者確認＋手動編集、ADR-0041の製品認証とOffice復帰を正とする。旧自動mask/alias文言・workflowを移植しない。#280独自のDEC-091番号は現行認証・復帰決定と衝突するため採番を流用しない。新しい依存・env・DB・権限・認証方式を追加しない。
- Verification: [全画面品質台帳](../02-ux/all-screen-quality-matrix.md)の合成表示・native記録・保存認可・lab/PDFを分ける。受賞、全画面の点数合格、field性能、remote SSO成功は今回の自動試験から主張しない。

### 2026-11-08: 共有応答待ちとクラウド画像編集の排他

- Status: Accepted
- 対象: PR #285、review comment `4503895303`。
- Decision: 共有作成・停止の既存`shareBusy`が有効な間は、共通入口`openCloudImageEditor`で画像編集を開始せず日本語で案内する。共有パネルを閉じても排他を維持し、共有応答後は既存finallyによる解除に従う。
- Reason: 共有成功時の`renderDetail`が画像編集dialogを破棄すると、未適用の編集と`activeCloudImageEditor`の寿命が不整合になる。既存の画像編集中の共有開始抑止と組み合わせ、再描画の延期や新しい状態管理を追加せず競合を防ぐ。
- Boundary: 共有API、認証・保存契約、自動マスキングには変更を加えない。遅延POST／DELETEの実ブラウザ回帰で編集開始拒否と応答後の継続操作を確認する。

### 2026-11-08: クラウド一覧の再試行失敗後のフォーカス復帰

- Status: Accepted
- 対象: PR #288、review comment `4504498692`。
- Decision: `loadManuals`開始時に一覧内のフォーカスを記録し、再失敗後に新しく描画した再試行ボタンへ復帰する。既存popupの`hadFocus`／`focusUnclaimed`と同じ条件で、応答時にフォーカスがbody・元要素・未設定の場合だけ`preventScroll`付きで戻す。検索欄など別要素へ移った場合と初回取得失敗では自動復帰しない。
- Reason: 読み込み表示で元のボタンを削除しても、Enter／Spaceで連続して再試行できるようにする。既存のrequest serialによる古い応答破棄を維持し、新しい共通モジュールやグローバル状態は追加しない。
- Verification: `tests/cloud-manual-ui-browser.test.mjs`の合成APIによる遅延503と実Chromiumで、連続再試行・待機中の検索欄のフォーカス保持を検証する。


### 2026-11-08: 保存準備画面の明示確認と初回一覧CTA（#272／#232）

- Status: Accepted
- Decision: prepareとfingerprint照合後、新規送信・pending再送の直前に保存サマリーと「この内容で保存する」／「やめる」を挟む。確定済みclaim回収は従来どおり継続する。待機でTTLを延長せず既存write検査を再実行し、準備・確認中は同一ページの二重起動を防ぐ。未知コードを画面へ出さず、日本語の復旧案内へ変換する。
- Reason: 保存する対象と目的を利用者が確認してから送信し、取消時もlocal下書きから再操作できるようにする。タイトルだけをtextContentで表示し、本文・画像・内部識別情報の表示は追加しない。
- Scope: Web一覧の編集可能な空状態は既存フォームへ移動する主CTAを追加する。#231の分割は、この変更が一覧renderとイベント結線に閉じるため見送る。拡張実装、handoff schema、API、D1、依存、環境変数は変更しない。自動マスキング・自動置換を再導入しない。

### 2026-11-08: 初回導線のワークスペース説明（#232／232-4）

- Status: Accepted
- Decision: ユーザー承認済みの2026-11-08決定として、「ワークスペース」の用語を維持し、保存準備画面introの初出だけに「手順書を保存する場所です」と括弧書きで添える。保存／共有の静的HTMLとOffice出力時の差し替え文の両方に適用する。
- Reason: 初回利用者が保存先の意味を理解できるようにし、通常画面の全体リネームや説明の反復を避ける。Issue #232の一般的な内部語彙非露出方針のうち、ワークスペースを隠す部分だけを本決定で具体化する。revision／entitlement等の内部用語の非露出は維持する。
- Boundary: 手順ステップ・保存確認サマリー・通常画面の文言は変更しない。共通資産hashの版定数だけを実内容へ同期し、API・イベント・認証・DB・拡張・brand-siteは変更しない。
- Verification: onboarding unitで既定HTML1回・Office差し替え・通常asset非露出、既存browser回帰で保存・共有復旧・Word・PowerPoint表示時の1回とサマリー非露出を確認する。

## DEC-111: 拡張なしの受入用サンプルはブラウザ内の閲覧に限定する

- Status: Partially Superseded
- Date: 2026-11-08
- Decision: 主目的をMuseのChrome拡張なしでのWebエディタ受入テストに限定し、`/manuals/sample`から認証不要で合成fixtureを通常エディタの`detailData`／`editorState`へ投入する。段階Aのmode権限は編集・write・出力を許可しない。タイトル・手順文・順序・削除・画像差し替え・保存・共有・PDF／Office出力を制限し、サンプル明示をtoolbarと画像拡大内に出す。
- Boundary: 固定fixtureと同梱PNGの表示だけでブラウザ内完結とし、D1/R2にguest content、workspace、revision、assetを作らないためADR-0032の境界内である。ADR-0032本文は変更しない。新規API、migration、analytics、外部AI、自動置換を追加しない。API共通呼出しとworkspace URL構築をmodeで拒否し、個別の編集・保存・共有・出力入口にもgateを置く。通常モードの認証・認可は維持する。
- Entry: ログイン画面と手順書0件の空状態にだけ「サンプルを見る」を添える。空状態の現行cloud版と既存app shell版を揃え、検索0件・取得失敗・既存手順書のある一覧やLPには置かない。
- Next: 段階Bの編集可能化・ローカル保持・認証後の引き継ぎは別の範囲決定と検証を要する。段階Aのfixture投入経路を再利用できるが、write権限の開放や匿名保存は含まない。
- Evidence: `manual-sample-assets.ts`、`cloud-manual-assets.ts`、`tests/manual-sample.test.mjs`、`tests/manual-sample-browser.test.mjs`、[実施報告書](sample-mode-stage-a-2026-11-08.md)。

## DEC-115: 登録後のサンプルはPersonal Workspaceへ明示操作で正規保存する

- Status: Accepted
- Date: 2026-11-08
- Decision: 段階Dは認証済みのactive Personal Workspace作成者かつactive owner本人に限定し、本文なしの`POST /api/workspaces/{workspaceId}/sample-manual`で固定6手順・同梱PNG 3枚を通常のstaged asset + finalize claim経路へ投入する。予約operation prefix `sample_manual_v1_`はサーバー専用とし、公開claimのoperation検証から拒否する。既存completed claimの未アーカイブmanualは`alreadySeeded`で同じIDを返し、改名・編集後も再作成しない。期限切れpendingをexpiredへ確定し、workspaceと直前intent IDから次operationを決定する。同時実行・途中失敗・応答消失も単一manualと3 assetへ収束させる。
- Boundary: 呼出し元の資格情報を転送しない新規RequestでASSETS bindingから固定対応の同梱PNGだけを読み、private R2へ保存する。認証・same-origin・Worker認可・workspace固定queryとD1制約を維持する。ADR-0032に対する認証済みworkspaceへの正規保存であり、guest contentのサーバー保存ではない。DEC-111の公開閲覧専用routeは維持する。通常手順書のアーカイブはowner/admin/editorだけが`expectedUpdatedAt`のCASで`status`と`archived_at`を変え、migration 0010の`manual_archive_events`へ同じD1 batch内でappend-only監査を記録する。監査scope triggerと既存id／manual_idへのINSERT置換・更新・削除拒否を設け、revision・step・assetを保持する。保存済みサンプルのアーカイブ後に限り次のサンプルを投入できる。復元・物理削除は今回有効化しない。
- Entry: cloud一覧の0件空状態と常設panelの2入口に「サンプルを自分のワークスペースに入れる」を設ける。自動投入しない。二重送信、未保存編集、保存・画像・共有処理中をguardし、取り込み中の編集・遷移では`preserveDetail`で詳細を保持する。失敗・結果不明は同じボタンから再試行し、一覧と詳細の`isSample`で「サンプル」を明示する。
- Next: Museが最新SHAのCI・正式Codex Review・threadと実操作を照合する。merge、deploy、remote migration適用、公開設定の変更は別ゲートとする。
- Evidence: `cloud-manual-router.ts`、`infra/d1/cloud-manual-repository.ts`、`cloud-manual-assets.ts`、`migrations/0010_d1_manual_archive_events.sql`、`tests/cloud-manual-c.test.mjs`、`tests/sample-manual-import-ui.test.mjs`、`tests/sample-manual-import-browser.test.mjs`、[段階D報告書](sample-mode-stage-d-2026-11-08.md)。

### 2026-11-08: PR #270 仕分け(b)の文言改善

- Status: Accepted
- Decision: [PR #270の仕分けコメント](https://github.com/hozuo0906/meccha-manual/pull/270#issuecomment-6720273201)の(b)だけを現行main `ec6b8db`へ適合する。一覧・詳細の空状態と読込再試行、記録開始ボタン、記録・復元・終了・取消の指定された失敗案内、画像表示・保存失敗、共有閲覧ボタン、保存成功とAPI文書の用語を揃える。
- Reason: 結果不明時に記録保持を断定せず、確認対象と次の操作を日本語で案内する。backgroundからpopup／sidepanelへ表示される終了失敗の2文言も同じ範囲に含める。
- Boundary: 仕様・挙動・認可・保存処理を変更しない。撮影時の自動画像加工を示す表現は採用せず、ADR-0040の無加工画像・利用者確認・手動編集を維持する。(a)の到達済み項目、privacy-note、cloud一覧の空状態ガイド、進行中の記録状態表示、過去の履歴は変更しない。
- Evidence: [実施報告書](pr270-wording-b-2026-11-08.md)。表示文言を参照する既存テストと資産hash・共有画像編集の生成物を同期する。

## DEC-117: レガシーのアーカイブ済み一覧から既存の復元UIへ接続する

- Status: Accepted
- Date: 2026-11-09
- Decision: 監督判断により、レガシーのmanual-router / manual-edit-routerとapp UIだけを対象に、通常の手順書一覧へ「アーカイブ済み」のリンクまたは切替を追加する。アーカイブ済みだけの専用取得経路で一覧を表示し、対象を開くと既存詳細画面とDEC-116の復元UIへ接続する。認証・workspace所属・ロールの境界は通常一覧と同じとし、他workspaceの手順書を返さない。
- Boundary: 通常一覧の`archived_at=is.null`、既存の復元RPC／UIを維持する。新しい復元経路、新規依存・環境変数は追加しない。D1実装は変更せず、D1の復元・専用取得入口、物理削除・自動削除はOQ-028に残す。
- 失効関係: ADR-0042とDEC-116の「通常UIのアーカイブ一覧・専用取得入口は未決」という設計上の保留だけを本決定で解消する。実装済み・到達可能という意味ではない。
- 第1ラウンドの停止記録: base `9621b5bf55e01588ca65c2ee83810c1dbff5c796`の`manuals_select_members` RLSは`archived_at IS NULL`を必須とし、`get_manual_edit_detail`も同じ条件で除外する。revision／stepのRLSもarchivedを除外する。既存の利用者sessionを使うWorker変更だけでは一覧・詳細を取得できないため、当時のDB変更禁止指示に従って停止した。
- 第2ラウンドの方式決定（2026-11-09）: 監督の明示指示により、専用読み取りRPC `list_archived_manuals(target_workspace_id)` と `get_archived_manual_detail(target_workspace_id, target_manual_id)` をmigration `202608180004_phase2_archived_manual_read.sql`で新設する。テーブル定義・既存SELECT RLS・通常詳細RPCは変更しない。第1ラウンドのmigration追加禁止と実装停止は、この範囲について解除する。
- 認可と根拠: 両RPCは`SECURITY DEFINER`、`STABLE`、空の`search_path`を使い、完全修飾名で参照する。`SECURITY INVOKER`では既存RLSがarchivedと本文を隠すため取得できない。関数所有者権限で読み取る分、関数内で`auth.uid()`と`has_workspace_role`によるactiveなworkspace所属・owner/admin/editor/viewerを必須にし、workspaceと`status = 'archived' AND archived_at IS NOT NULL`を固定する。非member・所属解除・招待中は一覧空／詳細null。PUBLIC・anonのEXECUTEをrevokeしauthenticatedだけに許可する。閲覧にviewerを含め、復元は既存owner/admin/editorだけとする。Workerは既存の利用者access token＋anon keyを使い、迂回用資格情報を追加しない。
- Evidence: [調査・第2／第3ラウンド実施報告](archived-list-entry-2026-11-09.md)。Workerの専用一覧・詳細とUI接続に加え、専用読み取りSQL negative test、Manual Edit API workflow配線、API／UX・認可境界・トレーサビリティの同期がローカル差分として存在する。実DB実行、実ブラウザ通し検証、CI／正式Review、GitHub保存は未実施で、機能全体の受入完了とはしない。

## DEC-116: 手順書のアーカイブからの復元を先に有効化する

- Status: Accepted
- Date: 2026-11-08
- Decision: [ADR-0042](../03-architecture/adrs/ADR-0042-manual-restore-from-archive.md)に従い、archivedかつarchived_atありの手順書をowner/admin/editorがCAS付きRPCで復元する。最新manual.archived監査のpreviousStatusへ正確に戻し、記録なし・不正値・同時刻の矛盾は拒否する。manual.restoredにrestoredStatusとrevision pointerを監査する。
- Boundary: revision・手順・asset・共有リンクは変更しない。失効していない期限内リンクは再び有効になるためUI確認に明示する。物理削除・自動削除は破壊的操作であり、復元可能性が削除設計の前提条件だったため、復元を先に提供する。削除の猶予・参照順序・監査保持・再試行はOQ-028の未解決として残す。削除無効の間は無期限保持・復元期限なし。通常一覧・詳細の取得境界、RLS、D1実装は変更しない。
- Verification: SQLの状態復帰・監査・CAS・role・tenant越境・二重復元・監査不明、WorkerのRPC／入力／認証／method境界、UIの編集禁止・確認／取消・再読込を回帰対象にする。通常UIのarchived取得入口は未決としてOQ-028へ残す。
## DEC-114: Teamの管理責任者移管を専用フローで許可する

- Status: Accepted
- Date: 2026-11-08
- 対象: FR-003、AC-007/008/009/014、D1メンバーAPI。DEC-112は保存先名表示（PR #293）、DEC-114はサンプル段階B（PR #294）で使用済みのため、本決定はDEC-114とする。
- Decision: active identityかつactive owner本人だけが、同じactiveなstandard workspaceのactive identity・active membershipを持つadmin/editor/viewerへ移管できる。自己移管、既存owner、非メンバー、removed/invited、disabled identity、Personal Workspaceを拒否する。対象をownerへ昇格し、元ownerをadminへ降格する。
- Atomicity: migration `0009_d1_owner_transfer.sql`のworkspace単位permitを、発行→対象昇格→元owner降格→監査→削除の順で1回のD1 batch内だけに置く。事前照会はエラー分類用とし、permit発行SQLのEXISTS fenceと昇格triggerで認可を再照合する。各DML直後に`changes() = 1`をSQL assertionで検証し、0件はJSON関数の例外でbatch全体をrollbackする。SELECTは`changes()`を変えないため、監査の`changes() = 1`条件も維持する。返却結果のsuccess・runCount・直接件数も検証する。結果不明時は自動再送せず一覧を再取得する。
- DB境界: 有効permitなしのUPDATE昇格は引き続きDBが拒否する。last-owner保護のowner_loss_update/deleteとidentity_disable_last_ownerは変更しない。DB writerは信頼境界内であり、permitをHTTPや汎用SQL入口へ公開しない。
- Audit: actionは既存CHECK閉集合の`member.updated`、actorは元owner、target_application_idは新owner、metadataは既存AUDIT_METADATAとする。テーブル再構築やaction追加を避け、原子的な権限変更1回の監査として記録する。専用actionやmetadataから移管だけを識別する機能は追加しない。
- UX: DEC-046に従い対象と「対象が管理責任者になり、自分は管理者になる」影響をwindow.confirmで確認してPOSTする。保存中の排他、認証世代照合、同一ユーザーの結果再照合と別ユーザーへの遅着破棄は既存の共通メンバー変更処理を使う。成功後は一覧を再取得し、旧ownerに再移管ボタンを表示しない。
- 失効関係: DEC-045の「専用移管フローがAcceptedになるまで移管を拒否する」部分を本決定で置換する。通常add/updateのowner付与・変更拒否、招待メールを送信しない方針、本人発行参加コード（DEC-047）は維持する。Supabase/Postgres baselineへ移管機能は追加しない。
- Verification: `tests/d1-workspace.test.mjs`、`tests/m3-http-d1.test.mjs`、`tests/d1-binding.test.mjs`、`tests/app-auth.test.mjs`。結果・未実行・rollbackは[実施報告書](owner-transfer-2026-11-08.md)を参照する。
## DEC-113: サンプルの文章・手順編集をタブ内メモリだけで許可する

- Status: Accepted
- Date: 2026-11-08
- Decision: DEC-111の段階Aのmode権限のうちcanEditだけをtrueへ緩め、canWrite／canOutputはfalseを維持する。通常エディタのタイトル・説明・手順タイトル／手順文、画像なし手順の追加（上限200件）・削除・ボタン／Alt+矢印の並べ替え、メモリ内undo／redoを許可する。主目的は監督によるChrome拡張なしの編集操作の受入テスト。
- Lifetime: 編集内容はタブ内メモリだけに保持し、ページを離れると消える旨を画面に明示する。読み直しは未保存変更の破棄確認後にfixtureを再投入し、履歴も初期化する。サーバーのopenManual経路へ進まず、localStorage／IndexedDB等への保持も追加しない。
- Boundary: 保存・共有作成／停止・PDF／Office出力は引き続き禁止し、保存入口はsaveManualを呼ばずアカウント登録／ログインが必要な旨を案内する。共有・出力は無効化と案内を維持する。画像差し替え・注釈・切り抜き等のローカル画像編集全般とチームの見た目は起動させない。共通json／workspacePathのrequireCloudWriteと各入口のgateを併用し、全API read／writeを0回に保つ。guest content・workspace・revision・assetをD1/R2へ作らず、ADR-0032本文と境界、通常cloudの挙動は維持する。
- Scope: 新規API、migration、依存、環境変数、analytics、拡張製品コード、LPの変更はない。登録案内からの認証や編集内容の引き継ぎも追加しない。ローカル画像編集は追加1〜2実装日規模の別段、形態D（認証後引き継ぎ）は所有権・期限・復旧契約の決定後に別見積もりとする。計画用概算であり完了時刻を約束しない。
- Supersedes: DEC-111の編集禁止と段階B未実施の部分だけを置き換え、入口・fixture・認証／永続化境界は維持する。
- Evidence: `cloud-manual-assets.ts`、`tests/manual-sample.test.mjs`、`tests/manual-sample-browser.test.mjs`、[段階B実施報告書](sample-mode-stage-b-2026-11-08.md)。
## DEC-112: 保存確認に認可済み保存名を表示し、未知の状態・種類を日本語へ統一する

- Status: Accepted
- Date: 2026-11-08
- Decision: bootstrapの応答を`{ status, workspaceId, workspaceName, createdIdentity }`へ拡張する。operationのworkspace IDと既存`authorized`述語（actor本人のactive Personal Workspaceとactive owner membership）で固定された行だけへJOINし、現在のDB保存名を返す。再送でも同じ認可を通し、改名後は同じ／別operationIdとも現在名を返す。名前をoperationへ複製しない。
- UX: bootstrap完了後・送信確認前のサマリーに「保存先：{workspaceName}」をtextContentで表示する。空・欠落時や既存手順書の更新先がbootstrap先と異なる場合は隠し、別保存先名を補完しない。保存・共有・Officeで条件を共通化し、結果回収でbootstrapを追加しない。先行の「APIが名前を返さないため表示しない」判断は本決定で置き換える。
- Display: manual状態5値の表示は維持し、一覧と基本情報で単一の解決関数を使い、辞書外は「状態不明」とする。手順種別4値もカード／プレビューで解決を統一し、辞書外は画面の「種類」に合わせ「種類不明」とする。継承プロパティを除き辞書のown keyだけを許す。操作種別は固定辞書のoption生成だけ、workspace権限の直接参照は固定配列またはvalidWorkspaceMembersPayloadのallowlist通過後だけであり、欠陥のない箇所は変更しない。
- Boundary: D1 schema／migration／制約、認証、許可workspace、claim契約、拡張製品コード、依存、環境変数を変更しない。自動マスキング／自動置換や外部AIを追加しない。#231のapp-assets分割は表示解決の局所変更に不要なため対象外とする。
- Evidence: `tests/onboarding-bootstrap.test.mjs`、`tests/onboarding-bootstrap-mutation.test.mjs`、`tests/onboarding-ui-browser.test.mjs`、`tests/manual-editor-ui.test.mjs`、[実施報告書](acceptance-display-fixes-2026-11-08.md)。

## DEC-118: 到達不能なDiscord interactions実装を撤去する

- Status: Accepted
- Date: 2026-11-10
- Decision: `apps/worker/src/index.ts` の到達不能なinteractions実ハンドラと専用の署名・timestamp・allowlist・replay・危険語検知・コマンド・Issue作成・PR操作・followup処理、専用定数・型を撤去する。撤去前の全体参照検索で、実処理は他用途から呼ばれていないことを確認した。
- Boundary: `DISABLED_CALLBACK_PATHS` による2 exact POSTの `503 CALLBACK_MIGRATION_IN_PROGRESS` と別methodの405を維持する。`splitCsv` と `allowUnscopedDiscordCommands` は `/health/config` で使用中のため残し、診断の応答形状・意味を変えない。通知Webhook、休眠登録workflow・スクリプト、Wrangler binding、env宣言、DB・認証・共有・Phase 2振り分け順は変更しない。KV実データは未確認で、設定撤去はスライス3へ残す。
- Tests: B4を両入口×2 callback pathの503スタブ確認へ縮小し、同ファイルの既存Access認証ケースと別ファイルの詳細runtime／mutation試験は保持する。既存checkerのうち撤去実装の文字列必須検査だけを除去し、他の品質ゲートは維持する。
- 失効関係: DEC-016／DEC-019／DEC-021とADR-0012のうち、移行前interactions実処理が現存する前提だけを置き換える。通知・直接merge禁止・一般承認境界とC1再実装時の署名／atomic receipt/work／recovery契約、OQ-031・Bypass OFFは維持する。復活・有効化は本決定で承認しない。
- Evidence: [実施報告書](refactor-slice1-discord-removal-2026-11-10.md)。ユーザー指定によりcommit・push・PR作成は監督が行い、今回は作業ツリーに成果物を残す。

## DEC-119: 画面遷移前の操作を残し、画像を確認しながら手順書を仕上げる

- Status: Accepted
- Date: 2026-12-27
- 対象は限定配布の拡張 0.2.0 と Web の記録案内・編集・閲覧・印刷。前提は ADR-0031、ADR-0032、ADR-0040。
- 理由は、クリックで画面が遷移すると操作元を撮れず、何を押したか分からない下書きになるため。クリックの遅延や再実行を避け、記録中だけ同一タブの安定した画像を最大1枚、最長8秒、Service Worker のメモリに置く。開始前・一時停止中の先読み、常時のサイト権限、外部 AI への送信は認めない。照合に失敗した画像を操作元にしない。
- 記録後は遷移途中の画面を利用者が選んで外せる。自動削除しない。確認済みの画像、最後の結果、編集した手順は整理候補から除く。各画像の確認は描画後の明示操作とし、確認結果の保存が成功したときだけ次へ進める。
- 画像編集の途中に別の手順が並び替わる事故を防ぐため、画像を開いている間は目次からの変更を止める。目次が狭いときも対象行を表示し、プレビューから編集に移ったときは説明欄を見える位置に置く。表示の切り替えで保存は発生しない。
- 元の作業記録を残しつつ担当業務に必要な手順をまとめられるよう、別の下書きへの選択複製を許す。新規 ID で端末に追記し、不要な画像やクラウド参照は持ち込まない。要確認状態を引き継ぎ、出力時に従来と同じ保護を適用する。
- 同じ下書きの古いタブが黒塗りを巻き戻さないよう、端末の版を保存・複製と同じトランザクション内で照合する。手順選択と拡大だけでは本文を保存しない。画像欠落と文章のみの手順は区別し、複製先で文章だけにする場合は明示選択を求める。
- 一覧から手順数を減らす案を確認し、定型文だけを「です・ます」調に変えた新規の下書きを作れる。選択欄の種類は非機微の固定7分類に限定し、記録時に入力値や個々の選択肢を操作文に使わない。作者がまとめる画面で明示した任意の項目名は、選択中の手順を複製するときに限り新しい文に反映する。手順書には操作文のみを反映し、分類コードは渡さない。予定された Office 出力を別のタブの確認操作で取り消さないよう、出力前の確認だけでは本文の版を更新しない。
- スマホ縦では390 × 844を目標にする。サイドパネルによる最小幅が繰り返し実測される場合に限り、480pxまでの縦表示を許す。記録開始時の実測値を表示する。全モードで既存の復元契約を維持する。
- 詳細は[操作記録と編集の契約](../05-api/extension-recording-and-review.md)、[端末Office出力契約](../05-api/manual-local-office-export-api.md)、[限定配布版の検証](brave-recording-2026-12-27.md)を参照。商用公開、ストア配布、課金、認証方式、D1 schema、R2 policy、Product Event の変更を含まない。

## DEC-120 保存先の確定と、保存済みの版からの出力

- Status: Accepted
- Date: 2026-12-27
- 別タブでログイン中のアカウントが変わると、確認した保存先と実際の保存先が違う場合がある。新規の claim intent には確認した `expectedWorkspaceId` を必須とする。認証中の本人の有効な個人ワークスペースとサーバーで照合し、宛先を確定できない旧画面からの新規保存は止める。既存の手順書の更新は従来どおり保存先と期待する版を指定する。
- 保存先の確認後に本文の版や更新対象が変わったときは送信しない。本文受信の前と処理時に認可する。確定結果の再送にも同じ認可を適用する。
- 保存結果が分からないまま本文や出力形式が変わった場合に、前回の結果だけを照会できる。新しい内容を送らず、前回の版を出力せず、両方を保持する。結果を確定できるまで次の書込みを開始しない。
- 拡張の PDF 出力は認証と保存確認の後、確定した手順書を Web の印刷プレビューで開く。開く前と印刷ボタンを押したときに最新版と権限を確認する。共有リンクを作らず、印刷先とファイル保存は利用者がブラウザで決定する。
- 詳細は [ゲストの保存・出力契約](../05-api/guest-onboarding-and-claim-api.md) に従う。認証方式、課金、外部 AI、DB スキーマ、拡張権限に変更はない。

## DEC-121 記録先の確認と、作者が確定する情報の保護

- Status: Accepted
- Date: 2026-12-27
- 拡張 0.2.0 では、記録先を離れたときに明示して元のタブに戻る操作を用意する。記録先を自動で替えない。操作0件の終了時に現在の画面を残す場合は、対象タブで記録中に作者が選択する。再開前の指定や別の記録の指定は使わない。再試行では撮り直さない。
- DEC-119 の複製時の項目名補完に加え、元の下書きや画像確認済みの下書きでも、作者の明示操作で定型文を整えられる。入力値を記録せず、画像から推定もしない。作者が選択肢や確認点を補い、変更する文を確認し、一括で取り消せる。独自の説明や注釈、画像の確認状態を保持する。詳細は [操作記録と編集の契約](../05-api/extension-recording-and-review.md) に従う。
- DEC-120 の保存先照合を行わない旧 Web が稼働している間も、拡張から原稿を受け取れないようにする。拡張 0.2.0 は準備通知・内容取得・結果回収・完了を含めて v2 に固定し、古い通信方式に切り替えない。新しい Web で旧拡張を受け付ける場合も保存先の確認とサーバー照合を維持する。利用者に旧画面での送信停止と端末に原本が残ることを示す。
- 拡張の共有前に0手順なら最初の手順の追加を案内する。画像の修正や操作文の追記から同じ形式の確認画面に戻れる。修正や復帰だけでは送信しない。
- Web で開いた手順書を Word・PowerPoint に出力する時点でも、現在の本人の個人領域と保存版・権限を照合する。画像がない場合も必要。出力は編集中の内容を含む。権限を失った場合は保護対象の表示を閉じる。通信障害、版の相違では入力を保ち、出力を中止する。
- [保存・出力契約](../05-api/guest-onboarding-and-claim-api.md) と [検証結果](brave-recording-2026-12-27.md) を参照。共有への同意、認証、課金、拡張の権限、DB スキーマ、計測イベントの範囲を広げない。

## DEC-122 端末内のプレビューで手順を試す

- Status: Accepted
- Date: 2026-12-27
- 作成者が操作箇所と説明の対応を確かめられるよう、拡張のプレビューで「操作を練習」を選べる。画像の囲み枠を使い、実際の予約や設定は変更しない。対象サイトの読み込みや操作、DOM の探索、入力値の再現は行わない。
- 表示には通常のプレビューで描画した画像を使う。画像が取得できなければ枠を出さず、手順の説明と前後移動を残す。仮の画像や未加工の元画像に置き換えない。
- 練習の進行はプレビューを閉じるまでの表示情報。原稿、注釈、画像の確認状態、保存・出力、共有権限は変更せず、学習結果を保存・送信しない。[操作記録と編集の契約](../05-api/extension-recording-and-review.md) と [UX 原則](../02-ux/experience-principles.md) を参照。

## DEC-123 共有された画像の上で操作箇所を確認する

- Status: Accepted
- Date: 2026-12-27
- 読者が業務データを変更せずに操作の順番を確認できるよう、認可された共有画面で任意の練習を提供する。表示した囲み枠を使い、元サイトへ移動せず、入力や選択を実行しない。元の手順を読み直す場合と、未操作の箇所だけを練習する場合を分ける。
- 共有リンクの既定値、公開版、閲覧許可の期間、印刷・編集の権限を変えない。画像やロゴの取得で同じ表示の権限拒否が分かったときは、表示済みの画像を含めて閉じる。認可を確認できる前の練習、結果の記録、受講者の追跡は行わない。
- [共有閲覧の契約](../03-architecture/adrs/ADR-0034-share-link-snapshot-and-grant.md) と [UX 原則](../02-ux/experience-principles.md) に従う。回帰は `tests/share-viewer-browser.test.mjs` で、画像の再取得、失効、遅延応答、タブ復帰、操作の重複と中断、印刷時の表示を確認する。

## DEC-124 編集中の手順と操作箇所を見失わないための表示

- Status: Accepted
- Date: 2026-12-27
- 端末と Web で同じ番号・文字列検索規則を使う。端末の目次は入力中に各行を保持し、画像更新後の再編集・移動は手順 ID で現行データを引き直す。検索語・候補・一時フォーカスを手順書、URL、計測に含めない。拡張 0.2.1 と 0.2.0 の引き継ぎ形式と権限は同じ。
- 2026-12-28 の追加検証で、画像処理中の別の入力がまとめて取り消される問題を確認した。画像変更の履歴は端末への書き込みが成功し、画面の原稿へ反映する直前に作る。並行した編集の履歴には同じ手順の同じ版だけを対象に、処理が終わった時点で元の状態か失敗と復帰手段を反映する。この履歴はタブ内に限る。
- 記録の終了から次の編集へ進むときは、終了応答で確定した ID と一覧から選んだ ID を分ける。タブを開けない場合は選んだ場所で再試行する。画面を閉じて ID が不明になったら一覧から選び直す。
- 確認ボタンは次の画像が届くと同じ位置に描き直される。1回の二重押下や長押しで、次の画像の確認、本文変更、別の画面の操作が起きないようにする。入力位置や連打の時刻は画面内での判定に限り、記録・保存・送信しない。画像の確認と練習の達成は区別する。
- 未保存の Web 版の PDF を選んだ場合、明示的な保存操作と結果確認を経て PDF ボタンに戻す。出力の自動実行はしない。競合時は入力を残し、別タブで最新版を確認する方法を伝える。共有画面での画像エラーは番号と再読込の場所を案内する。移動と再取得は別操作とする。
- 下書きは選択した名前の末尾を読めるようにする。編集中は画面内の空きに応じて、現在の操作文と個別編集を優先し、一括文案の操作を手順メニューに移す。どの入口からも同じ入力と履歴を利用する。拡大図の位置は枠の形から決め、横長の枠では読者自身が中央や右側にも移せるようにする。左右の切替だけでは操作の達成と見なさない。
- 表示している手順の編集と、記録した定型文の候補を見直す操作を分ける。候補は別の手順に1件だけある場合もあるため、入口には候補数、反映前には実際に変更する手順数を示す。文案の状態は「現在」と「変更案」で示す。同じ件数の通知を繰り返さない。記録文の抽出・反映条件は変えない。
- 小さい画面の「保存」は、保存先が既にある場合は「更新」と表示する。保存操作の種別はクラウド参照から決め、一時的な操作説明と切り離す。表示した文字を読み上げ名にも残す。Web は手順番号と説明、共有の必須指定を表示するラベルから入力欄の名前を得る。保存先の判定とパスコードの条件は変えない。
- 画像の調整中に画面幅を変えて元の操作が隠れた場合、キャンセル時には同じ手順の「画像を編集」に戻す。練習では、選択欄を開かずに枠を押せば進むことを示し、狭い画面の「練習」「再開」も縦横44px以上にする。
- 練習中の横長の枠には、画面に拡大している範囲を元の枠に沿って示す。目印は切替操作に合わせて160ミリ秒で移動し、動き軽減と強制配色では即座に切り替える。対象の座標、押せる範囲、画像、進捗は変えない。プレビュー内の中断と、編集へ戻って練習が終わることを区別して案内する。
- 状態の変化は数字・文章・枠で示す。並べ替え時には入れ替わる行だけを短時間動かす。端末の動き軽減を優先し、移動のために画像・手順書を複製しない。操作練習では手順番号と操作箇所の達成数を区別し、その時点の対象枠を拡大する。
- 保存結果の再確認中も、画面と実際の操作可否を一致させる。拡張に照会を始めた時点で前の失敗案内を確認中の表示へ切り替え、ボタンの再操作を止める。認証、保存の再開条件、共有、再送の可否は変えない。
- 実装は既存の DOM・CSS・Web Animations API とビルド手段を使う。外部コードの配信や新規実行依存、API、権限、DB、保存形式、認証、料金の変更はない。[設計の参考元と検証](business-editing-2026-12-27.md)、[操作契約](../05-api/extension-recording-and-review.md)を参照。

## DEC-125 長い目次から本文に進む操作と、初回の説明編集

- Status: Accepted
- Date: 2026-12-28
- 拡張のプレビューで、キーボードで練習を始めてから最初の枠まで、8手順で Tab が10回、200手順で202回必要だった。0.2.2 では開始・再開時にまず本文に移る。最初の枠への自動移動は長い説明を飛ばしたり、画像が遅れて表示されたときに操作を奪ったりするため採用しない。手順にも画像にも枠がない場合があるため、進捗は操作箇所を押したときだけ加算する。
- 拡張のプレビューと Web の手順一覧では、Tab で止まる行を1件に絞る。現在行へ戻れること、絞り込み中に候補を見ているだけでは本文を変えないことを優先する。[Primer の参考実装](business-editing-2026-12-27.md)と [WAI-ARIA APG のフォーカス管理](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/#kbd_roving_tabindex)を参照した。既存のボタンとリストを保ち、外部ライブラリや配信元は追加しない。
- 初回のサンプルでは、表示中の手順の説明欄に直接移れるようにする。画像内の申請操作は実行しない。サンプルの共有・出力・画像編集などは利用制限の説明と一緒に折りたたみ、開いても利用不可のままにする。共有制御には共有ボタン専用の識別子を使う。外観が同じ他の操作には適用しない。
- [拡張](../05-api/extension-recording-and-review.md)と [Web](../02-ux/onboarding.md) の表示・操作に限定する。API、認証、保存・出力条件、送信内容の形式、権限、DB、料金に変更はない。配布、環境更新、商用公開の判断は別に扱う。

## DEC-126 画像確認と練習を中断しても、作業を続けられるようにする

- Status: Accepted
- Date: 2026-12-28
- 拡張 0.2.3 では、操作文の入力、記録の短縮、画像の確認、出力を区別する。原本の手順番号と新しい番号を使い分け、名称のない操作箇所と最後の確認点は、作成者が画像を見ながら入力できる。短縮後に戻って操作箇所の名前だけを補う手間を減らすため、記録時刻のある4種類の定型文では短縮時にも同じ入力を受け付ける。具体例を正解と誤解しないよう、入力前は必要な情報の種類を示す。「入力欄へ」から任意の補足欄を見つけられるようにし、未入力のままでも原本を保って短縮案を作れる。未反映のタイトルや補足の破棄には確認を挟む。ひとつの画像を確認する操作で次の画像を確認済みにしない。
- 未確認画像の一覧から始めた連続確認では、出力メニューを閉じて画像を表示する。保存中の早い Tab は「次へ」の処理を示し、画像の確認を必ず個別に求める。別の操作へ移ったら完了通知で割り込まない。認証、保存、公開、書き出しへ自動では進まない。
- 拡張の全文表示で概要から最初の操作を飛ばさない。判断条件を次の行に書く場合があるため、見出しの下の補足も表示判定に含める。練習ではキーボードのフォーカスに合う案内を出す。長文の下にある操作箇所に Tab で移れるように、練習中の1枚を表示範囲より先に用意する。読者が拡大する場所と、練習で押した枠を別に管理する。練習の途中と結果画面のどちらから戻ったかを、開いている画面内だけで保持する。共有読者の目次では移動と選択を分ける。
- 共有画像を一斉に要求すると、200枚の後半へ移動したときに先頭からの読み込みを待たされる。手順画像は同時に最大8件を取得する。次の通信は応答本体を受け取り次第始めるが、描画中を含む処理全体は最大10件に制限する。選択した手順の近くを優先しつつ、8回の開始に1回は先頭側の画像も進める。印刷と練習はロゴを含めて準備が終わるまで許可しない。欠けた画像を見に行く間は本文を読んでいた位置を維持する。
- [操作契約](../05-api/extension-recording-and-review.md)、[共有の表示](../05-api/api-contracts.md)、[検証と参考実装](tsm-author-reader-2026-12-28.md) に対応する。実行時の依存、拡張の権限、認証、共有の発行・失効条件、API の形式、保存形式、イベント、DB、課金は変更しない。

## DEC-127 原稿を読める人と、配布した版の扱いを判断する場所で示す

- Status: Accepted
- Date: 2026-12-28
- 共有リンクを発行しなくても、保存先の有効なメンバーは原稿を読める。保存確認と再編集の両方でこの範囲を示す。リンクから読めるのは発行時の版で、後から原稿を更新しても変わらない。本人の個人ワークスペースの一覧に、別の所属先の手順書は混ぜない。
- 初回の送信と結果未確定の再開を区別する。照合できない保存先名を補わず、名前を示せないときは「やめる」を先に置く。再開時も中止時も、前回の送信が取り消されたとは扱わない。
- 参加コードを使う前に権限を選ぶ。同じ本人・認証方式・所属先で追加権限がある間だけ、入力の訂正時に選択を保つ。担当者の権限変更はリンクの明示停止を兼ねない。管理責任者を移管した後の利用停止も別に扱う。
- 発行前に閲覧条件と伝え方を示す。有効期限を変えたら確認をやり直す。発行中は送信時の原稿を示し、送信済みの条件を変更できない。結果不明の間は同じ条件での再試行に限る。未保存の変更がある場合、新規発行は引き続き止める。直前の再試行だけは、同じ保存済みの版を使うことを確認し、編集中の内容を含めずに行える。期限後のリンクのコピーを促さない。停止時は原稿と期限を照合できるようにする。編集中の名称や発行時の題名を保存済みの名称として推測しない。
- 同名でも発行の操作と現在の画面は手順書IDで照合する。停止の対象は管理できる未停止のリンクを優先し、同じ発行日時を文字列IDの大小だけで判定しない。認証切れと結果不明を区別し、認証切れなら手順書を閉じる。停止権限がない人には発行の有無を明かさず依頼先を案内する。
- 読者は短い画面でも本文を飛ばさず同じ手順の画像へ移動できる。練習中の再配置では、説明から勝手に移動せず、フォーカスした操作だけを見える範囲に保つ。紙はページを取り違えないよう配布版の題名とページ番号を付ける。版名が必要な場合は作成者がタイトルの先頭に入れる。期限や内部の採番からは決めない。
- [作成・配布](../05-api/api-contracts.md)、[保存](../05-api/guest-onboarding-and-claim-api.md)、[担当交代](../05-api/cloudflare-access-d1-api.md)、[受入](../02-ux/all-screen-quality-matrix.md)に対応。API、データ・権限とリンクの有効条件、DB、課金、拡張の版・配布物は変更しない。

## DEC-128 紙でも画面でも、確認すべき箇所に戻れるようにする

- Status: Accepted
- Date: 2026-12-29
- 研修を再開するときは、更新前の照合と、更新済みか不明なときの確認を同じ手順の中で読み返せるようにする。練習中に見出しが隠れたら拡張の既存バーに「説明へ」を表示する。説明に戻るだけでは枠を押したことにしない。拡大・回転後も現在の枠と進捗を維持する。
- 紙をばらして使うため、PDF は原稿・公開版・配布版を区別し、Word は確定した題名と現在ページを示す。総数を取得できない閲覧ソフトで誤解を生まないよう、Word のページ総数を固定しない。連絡先やリンクを繰り返す欄で強調しない。本文自体の確認は引き続き作成者が行う。
- 投影では照合する文字が小さくならないよう、短い複数行の補足と横長の画面は上下に配置する。元の画像からの再取得、切り抜き、操作箇所の作り直しは行わない。Office 出力の対象にチームのロゴを含めず、出力前にその違いを案内する。
- [拡張 0.2.4](../05-api/extension-recording-and-review.md)、[印刷と閲覧](../05-api/api-contracts.md)、[Office](../05-api/manual-local-office-export-api.md)、[研修の確認](tsm-author-reader-2026-12-28.md) に対応。権限、認証、保存、共有リンクの条件、通信項目、DB、料金は変更しない。

## DEC-129 担当者の交代前に配布リンクの停止を確認する

- Status: Accepted
- Date: 2026-12-29
- 個人領域の一覧から他のワークスペースで発行したリンクにはたどれない。管理画面で保存先を明示してから、配布時の題名・現題・控え番号で検索できるようにする。所属先の選択だけでリンクを取得しない。個人領域の原稿一覧の対象も変えない。
- 検索語や題名が履歴に残ることを避けるため、既存の管理権限を照合する読取り専用POSTを使う。発行時の題名を原稿と照合する。控え番号は共有リンクのIDで、閲覧用の資格情報を含まない。検索結果や画面上の控えを永続化しない。
- 期限切れや担当者の権限変更は、明示停止とは別に扱う。停止できる対象と権限は既存のものに限る。同名の別版や同時に再発行されたリンクを誤って停止しないよう、停止後に同じ番号の失効を確認する。再発行分も停止された後は、指定された控え番号の失効を照合する。
- DEC-083のうち、結果不明のときにも閲覧URLを残して停止を再試行する部分を更新する。サーバーで停止した後に応答だけが届かないことがあるため、URLは消し、原稿ごとの控え番号だけで照会する。同じ番号が未停止と分かったら本人の再確認で停止できる。
- [管理API](../05-api/api-contracts.md)、[画面と権限](../05-api/cloudflare-access-d1-api.md)、[研修での照合](tsm-author-reader-2026-12-28.md) に対応。DB定義、匿名閲覧の条件、権限、契約プラン、拡張の権限は変更しない。

## DEC-130 手順の訂正と練習中の読み返し

- Status: Accepted
- Date: 2026-12-29
- 拡張から保存した原稿の見出しは説明の1行目に由来する。説明だけを書き換えると古い指示が手順一覧や印刷に残るため、一致していた見出しは説明に合わせる。別の内容を直接入力した見出しや過去に異なる内容で保存した見出しを推測で上書きしない。変換や入力途中の一致で再連動させない。連動の有無は編集状態にだけ持ち、原稿を新しく開いたときは保存された見出しと説明で判断する。
- 練習中に説明が画面の外へ続く場合は、現在の手順を示す操作欄から読み進める。どの枠を押すかを常に示し、読み返しを練習の進捗に加えない。共有が停止された可能性があるときは、元のリンクで作業を繰り返すよう案内しない。
- Webの保存と再読込を待つ間に日本語入力を始めた場合は、確定前でも入力欄を作り直さない。保存時に手順のIDが付いたときも同じ手順の直後に挿入できるよう、操作中の行を識別する値と保存用のIDを区別する。
- 拡張0.2.5の「手順をまとめる」は、変換前の読みを提案文や下書きに混ぜない。[拡張の仕様](../05-api/extension-recording-and-review.md) を参照。権限、保存項目、配布時点の内容、閲覧期限、練習結果の保存方針は変えない。[受入条件](../07-quality/acceptance-catalog.md) のAC-067・068に対応。

## DEC-131 原稿の保存先と、メンバー・配布リンクの管理対象

- Status: Accepted
- Date: 2026-12-29
- 原稿の一覧は、本人の個人ワークスペースを使う。所属先を切り替える操作は、メンバーと配布リンクを確認する対象にだけ反映する。原稿を開く入口で、保存先のメンバーが閲覧できることを明示する。保存先の表示名とURL用IDは、サーバーが確認した同じワークスペースから得る。
- 所属がない場合は記録方法とサンプルを提示する。初回の保存で個人ワークスペースを準備する。直接一覧を開いて利用できないときは[画面の403応答](../05-api/api-contracts.md)で、初回と既存利用を分けて案内する。
- 担当交代では、管理対象の名前とURL用ID、配布版の題名、期限、控え番号を同じ画面で照合する。受講者が使うURLと、管理者が使う番号のコピー結果は最後の操作だけを表示する。番号で期限切れの版も探せる。控え番号自体には閲覧権限がない。
- 同じタブで本人が「一覧を更新」したとき、表示していたメンバーと権限を再確認する。停止結果が未確認の間は対象の識別情報だけをタブのメモリに残し、元の所属先で停止状況の照会に戻れる。停止は自動で再送しない。ページの再読み込み後は手元の控えを使う。
- [受入条件](../07-quality/acceptance-catalog.md) の AC-069・070 に対応する。認可、データ構造、保存・配布範囲とセッション方式は変更しない。

## DEC-132 改訂中の原稿と受講者の確認位置を保つ

- Status: Accepted
- Date: 2026-12-29
- 保存で本文が動くと長い注意書きの修正位置を見失う。同じ原稿・版の保存結果と編集権限を確認してから、応答直前の本文位置と文字の選択を引き継ぐ。題名の前後の空白を取り除く場合は、選択範囲も調整する。画像は表示領域の高さだけを引き継ぐ。競合、失敗、変換中、権限喪失時の扱いを変えない。
- 共有設定では、発行時と保存時の題名を並べる。確認できた時刻をそれぞれに添え、題名が同じでも後から保存した場合に気付けるようにする。時刻だけで本文に差があるとは断定しない。受講者のリンクと、管理者に渡す控え番号の操作を分ける。
- 練習はタブを離れるとやり直しになることを開始前に知らせる。練習を中断して閲覧に戻った場合は、同じ閲覧中に限り再開位置と残数を案内する。完了者が最後の確認事項を読み直せるようにする。読み直し自体は練習の回数に加えない。 閲覧中に画像の確認箇所を切り替えた場合、操作を続けられる位置にボタンを保ちながら必要な分だけスクロールする。
- [受入条件](../07-quality/acceptance-catalog.md) の AC-071・072、[研修の確認手順](tsm-author-reader-2026-12-28.md) に対応する。権限や期限、出力手順、データ形式、保存・配布先、利用状況の送信は変更しない。

## DEC-133 拡張 0.2.6 で記録の開始前に端末内の書き込みを確認する

- Status: Accepted
- Date: 2026-12-29
- 長い一時パスを使った Windows の検証で、画像を保持できないのに記録中と表示された。比較用のパスを短く揃えた上で、環境に依存せず、端末の保存先を使えない場合に開始を知らせないようにする。
- 読み取り成功だけでは書き込みの中断を判別できない。画像と下書きの各保存先で、新しい識別子を同一トランザクション内で追加・削除し、両方の完了を待つ。既存キーは上書きしない。保存可能な容量を保証する試験ではない。
- 期限を設ける対象は保存先の確認だけとする。開始全体を途中で打ち切ると失敗を表示した後で記録が始まる恐れがある。新規開始のときだけ確認し、復旧や終了を妨げない。権限、DB構造、外部への送信、ログインの条件は変えない。[AC-073](../07-quality/acceptance-catalog.md) と [開始の契約](../05-api/extension-recording-and-review.md) に対応する。

## DEC-134 拡張 0.2.7 で記録前に画像の扱いを示し、記録後の下書きを区別する

- Status: Accepted
- Date: 2026-12-29
- 小さい画面で、未加工の画像が残ることを開始前に見落としやすかった。開始ボタンの上に要点を置き、入力内容の写り込みと画像の処理方法も読み上げ対象にする。記録パネルで0手順のまま終了する場合、撮影の選択結果を固定欄でも伝える。既定では撮影しない。
- 題名や件数、更新順だけではどの下書きが今回の記録か決められない。終了応答のIDと端末の一覧が一致する場合に限定して、題名・手順数と一覧内の印を表示する。この印を開き直した画面に引き継がない。完了の動きは短い1回で、動きの軽減指定に従う。
- 同名・同数の場合は選択前に更新日時を読めるようにする。表示時刻でも区別できなければ一覧内の順番を補う。この番号は一覧が変わると変わり、版番号や保存先の識別には使わない。本文や画像、完了を表す新しい値を保存・送信しない。

## DEC-135 初めて開いた人が記録、編集体験、ログイン、閲覧を選べるようにする

- Status: Accepted
- Date: 2026-12-29
- 記録前に PC 用拡張の入手条件、下書きの保存先、未加工の画像が残ることを伝える。ゲスト向けガイドからは入口のサンプル説明にフォーカスを移す。記録を始めたり、拡張の有無を調べたり、教材を先に取得したりしない。サンプルの編集が保存されないことは開く前に示す。
- ログインの用途をクラウドの操作に限定して説明する。縦に並ぶ画面はログイン欄へ直接移動でき、閲覧にログインが不要だとボタンの前に分かる。ログイン方法の取得に失敗した場合の説明は再試行の直前に1回表示し、入力内容や別のエラーを消さない。
- 共有リンクの情報が欠けている場合は、届いた元のリンクを開き直すか再送を依頼するよう案内する。情報を表示に転記せず、閲覧の API は呼ばない。同じタブで別のリンクを開いたときは、入力や表示中の本文・画像を消し、前のリンクへの応答を使わない。認証、アクセス条件、配布先、保存と共有の仕様は維持する。[AC-075](../07-quality/acceptance-catalog.md)

## DEC-136 手順の説明を編集するときに画像と入力位置を保つ

- Status: Accepted
- Date: 2026-12-29
- 説明と操作がすでに見えているときは、画像や次の手順の位置を変えない。説明欄が伸びたり画面の高さが変わったりした場合は、入力位置とフォーカス枠を優先する。狭い画面でも、全文を表示できる高さがあれば欄内をスクロールしなくてよい。収まるときは説明ラベルと操作も見せる。
- 長文の末尾を入力しているときと、同じ本文を上へ戻って見直しているときを区別する。保存の競合で警告が現れても、入力・変換・選択を横取りしない。高さが特に小さいときは、操作を取り除かずに上部をスクロールできるようにする。
- 2026-12-30 追記。ブラウザーが複数のスクロールを一度に通知しても、末尾に移動した直後の読み返しを認識する。説明欄の移動先はその場で記録し、表示調整・保存・並べ替えの前に実際の位置を照合する。欄の高さが縮んだだけで読み返しとは判断しない。位置は画面内だけで使う。入力の直後に説明を選択したときは、遅れて届いた表示調整で「読者表示」がポインターの下から動かないよう、入力時の自動移動を見送る。画面が縮んだ場合は、選択した説明欄を見える位置に収め、下の操作列まで引き上げない。
- サンプルの変更は引き続き保存しない。原稿の保存先、配布版との区別、権限、データ形式に変更はない。[AC-076](../07-quality/acceptance-catalog.md)の対象とし、画面寸法を変える検査と実機での入力確認を区別する。

## DEC-137 共有画面で管理者に渡す控え番号を見失わない

- Status: Accepted
- Date: 2026-12-29
- 受講者が開くリンクと、管理者が検索する控え番号は用途が異なる。共有画面の上から番号と操作が見えない場合だけ「控え番号へ」を表示する。移動ではコピーしない。画面を回転しても、控えの操作中ならコピー欄とその結果を優先して表示する。短い画面では固定見出しを考慮する。
- コピーの許可を待つ間に選択先が変わったら、遅れて届いた結果で別の文字列を選択したり古い成功を表示したりしない。すでにブラウザーへ依頼した書き込みの取り消しは保証しない。手動のコピーも古い表示を消す。非同期の書き込み中に手動コピーが重なったときは、処理後に改めてコピーするよう伝える。番号やリンクを結果の文章に書き出さない。
- 期限到達時には閲覧用の情報を消し、控え番号を照合に使えるようにする。操作中のフォーカスを共有画面内に保つ。発行・照会・停止の権限、期限、保存形式、通信内容は維持する。[AC-077](../07-quality/acceptance-catalog.md)で画面とキー操作を検査する。

## DEC-138 原稿と手順の説明を区別し、保存待ちの操作先を保つ

- Status: Accepted
- Date: 2026-12-29
- 作成者が画面を回転したり文字を拡大したりしても、全体の注意事項と現在の操作を区別できるようにする。全体説明の見出しと閉じるボタンを入力欄と一緒に表示する。開く動きは150ミリ秒で、動きを減らす設定と強制カラーに配慮する。
- 高さが足りなければ、本文の末尾とフォーカスを優先する。低い画面では固定の「並べ替え」から操作列へ移動できる。移動と順番の変更を分ける。 同じ手順を続けて移すときは、ボタンの位置と見出しを保って番号を更新し、説明の選択範囲を引き継ぐ。
- 保存中だけボタンを無効にすると、キーボードの操作位置を失う。保存待ちは操作できないことを読み上げに伝え、処理側で重複を防ぐ。応答時に別の入力先へ移った場合は保存ボタンに引き戻さない。保存形式・権限・APIは維持する。[AC-078](../07-quality/acceptance-catalog.md)に確認手順を記載した。

## DEC-139 共有版で二つの確認箇所を見比べ、表示を変えても選択を保つ

- Status: Accepted
- Date: 2026-12-29
- TSM の最終確認では、更新通知と予約名の横の「確定」を見比べる。幅1180px以上、高さ650px以上で画像の横幅が高さの1.6倍以上あり、二つの注目箇所を両方とも切り出せる場合、左に拡大図を上下に並べ、右に画像全体を置く。小さい画面や注目箇所がさらに多い場合は、一つずつ確認できる。
- 拡大と切替のボタンを区別する。画面の向きを変えても、選んだ箇所に対応する拡大ボタンへ戻る。拡大を閉じた直後に別の操作へ移った場合、遅れて届く終了通知では元のボタンへ戻さない。幅が変わっても操作欄を描き替えるまでは表示中のボタンの役割と順番で操作を受け取り、表示を切り替えるときに同じ注目箇所へ移す。練習では二重枠を目印にし、そのとき押す箇所の番号を添える。番号は目印で、操作の判定範囲は広げない。
- [ADR-0034](../03-architecture/adrs/ADR-0034-share-link-snapshot-and-grant.md)の閲覧条件を維持する。加工済みの同じ表示画像を使い、比較用画像の追加取得、練習結果の送信、端末への新たな記録をしない。印刷は画像全体のみを使う。タブを離れたとき、期限が来たとき、閲覧許可の再確認で停止が分かったときは比較・練習・拡大表示を破棄する。停止の即時通知は行わない。[AC-079](../07-quality/acceptance-catalog.md)で検査する。

## DEC-140 編集中の原稿を今の手順から読み、編集へ戻る

- Status: Accepted
- Date: 2026-12-29
- 保存すると同じワークスペースで他のメンバーが確認できるため、作成者が見出し・本文・画像を通して読み直す操作を保存や共有から独立させる。読者表示では入力の確定後に現在の原稿を使う。保存結果を扱う PDF・印刷と、発行時点の版を扱う共有の条件は変えない。
- 読者表示は編集フォーム外のダイアログで開く。選択中の手順、入力範囲、未保存状態、取り消し履歴を変えず、閉じたら元の手順へ戻す。表示切替の動きは150msで、動きの軽減・強制配色時は使わない。
- 現在の表示に使うのは注釈を反映した画像だけにする。別手順は同じワークスペースの対象画像を必要なときに取得し、その手順の注釈を合成する。画像の切替・終了時に先の取得を中止し、遅れた応答を採用しない。表示中の権限エラーでは原稿を閉じる。API、共有条件、保存データ、利用記録の項目は変更しない。
- 2026-12-30 追記。読者表示に移るたびに編集中の合成済みPNGを描き直すと、ブラウザーの再変換が終わるまで画像を読めない。起点の手順と同じで、表示済みかつ読み込みが完了したPNGのデータURLに限り、変換を省く。取得用URLや他の手順の画像は引き継がない。

## DEC-141 拡張 0.2.8 で作成中の手順数とダウンロード開始を区別する

- Status: Accepted
- Date: 2026-12-29
- TSM の作成者が認証から戻った際に「準備を閉じました」と出ると中断と区別できない。保存先の表示と取消を分け、書き出しメニューでは処理済みの手順数と照合中の状態を示す。メニューを閉じても作成中・中止・ダウンロード開始を伝える。実際の保存先や保存完了はブラウザーの履歴で確認する。
- 保存が認められた原稿を基準に、画像の文字列とロゴは内容全体を直接比較する。画像の変換中は手順や画像の対応、説明、黒塗り、注釈なども照合する。描画には変換前に固定した内容を使う。開始と生成前に元の指紋を確認し、最後に端末の現行版と原稿を再確認する。認証後の一度だけの復帰、保存先、出力容量、共有設定、権限は変更しない。
- 改訂後は直前のファイル名を「前回の出力」として表示する。複数手順で容量を超えたら、元の下書きを残して手順を選んで複製できる。前半・後半を選べるほか、同じ画面で複製済みの手順を除いて次の候補を選べる。確定は毎回利用者が行う。複製には共有設定を引き継がない。自動で再送、再出力、画像の削除は行わない。

## DEC-142 拡張 0.2.9 で下書きを読み終えてから編集を開始する

- Status: Accepted
- Date: 2026-12-29
- 端末の保存領域から下書きを取得する前に編集欄を表示すると、入力した直後の文字が読み込んだ内容に置き換わる。編集欄と保存状態をテンプレートに待機させ、読み終えた原稿の内容と一緒に表示する。手順一覧の位置合わせは表示後に行う。
- 読み込みを5秒待っても終わらないときは、そのまま待つか再読み込みを選べる。時間切れによる自動再読み込みや空の下書きの作成はしない。読取失敗と下書きが存在しない場合は、対応する案内にフォーカスを移す。
- 読取中に対象の下書きが変わったら、違う原稿の内容を表示せず、現在の指定を読み直す。編集を開始してから同じタブ内のリンクが変わったとき、保存待ち・入力中の操作・ダイアログ・出力処理があれば元の原稿にとどまる。手順の複製・追加・削除・取り消し・やり直しも直接選択と同様に、そのタブの表示位置を更新する。表示位置だけを理由に原稿全体を書き戻さない。
- 対象がないときは、対応ブラウザーで利用者が「この端末の下書きを開く」を押したときに限り、表示中のタブに拡張のパネルを開く。未対応・失敗時には拡張機能から選び直せるように案内する。
- クラウドの保存状態は確認が済むまで確認中とする。保存形式、端末のデータベース、認証、権限は変更しない。

## DEC-143 読者表示で注目箇所を拡大して元の位置を確かめる

- Status: Accepted
- Date: 2026-12-29
- 作成者が通知と予約欄のように離れた印を読み比べられるよう、注目箇所から開ける拡大表示を用意する。表示できる箇所が2つまでなら番号を直接選ぶ。3つ以上なら一覧を使う。広過ぎて切り出せない枠では、その番号のまま画像全体を開く。原寸で表示したときだけスクロール方法を案内する。
- 十分な表示領域があれば、拡大図に加えて画像全体のどの場所かも示す。両方とも黒塗りと注釈を反映した同じ画像から作り、元データを取得し直さない。拡大を閉じたら選んだ番号に戻す。画面の回転や素早い開き直しで別の箇所を表示しない。動きを減らす設定と強制配色を尊重する。
- 拡大表示中のTabとShift+Tabは、画面にある操作の先頭と末尾を行き来できるようにする。編集画面と読者表示で閉じるボタンの位置が違い、印の数に応じてボタンや選択欄が増えるため、その時点で操作できる要素を使う。原寸のときだけ画像のスクロール領域を含める。
- 保存、配布、権限、画像データの形式は変えない。権限が失われたときには、開いている拡大図も原稿と一緒に破棄する。

## DEC-144 狭い編集画面で手順の見出しを折り返す

- Status: Accepted
- Date: 2026-12-29
- 幅320pxで「更新したか不明なら、押し直さず手順8へ」の末尾が見えず、編集しながら次の手順番号を確かめられなかった。文字の大きさを保ち、表示幅に応じて見出しを折り返す。本文、手順書の題名、手順書全体の説明とは操作とフォーカスの復帰を区別する。
- 保存と出力では従来と同じく1行、128文字までとする。Enterで改行や保存を行わない。変換途中の内容は反映しない。複数行を挿入したときは改行だけを除き、対応ブラウザーでは1回の入力として取り消せるようにする。プレーンテキストの挿入を処理できなかったときも確定した値と選択位置を補正する。
- 貼り付け時に beforeinput の data が空でも、貼り付け先の見出しに渡されたプレーンテキストから改行を除く。HTML は使わず、システムのクリップボードを要求しない。通常入力、貼り付けの順に2回操作したときの取り消しとやり直しで、目次・見出し・選択範囲の一致を確認する。
- 見出しの文字を範囲選択して別の位置までスクロールした場合、直前の入力や保存通知から遅れて起きる自動スクロールより、作成者が選んだ位置を優先する。カーソルだけの入力と本文末尾の表示は変えない。
- 説明の1行目から見出しを作る規則、独自の見出しを優先する規則は変えない。

## DEC-145 拡張 0.2.10 で練習を再開したときの枠と説明を一緒に読めるようにする

- Status: Accepted
- Date: 2026-12-29
- 最後の手順で通知を押してから中断し、残る「確定」の枠を開き直すと、下の操作欄で枠の下端が隠れることがある。枠全体と進捗、説明を同時に表示できるときは、進捗より上の余白だけを使ってスクロールする。枠のすぐ下にフォーカス表示の余地も残す。
- 長文で同時に表示できない場合は手順の冒頭を優先する。既にスクロールしている場合や、別に拡大図がある場合は位置を動かさない。再開だけでは枠を押したことにせず、説明を読む前に次の操作へフォーカスを移さない。
- 変更は拡張のプレビュー内に限る。権限、保存形式、記録、ダウンロードした画像、配布リンクは変更しない。

## DEC-146 拡張 0.2.11 で画像の原寸表示と最後の目視確認を案内する

- Status: Accepted
- Date: 2026-12-30
- 記録中の画面変更は、操作をしていないときにも起こる。画像がない場合、操作のやり直しを促さず、編集画面で画像を追加するか説明だけを残すよう案内する。後の画像を自動で過去の手順に付けない。撮影、照合、記録の形式は変えない。
- クリック手順に画像があっても、操作枠がなければ表示内容の照合を促す。撮影の前後で何が変わったかは断定できない。複製や取り消しで元の座標を引き継がずに案内できるよう、手順の種類と画像の有効な枠だけを見る。新たな判定値は保存しない。最後の画面遷移に元の定型文が残っていれば、何を見れば完了かを作者が記入できるよう例を示す。
- 作成者が確認前に小さな文字を読みやすいよう、加工済みの画像の左上を原寸で開けるようにする。操作箇所を見たいときは従来の拡大を使える。画像の表示だけで確認を済ませたり、元画像の黒塗りを外したりしない。
- 枠をすべて押しても、最後の手順で結果を目視する場合がある。ここでは「最終確認」と操作した枠数を示し、結果へ進むまで練習を継続する。理解度や実際の予約の成否を判定する機能は追加しない。
- 表示できない画像の枠も操作総数に含める。最後の確認用画像は表示を待ち、失敗した場合は結果に該当手順を示す。欠落を成功扱いにせず、説明だけの手順と区別する。 途中の枠なし画像がまだ一度も練習中に表示されていない場合も結果から戻れるようにする。画像を読み込んだことと、作成者が目視で確認済みにしたことは別に扱う。

## DEC-147 拡張 0.2.12 で作成者の任意欄と読む人の最初の操作を見やすくする

- Status: Accepted
- Date: 2026-12-30
- 短縮案に残す手順だけで記入数と総数を表示する。記入は任意で、画像の確認や作成の条件に加えない。項目名や操作箇所は1行、最後の確認点は複数行とし、通常時と判断できないときの説明を分けられるようにする。文字数の上限と保存形式は維持する。
- 入力の確定、欄への移動、入力を続ける選択を区別する。フォーカスが移動する前から押し続けたキーで次の文字を挿入しない。画面が狭くなったら入力欄を見せ、一覧の末尾を読み進めたときは入力欄に引き戻さない。選択位置を求める際は、入力欄の文字サイズや書体で折り返す。文末では実際の入力欄の高さを使い、途中で選択中のときは操作している側に合わせる。
- 画像が足りないときは入力済みでも下書きを作れない理由が画面外に隠れやすい。判断が残っている間、下部から件数と対応方法を確認できるようにする。移動と選択は分け、複製先の内容は作者の明示的な選択でのみ変える。
- 練習中に狭く低い画面を使う場合、上下の余白と単一の拡大図の高さを調整する。短い指示と最初の操作が一緒に見えるようにし、長い説明と複数箇所の見比べは省略しない。
- 拡張の記録・編集・練習でパネルと文字の透過が重なると、案内のコントラストが一時的に下がる。文字を含む部分は不透明なまま短い移動で状態を示す。明るいボタンと濃いボタンの切り替えでは文字色と背景色を同時に切り替え、枠と影だけを滑らかに変える。動きを減らす設定では移動も停止する。
- 処理中の画像を誤って教材に使うと、受講者が同じ処理をもう一度実行するおそれがある。目視で画像の公開範囲を確認しても、クリックの練習に使える囲み枠があるとは限らない。枠がなければ手順一覧と出力の確認画面にも案内し、作成者がその手順に戻れるようにする。目視だけの手順も許容し、送信の条件は変えない。
