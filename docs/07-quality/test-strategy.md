# テスト戦略

Status: Accepted

## 原稿を保存してから配布版で練習するまで（DEC-127）

[TSM の架空の研修](../09-delivery/tsm-author-reader-2026-12-28.md)を使い、作成者の操作と受講者の判断を両方確かめる。

- 保存の確認は通常表示と動きを減らした表示で検査する。幅320pxと高さ320pxでレイアウトが落ち着いた後も見出しとフォーカスを視認できる。保存先名が不明なときは Tab で「やめる」に移り、今回の送信を行わずに中止できる。
- 共有設定の表示開始、25%、50%、75%、終了でパネルの不透明度と「閉じる」の右端を検査する。ボタンの右にはフォーカス枠を含む5px以上を確保し、本文の濃さを下げない。動きの軽減時にこの移動を行わない。
- 共有期限の変更後に再確認し、発行の応答を保留する。発行中も停止中も、応答前に閉じると、処理の完了を待つ案内とログイン切れによる入力消失の注意が出る。閉じて改題してから開き直しても、発行中の原稿名、条件、送信回数が変わらない。拒否後は訂正可能。結果が分からなければ同じ条件、同じ操作として再試行する。未保存の変更と結果不明が重なった場合、取消では再送せず、明示確認後も編集中の内容を送らない。再試行のリクエスト全体が前回と同じで、保存は発生せず、認証が有効なら入力も保持する。別の原稿を表示中に届いた応答も確認する。期限後に再表示した場合と開いたまま期限に達した場合の両方で、リンクをコピーできず停止操作が残る。
- 共有設定は幅320px・高さ568pxで標準表示に加え、14pxのスクロールバー相当の余白と0.3pxの字間がある場合も確認する。短い題名なら注意書き、チェック欄、作成ボタンが順に収まり、作成ボタンは高さ44px以上。長い題名や大きい文字は省略せずスクロールで末尾まで確認する。
- 同名原稿の片方で503の後、もう片方の作成済みリンクを見て戻る。元の条件でのみ再試行でき、パスコードの入力欄は空。401は初回・再送時・停止時を分けて確認し、ログイン後の自動送信がないことを確かめる。閲覧専用、共有設定だけ403、取得503で案内を照合。手動コピーを促した後の期限切れは共有内と欄外の両方を見る。再発行の日時が停止済みのリンクと同じときは、期限を過ぎても未停止のリンクが停止対象に残る。
- 編集中の原稿と配布版で、閲覧範囲、発行時の内容、変更と停止の効果を見分けられる。誤った参加コードを直すときは、閲覧者の指定が表示、送信、保存のいずれも一致する。権限や所属先が変わったら前の指定を送信しない。
- 目次と本文、画像への移動、拡大、練習、印刷の操作を分けて試す。縦スクロールバーがある環境で、末尾近くの手順を選んだ後に練習へ入り、未操作で閉じて位置を保つ。改行のある長文と、一部しか見えない拡大図を使い、再配置後の画像への案内とフォーカスを確認する。手順8の2枠目を選んだ状態で画面の縦横を切り替え、拡大・復帰・再開で進捗を保つ。PC幅とスマホ幅からA4に出力し、題名、通し番号、全8手順と画像を照合する。本文や画像が欠けているときの印刷は許可しない。
- 自動検査の対象外となるスクロール後の見切れ、判断に必要な文言、誤って更新を繰り返さないかを別途確認する。ブラウザーの幅を変えた試験、実機試験、実利用者による受入はそれぞれ区別する。

## 品質ゲートの運用レベル

品質要件そのものは弱めず、すべての変更で同じ重い検査を実行する運用だけを見直す。

### Fast Gate

日常の小変更・ローカル反復で最初に実行する。

- typecheck / syntax。
- 変更対象のunit test。
- docs整合の最小check。
- secret / encoding / diff check。
- 変更対象に対応する軽量security contract。

Fast Gateは開発速度のための入口であり、リリース合格を意味しない。

### Core PR Gate

MVPの主要導線、Chrome拡張、guest onboarding、認証、manual、共有へ影響するPRで必須とする。

- Fast Gate一式。
- Chrome Extension Manifest / permission contract。
- guest local-only境界。
- PC / smartphone / tablet responsive mode。
- output gate -> signup -> bootstrap -> guest claimの正常系・再送・結果不明。
- 変更対象のAPI/DB negative test。
- Access JWT／Worker認可／D1 tenant境界。
- manual作成/保存/再読込。
- 主要E2E。
- アクセシビリティ回帰。
- 必要なmutation test。

### Deep / Release Gate

外部公開、staging統合実証、production候補、または高リスク機能を有効化する前に実行する。

- guest claimの途中失敗・大容量asset・recovery。
- migration / restore。
- 課金・Webhook・返金・reconciliationを有効化する場合の全検証。
- R2 lifecycle / capacity。
- 障害注入。
- 全体E2E。
- release-specific smoke / rollback。

Browser Run egress / SSRF / hard-expiry実証はBrowser Runを製品runtimeへ再導入する場合だけDeep Gateへ復帰する。Browser Runが無効な現行Chrome拡張MVPでは毎PR・商用MVPの必須Gateにしない。

Deferred機能のDeep testは、その機能が無効の間は通常開発をブロックしない。ただしfail-closedまたは無効状態をCore Gateで確認する。

## Product Quality Gate

技術的に正しいことだけでは商用MVP合格としない。初回商用公開前には次を確認する。

- アカウントなしで `Chrome拡張導入 -> 表示モード選択 -> 操作記録 -> ローカル下書き生成 -> 編集` を説明なしで完遂できる。
- `保存 / 共有 / PDF出力` で初めてsignupを要求し、signup後に同じdraftとoutput操作へ復帰できる。
- PDFはMVPとして、`local draft -> PDF選択 -> output gate -> signup/login -> bootstrap -> claim -> PDF出力再開 -> 完了`を確認する。signupキャンセルではlocal draftを保持してeditorへ戻し、claim成功確認前はlocal原本を削除しない。Markdown／HTML exportはNEXTとしてPDFのMVP gateへ混在させない。
- PC / smartphone / tabletの3表示モードが実Chromeで動く。
- smartphone / tabletではportrait / landscapeを選べ、終了・取消・失敗時に元window状態へ戻る。
- guest中にmanual本文／screenshotのD1/R2 writeが0回である。
- Primary TTFVは`capture_started -> draft_generated`を維持する。認証後にflushしたcreator cohortのTTFV／Capture Completion／Failureは診断できるが、Full Guest Signup Conversion、Full Guest Activation Rate、Full Guest Output Gate Conversionは現行server-side Product Eventでは算出不可であり、post-auth cohort診断を全guest指標として表示しない。
- 初期ICPが利用する代表サイト群でChrome拡張captureの実用可能性を確認している。
- Deferred機能の未完成がActivation導線を塞いでいない。

## 品質ゲート

P0/P1が残る状態では対象マイルストーンを次へ進めません。

| 優先度 | 定義 | 判定 |
|---|---|---|
| P0 | 情報漏えい、権限突破、不可逆なデータ損失、重大な誤課金、主要機能全面停止 | 1件でもリリース停止 |
| P1 | コア業務が完遂できない、結果を信用できない、重大な手戻り | 0件必須 |
| P2 | 限定条件での不便、表現不統一、軽微な性能/視認性問題 | 期限と担当を持つ |

## MVP Chrome拡張必須テスト

- Manifest V3である。
- `activeTab` / `scripting`を中心とし、MVPで`debugger` permissionを必須にしない。
- 常時`<all_urls>`を必須にしない。
- 利用者の明示操作前にcontent collectionを開始しない。
- 開始した対象タブ以外へ記録を勝手に広げない。
- password、カード、token、個人番号、Cookie、Authorization、password manager由来情報をevent、local draft、Product Event、API request、ログへ保存しない。
- guest状態でcapture event、manual本文、screenshotがD1/R2へ送信されない。
- guest draftがブラウザ再描画や拡張service worker停止後も意図したローカル永続範囲で復元できる。
- PC / smartphone / tabletでcaptureできる。
- responsive modeは目標viewportと実際の`innerWidth / innerHeight`を照合する。
- maximized／fullscreenを含むoriginal window id／bounds／stateを保存し、normalへのtransition後にtarget outer boundsを適用してinner sizeを補正する。orientation切替、記録停止、取消、例外、target tab close、service worker suspension後のいずれでもoriginal bounds／stateへ戻る。
- UA/touch/DPR/OSを完全再現していない状態を実機保証と表示しない。
- SPA、iframe、Shadow DOM、Canvas、Web Componentsの代表fixtureで対応範囲と失敗時挙動を確認する。

## Guest onboarding / self-service必須テスト

- LPからguest manual作成開始までアカウント作成を必須にしない。
- output gateを開くまでAccess loginやworkspace作成を要求しない。
- output gateをキャンセルした場合、guest draftを失わず編集へ戻る。
- Cloudflare Accessのログイン、Access session終了導線によるログアウト、期限切れ、再認証を確認する。アプリはrefresh token交換やAccess cookie削除を行わない。認証世代が変わった後の古い応答を破棄する。
- valid human Access actorのissuer+subjectを正本にself-service bootstrapする。
- email一致だけでdisabled / retired identityを自動復活・移動しない。
- identity/profile/Personal Workspace/active owner membership/auditをD1 atomic operationとして確定する。
- bootstrap並行実行でPersonal Workspaceを二重作成しない。
- bootstrap結果不明時は同じoperationIdで照合し、別workspaceを作らない。
- guest claimはcurrent actor/workspaceへ固定した短命intentを使用する。
- same operationId + same fingerprintは同じmanual結果、different fingerprintは409にする。
- claim応答消失やR2一時障害でlocal guest原本を削除しない。
- R2 put成功／D1 commit結果不明を再現し、決定的object keyでD1/R2をreconcileして同一digestを再利用する。digest mismatchをfail closedにし、incomplete orphanだけをcleanupし、completed claimのassetを削除せず、manual／assetを二重生成しない。
- claim成功後だけlocal guest原本を削除し、押していたsave/share/exportへ復帰する。

## 既存サーバー安全テスト

- owner/admin/editor/viewerの権限。
- Access JWT／Worker認可／D1 tenant・role・status・ID差し替えnegative/mutation test。移行前Postgres baselineを変更する場合だけRLS negative testも実施する。
- ワークスペース越境のAPI/DB/Storageアクセス拒否。
- 手順書の下書きと公開版の分離。
- private R2 readは毎回Access/D1または有効な共有grantとD1状態を再検証するWorker proxyに限定する。
- 共有リンクの期限、失効、パスコード、権限範囲を検証する。取得済みURLまたは同じWorker URLを再requestしてもmembership/share/asset失効後は拒否する。
- Product Eventはallowlist外event、forbidden payload、同一eventId再送を安全に扱う。
- AI初期OFFで外部APIを呼ばない。

## Access callback境界

Access callback境界。Stripe/Discordのexact pathだけがpath別Access BypassでWorkerへ到達し、exact POSTとbody上限、raw bodyの署名・署名対象timestampを副作用なしで検証、有界parse/schema・allowlist検証後にprovider ID、payload digest、receiptと再実行可能なwork/outboxを単一のatomic operationで保存、providerへ成功応答、保存済みoutboxからQueue・外部API・業務D1を開始、の順序をmutation testで固定する。guard commit失敗時は成功応答しない。`received/processing/retryable/reconcile_required/completed/dead_letter`、processing lease期限、一時失敗、Queue投入前停止、結果不明照合、同一ID・同一digest再送、同一ID・異なるdigest、並行再送を検証し、受理済みworkの消失・二重副作用・結果不明の盲目的再送がないことを確認する。receipt/effect由来のstable idempotency/correlation keyをoutboxのatomic保存時に確定し、lease generationをまたぐretryでも同じkeyを使う。sinkがidempotency keyを強制できる場合はsink側で重複を拒否し、強制できない場合はeffect単位のsingle-writer境界と決定的correlation markerによるoutcome reconciliationを必須にする。CAS成功後停止・lease takeover・旧worker復帰のnegative/recovery testでexpired/old generation workerをdispatcher/single-writer境界へ入れず、sink callを最大1系統にする。未知結果のまま同じeffectを自動再送せず、D1 preflight/searchだけを二重実行防止の根拠にしない。二重Issue・二重entitlement・二重課金を拒否する。KV get→putだけでは原子性合格にせず、通常ブラウザwrite APIだけに同一Originを必須とする。hostname全体やwildcard pathはBypassせず、通常アプリAPIと`GET /health/config`はAccess保護を維持する。OQ-031の方式決定・実装・schema/migration・recovery test完了前はpath別Access Bypassを有効化しない。store/coordinator選択は独立callbackマイルストーンC1に残して推測しない。

DEC-118（2026-11-10）で到達不能なDiscord interactions実処理を撤去した。B4の `tests/callback-migration-boundary.test.mjs` はphase1／phase2と2 exact POST pathの4組に対する503・移行中code/message・no-storeの確認へ縮小し、既存のAccess認証ケースは変更しない。署名生成fixture、副作用確認の重複とguard前body読取りの自己検証mutationを同ファイルから除去する。phase1の入力別・副作用0・405／404・body境界は変更しない `tests/worker-runtime.test.mjs` に残す。通常writeのOrigin・JSON body上限のmutationは既存 `tests/worker-runtime-mutation.test.mjs` を維持する。

M2 callback停止境界の詳細確認は、DEC-118以降はphase1の既存runtime試験で2つのexact POST pathへ、有効署名、無署名、不正body、env未設定を送る。phase2は縮小したB4で503スタブを確認する。body read、KV get/put、外部fetch、Queue/D1呼出し、`ctx.waitUntil`が0回のまま、安定した `503 CALLBACK_MIGRATION_IN_PROGRESS` を返すことを確認する。exact pathの別methodは405、subpathは404とし、旧handlerへ到達させない。C1再開時は上記callback境界を再実行する。

## Browser Run legacy / future Gate

Browser Runは現行MVPで無効とする。既存の次の安全テストは削除せず、再導入時の必須Gateとして保持する。

- SSRF、危険URL拒否。
- DNS rebinding、redirect、subresource、WebSocket、Service Worker、download、WebTransport/QUIC、WebRTC ICE/STUN/TURNのegress迂回。
- application bytes送信前のactual peer拒否。
- `docs/08-operations/browser-run-egress-proof.md` の隔離fixture契約。
- hard expiry、Live View失効、全session終了。

Browser Runが無効な間、これらのlive P0実証未完了をChrome拡張MVPのリリースブロッカーにしない。無効状態から意図せずprovider callが発生しないことは回帰確認する。

## 課金テスト

課金機能がOFFの間は、新規Checkout Session作成が0件であることを通常Gateで確認する。

課金を有効化するPRでは次をDeep Gateへ昇格する。

- Stripe webhookの署名、重複、遅延、順不同。
- Stripe Linkの利用者情報をアプリ認証やworkspace認可に使わない。
- checkout intentとCheckout Sessionの1対1、期限切れ、別Session、消費済みintent、応答消失、並行送信。
- 利用上限到達時に自動課金しない。
- 返金、chargeback、解約、未払いでデータを即時削除しない。
- 価格／plan mapping。

`single_export` 旧契約や旧Price mappingの詳細テストはADR-0033によりDeferredであり、そのofferを再有効化するときに必須化する。

## 課金テストデータ

- test modeだけを使い、liveの識別子やSecretをfixtureへ入れない。
- checkout intentには推測不能なIDを使い、メール、workspace名、manual名を含めない。
- 同じStripe event、PaymentIntent、checkout intentを複数回送信する。
- Price違い、workspace違い、manual違い、期限切れintentをnegative caseに含める。
- R2等の内部上限で停止する場合、自動追加請求しない。

## 完成扱い禁止条件

- happy pathだけで主要機能を説明している。
- guest manual/screenshotが認証前にserverへ保存される。
- output時signup後にguest draftを失う、または二重manualを作る。
- Chrome拡張が明示操作なしにページを収集する。
- `debugger`や広範host permissionをMVPで理由なく要求する。
- PCしかcaptureできず、スマホ/タブレットresponsive modeがない。
- responsive viewport方式なのに実機iOS/Android完全再現と表示する。
- 共有URL、Access/D1 tenant境界、削除、復旧のnegative testがない。
- 分析値を `product-events.md` の原eventから照合できない。
- 課金完了リダイレクトだけでentitlementを付与する。
- Linkのメールアドレスだけでユーザーやworkspaceを紐付ける。
- 利用量計測の不整合時に自動で追加請求する。
- flaky testを再実行して緑にする。
- 技術ゲートだけ成功し、guestからoutput完了までを実利用者が完遂できるか未確認のまま商用MVP完成とする。
