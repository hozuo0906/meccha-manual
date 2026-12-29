# 受入条件カタログ

Status: Accepted

### AC-283: 製品認証とworkspace接続

- provider未設定時はGoogle／ChatGPTを表示せず、startはD1 transactionやtoken交換を開始しない。
- Googleはstart→callback→D1 Personal Workspace→`/api/session`→logoutを一度だけ完了し、replay・期限切れ・署名・issuer/audience・nonce不一致を拒否する。
- ChatGPTはconfidential `client_secret_basic`でtoken交換し、client IDを含むsubject scopeでidentity衝突を防ぐ。plan usageは別permissionとして初期OFFを維持する。
- 製品cookieが不正・失効・別originの場合、Access service actorやhealthへ暗黙切替しない。workspaceとmanualの固定tenant queryを維持する。
- GoogleまたはChatGPT provider設定時にD1 bindingが欠落してもmanual／share業務routeを404にせず、manualは`503 D1_UNAVAILABLE`、share管理は`503 SHARE_MIGRATION_IN_PROGRESS`へ分類する。DB欠落をcookie期限切れ401へ分類せず、legacy password cookie、Access service token、tenant境界を維持する。
- product／Access sessionでメール属性がないroot shellは架空のメールを表示せず「アカウント」と示し、手順書操作はD1 canonical `/manuals`へ遷移する。`members.status: "ready"`のsessionではmember APIを利用でき、workspace越境一覧は404、editor/viewerの変更は403で拒否する。product logout後はprovider-only loginを再表示し、password formへ戻らない。

| ID | Given | When | Then |
|---|---|---|---|
| AC-001 | ログイン済みユーザー | ログアウトする | 保護画面にアクセスできない |
| AC-002 | A社ユーザー | B社のworkspace IDまたはresource IDへ一覧・取得APIから差し替える | Worker認可、workspace固定D1 query、D1制約で拒否され、B社の存在を推測できる情報を返さない |
| AC-003 | 有効な認証情報を持つユーザー | SCR-LOGINからログインする | tokenをブラウザJavaScriptへ返さずSCR-SHELLと所属ワークスペースを表示する |
| AC-004 | 未入力または無効な認証情報 | SCR-LOGINからログインする | ログインせず、何が起きたかと次の操作を日本語で表示し、エラーへフォーカスを移す |
| AC-005 | Access session/JWTが期限切れ、不正、または再認証を要求している | 保護画面または保護APIへアクセスし、その後再認証する | 接続障害と区別した期限切れ案内を表示し、JWTをブラウザJavaScriptへ露出せず、保護データを残さず、再認証後に利用を再開できる |
| AC-006 | activeなAccess user identity | D1対応workspace作成operationでワークスペースを作成する | 作成者をactiveなownerとして同じD1 atomic operation/batchで登録し、ワークスペースに属さない業務データを作らない |
| AC-007 | A社メンバー | B社のworkspace memberを一覧、追加、更新しようとする | Worker認可とworkspace固定D1 query/constraintで拒否され、B社のメンバー情報を返さない |
| AC-008 | owner、admin、editor、viewerが存在する | 参加コードの発行・期限切れ・再発行、メンバーの一覧・追加・ロール変更・停止、発行中の認証切替を行う | 発行者へBearerコードの影響と1対1共有を警告し、期限到達時は平文とコピー導線を消し、再発行は失効確認を行う。同一ユーザーの認証切替では遅延成功・失敗後に発行中状態を終了し、別ユーザーへ平文を表示しない。owner/adminの許可操作だけが成功し、editor/viewerの変更操作はWorker認可とworkspace固定D1 query/constraintで拒否され、通常APIのowner付与・変更は拒否される。移管はDEC-114の専用APIだけで、active owner本人→同一standard workspaceのactive非ownerに限り成功し、元ownerはadminになる。Personal・自己・越境・disabled/removed対象・移管後の旧ownerの再実行は拒否し、permitなし昇格と途中失敗はDBで拒否・rollbackする |
| AC-009 | active identityかつactive membershipの有効ownerが1人だけ存在する | そのownerを停止、削除、owner以外へ変更する、またはidentityをdisabledへ変更する | APIとDBで拒否し、ワークスペースに有効ownerを1人以上維持する。disabled identityのowner membershipは代替ownerに数えない |
| AC-010 | editorユーザー | 手動で手順書を作成して公開する | 公開URLで公開版を閲覧できる |
| AC-011 | 公開版が存在する | 下書きを編集する | 公開版の内容は変わらない |
| AC-012 | SCR-LOGIN、SCR-WORKSPACE、SCR-MEMBERS、SCR-SHELLを利用する | 読込、保存、失敗、権限不足、接続切断、期限切れが発生する | 該当する状態を区別して表示し、完了済み範囲と次の操作を日本語で案内する |
| AC-013 | キーボード、200%ズーム、スクリーンリーダー相当の検査環境 | Phase 1の主要操作を完了する | WCAG 2.2 AAを目標とする自動検査に重大違反がなく、フォーカス順、可視フォーカス、ラベル、エラー関連付け、状態通知、44px操作領域を手動確認できる |
| AC-014 | owner、admin、editor、viewerの各ユーザー | SCR-SHELLとSCR-MEMBERSを表示し、URLまたはAPIを直接指定する | UIはロールで許可された操作だけを有効表示し、非表示や無効表示に関係なくWorker認可とworkspace固定D1 query/constraintが不許可操作を拒否する |
| AC-015 | ログイン済みユーザー | Access session終了導線でログアウトを開始し、通信切断または終了結果を確認できない | 保護データとアプリ表示stateを直ちに破棄し、Access session終了を成功扱いせず、結果不明と再確認方法を日本語で案内する。Access cookieやrefresh tokenをアプリから操作しない |
| AC-016 | 同一ブラウザの複数タブでAccess再認証、Access session終了、workspace作成、一覧更新が並行する | 古い認証・session・作成・一覧応答または失敗が新しい操作より後に到着する | 検証済みsessionの認証世代が変わった時点で旧shellと保護データを即座に隠し、古いsession／workspace応答を破棄する。アプリからAccess cookieやrefresh tokenを操作せず、状態変更を自動再送しない。現在のAccess主体と最新一覧だけを表示し、別ユーザーのworkspace情報・作成前一覧・古い失敗表示で上書きしない。作成POST成功後の一覧再取得失敗は作成済みと明示する |
| AC-018 | StripeまたはDiscordの正規provider requestがAccess JWTなしでexact callback pathへ到達する | exact POSTとbody上限を確認し、raw bodyのprovider署名・署名対象timestampを副作用なしで検証し、有界parse/schema・allowlist検証後にprovider ID、payload digest、receiptと再実行可能なwork/outboxを単一のatomic operationで保存する | guard commit成功後だけproviderへ成功応答し、保存済みoutboxからQueue、外部API、業務D1、entitlementその他の副作用へ進む。Access/D1 userへ写像せず、`Origin`をcallback認証に使わない |
| AC-019 | 別method、subpath、body超過、署名欠落・不正・期限外、payload不正・provider ID欠落、allowlist不一致、同じID・異なるpayload digest、または通常アプリAPI／`GET /health/config`へのAccessなしrequest | callback境界を通過しようとする | method/path/body/署名/timestamp違反はparse前、payload/ID/allowlist違反はguard commit前、同じID・異なるdigestはatomic照合時に拒否する。receipt/work、provider成功応答、Queue、外部API、業務D1、entitlementの副作用を作らない。hostname全体やwildcard pathへBypassを適用せず、通常アプリAPIはAccess user、`GET /health/config`はservice tokenを必須にする。OQ-031の実装・recovery test完了前はpath別Access Bypassを有効化しない |
| AC-018-M2 | M2のStripe/Discord exact callback POST（署名の有無、body不正、env未設定を含む） | callback停止境界へ到達する | body読取、Origin／署名処理、KV／Queue／D1、外部fetch、`waitUntil`、成功ackを行わず、両入口で安定した `503 CALLBACK_MIGRATION_IN_PROGRESS` を返す。path別Access BypassはOFFを維持し、M5では副作用0をnegative proofする。 |
| AC-017 | owner/admin/editorが表示中の手順書を開いている | 未保存変更の有無、権限失効、別更新との競合、通信切断を含む条件でアーカイブする | 未保存変更は保護し、viewerと別workspaceは拒否し、表示時versionが一致する場合だけ非破壊アーカイブして一覧から除外する。revision pointerと内容を保持し監査ログを残し、結果不明時は自動再送せず一覧で確認する |
| AC-020 | editorユーザーかつ `capture.browserRun.egressVerified.enabled=true`、P0検証済み | 操作記録を開始する | Browser sessionが作成されLive View URLを取得できる |
| AC-021 | 記録中 | password欄へ入力する | 入力値はDB/ログ/Storageに保存されない |
| AC-022 | 記録中 | 危険URLへ遷移しようとする | SSRF防止で拒否される |
| AC-023 | DNS検査ではpublic IPを返す対象host、またはegressを迂回するWebRTC/WebTransport fixture | 承認済みhostへの実接続、subresource、直接通信を開始する | HTTP/TLS/application bytes送信前にactual peerで拒否され、1経路でも拘束不能ならBrowser Run起動・navigateが `BROWSER_EGRESS_NOT_VERIFIED` でfail closedになる |
| AC-024 | editorユーザーかつegress P0検証未完了 | mobile previewを開始する | Browser Runへ通信せず `BROWSER_EGRESS_NOT_VERIFIED` で拒否される |
| AC-025 | Browser Runセッション稼働中 | egress迂回発覚により検証済みflagをfalseへ戻す | 既存egressを即時遮断し、Live View失効・再発行拒否・全session終了を行う |
| AC-026 | click、input completion、navigation、scroll eventに入力値、秘密値を含み得るnavigation URL、未知field、機密target labelが含まれる | 保存可能eventを正規化し、日本語draft stepを生成する | sequence順の決定的なstepとなり、生入力値、秘密値、navigation URLのorigin／path／query／fragment、Cookie、Authorizationはeventにもdraftにも含まれず、外部AI APIを呼ばない |
| AC-027 | 署名済みcallbackのguard commit後にQueue投入、外部API、業務D1の一時失敗、processing lease期限、結果不明、同一ID・同一digestの並行再送が起きる | receipt/workを再開または照合する | 新しいworkを作らず、`received/processing/retryable/reconcile_required/completed/dead_letter` の状態に従って同じworkを維持・再開・照合・冪等successとする。receipt/effect由来のstable idempotency/correlation keyはoutboxのatomic保存時に確定し、lease generationをまたぐretryでも同じkeyを使う。sinkがidempotency keyを強制できる場合はsink側で重複を拒否し、強制できない場合はeffect単位のsingle-writer境界と決定的correlation markerによるoutcome reconciliationを必須にする。未知結果のまま同じeffectを自動再送せず、D1 preflight/searchだけを二重実行防止の根拠にしない。CAS成功後停止・lease takeover・旧worker復帰のnegative/recovery testでexpired/old generation workerをdispatcher/single-writer境界へ入れず、sink callを最大1系統にし、二重Issue・二重entitlement・二重課金を作らない。OQ-031のstore/coordinator選択は独立callbackマイルストーンC1に残し、実装で推測しない。受理済みworkを黙って失わない。 |
| AC-030 | 共有リンクが期限切れ | 閲覧する | 閲覧できない |
| AC-031 | 共有リンクを失効する、またはmembership/assetを失効する | 取得済みURLまたは同じWorker URLを再requestする | 毎回Access/D1または有効な共有grantとD1状態を再検証し、新しいrequestを拒否する。ブラウザへR2短期署名read URLを配らず、共有cacheのreuseで失効を迂回しない。既に受信済みbytesの回収は主張しない |
| AC-040 | Guide Me風再生中 | 対象DOMが見つからない | 勝手に進まず停止し理由を表示する |
| AC-050 | Stripe webhookが重複送信される | 処理する | purchaseまたはsubscription entitlementが二重反映されない |
| AC-051 | manual Aの都度払いが成功している | manual Bをエクスポートする | 権利なしとして拒否され、manual Aだけ30日間再出力できる |
| AC-052 | client_reference_idまたはPriceが改変されている | Stripe webhookを処理する | checkout intentとの照合に失敗し、権利を付与しない |
| AC-053 | パーソナルまたはチームの利用上限に達している | 新しい操作記録、招待、保存を開始する | 自動課金せず停止し、現在量と上限を日本語で表示する |
| AC-054 | Stripe Linkのメールがアプリのログインメールと一致する | workspaceに属さないユーザーが決済する | メール一致だけではworkspace権限を付与しない |
| AC-055 | `BILLING_FEATURE_ENABLED=false` | 新規購入と既存課金objectのWebhookを処理する | 新規Checkout Sessionは作らず、署名済みWebhookと既存契約の解約・返金・reconciliationは継続する |
| AC-056 | 期限後まで未完了・別Session・消費済みcheckout intentへの支払いevent | Webhookを再送する | entitlementを二重付与せず、自動返金queueと運用アラートへ一度だけ登録する。期限内完了後に遅延到着したeventは返金せず正規処理する |
| AC-057 | active/grace/read_onlyのTeam契約がある | メンバー1人または複数人でPersonalへの変更を開始する | Stripe APIへ通信せず `PLAN_CHANGE_UNRESOLVED` で停止する |
| AC-058 | R2使用量が100%で生成済みexportがある | 新規生成と既存成果物downloadを行う | 新規生成は拒否し、期限内の既存成果物downloadは成功する |
| AC-059 | 同じ購入操作のCheckout Session作成が並行実行または応答消失後に再送される | APIとStripeへ再試行する | 同じcheckout intentとStripe Sessionだけを返し、二重の支払い可能Sessionを作らない |
| AC-062 | 同じworkspaceでPersonalとTeamの購入を並行開始する | 両方のSession作成とWebhookを順不同で処理する | subscription用の支払い可能Sessionは1件だけとなり、対象自身を競合扱いせず、別契約へ二重entitlementを付与しない |
| AC-063 | DBへ照合できないsubscription modeの決済が成功する | draft/open/paid invoiceのWebhookを重複・順不同で再送する | entitlementを付与せず、subscription cancelと状態別のdelete/void/refundが冪等に完了して継続請求を残さない |
| AC-060 | AI feature flagがOFF | 手順書を作る | 外部AI APIが呼ばれない |
| AC-064 | 0.1.9のローカル下書きにタイトル、本文、利用者が内容を確認した画像、注釈、置換、手動maskがある | 「Wordで書き出す」または「PowerPointで書き出す」を押し、未認証ならログインを完了する | output gateから認証済みworkspace claimを一度だけ行い、元の形式へ戻ってsnapshotからOfficeファイルをダウンロードする。認証済みsessionでは再ログインを要求せず、本文と全画像を最新のedited renderとして含める。確認済み画像を編集した場合は再確認まで出力を拒否し、明示確認後のedited renderだけを含める。閉じたeditorの復帰は認証成功画面の明示クリックで発行された同一handoff／launch／fingerprint／形式の短期receiptを一度だけ消費し、completedやcloudRef単独では生成しない。 |
| AC-065 | Office出力対象に処理中、失敗、raw captureを含む要確認画像がある、または認証・claimが途中失敗する | Office出力を開始する | 画像を黙って省略せず、日本語で画像確認・明示操作・再試行を案内する。raw captureは利用者の確認までOffice/cloudを拒否し、確認後は同じ画像bytesを含める。認証途中のlocal draftと選択形式を保持し、PDFの認証output gate、公開OFF、共有cloud認証を変更しない |
| AC-066 | 担当交代前に原稿の改題やリンク再発行がある | 保存先を選び、発行時の題名・現在の題名または控え番号で検索し、確認後に停止する | 権限内の未停止分だけを返す。同じ番号の失効確認後だけ完了とし、別番号や別の保存先には操作しない。停止の応答が届かなければURLを消し、控え番号だけで再照会する。管理画面で照会中にタブを離れたら情報を隠し、復帰時は本人と保存先を再確認して照会だけ行う |
| AC-067 | 説明の1行目から作った見出しと個別の見出しがある | 説明を修正し、取り消しとやり直しの後に保存する | 前者は検索・再表示・印刷まで訂正される。後者は明示操作なしに変更されない。128文字の境界で文字が壊れない |
| AC-068 | 共有先の画面に収まらない説明と複数の確認枠がある | 続きと先頭を行き来し、1枠目を押した後に画面を回転する | 説明の移動は記録されず、次の枠と順番を確認できる。閲覧不可になった場合は中断を案内し古い内容を表示しない |
| AC-069 | 所属先がない、または同名の所属先が複数ある | 記録方法を開く。所属先を切り替えて原稿を開く | 案内を読んでも記録やデータ作成は始まらない。サンプルは保存前でも開ける。原稿の保存先は変わらず閲覧範囲が分かる。個人ワークスペースが使えない場合、HTMLの403には初回保存と再ログインの案内が出る |
| AC-070 | 同名の配布版が複数あり、担当を交代する | 期限と控え番号を照合し、停止の返事を待つ間に管理画面を閉じ、所属先を切り替えて「一覧を更新」する | 発行時の題名、管理対象と番号を識別でき、コピーの結果は直近の操作だけに出る。権限の再確認中は管理者の欄を表示しない。元の所属先で同じ番号を照会し、停止操作は再送しない |
| AC-071 | 画像付きの長い原稿を改訂し、配布中の版がある | 文字を選んで保存し、画像の再表示を待つ間にもう一度保存する。共有設定を開く | 保存を確認した同じ手順の入力位置と選択方向を維持。題名の前後の空白を除いても選択した文字は同じ。狭い画面で現在の手順番号が分かる。発行時と保存時の題名・確認できた日時を比較できる。リンクと控え番号を別々に扱える |
| AC-072 | 受講者が複数の確認箇所を含む配布版を開く | 練習開始前の案内を読み、練習を中断、再開、完了する。最後の手順を見直す | タブを離れると進捗が消えることが分かる。閲覧中の再開位置と残数を読み上げの説明に含める。最後の手順の見出しへ戻り、次の箇所が何番か分かる。短い画面で切り替えてもボタンにフォーカスを残し、拡大図を見せる。新しい閲覧権限や練習履歴を作らない |
| AC-073 | 端末に既存の下書きがあり、新しく記録する | 画像または下書きの書き込みが失敗する。保存先の応答が遅れる。復旧後にやり直す | 開始できない理由と再試行の方法が分かる。画面サイズ・既存の下書き・記録先に影響を与えず、確認用データは残らない。時間切れ後の完了やタブの切り替えで記録を始めない。再試行で1度だけ記録を開始できる |
| AC-074 | 画像の扱いを確認して記録を始める。同じ題名・手順数の下書きが複数ある | 0手順で終了するときの撮影を切り替える。記録完了後、同じ画面と開き直した一覧の両方から1本を選ぶ | 開始前に未加工の画像が残ると分かる。0手順の結果をスクロール中も読める。完了直後は応答のIDに一致する下書きにだけ「今回の記録」を示す。再訪時は更新日時や一覧内の番号で区別し、キーボードでも選んだ1本だけが開く |
| AC-075 | 初めて開いた作成者と共有リンクを受け取った人が、それぞれ次の操作を選ぶ | 拡張の案内、サンプルの説明、ログイン欄へキーボードで移動する。ログイン方法の取得を再試行し、不完全な共有リンクも開く | 記録前に未加工画像の扱いが分かる。下書きと保存されない編集体験を区別できる。ログイン方法の取得失敗を重ねて表示しない。共有リンクの不備では認証やパスコード入力を要求せず、再入手方法を案内する。同じタブでは前の入力や本文が残らず、遅い応答でも再表示されない |
| AC-076 | 作成者が画像を参照しながら手順の説明を直し、見直す | サンプルを390×844と320×568で開く。文字を2倍にして説明を編集し、長文の入力、読み返し、画面の縮小、Tabでの移動を試す。架空の原稿では日本語入力中の縮小と保存の競合を確認する。Ctrl+End の直後に先頭へ戻って保存し、画面を縮めてから再び Ctrl+End で追記する。入力直後に説明を選択し「読者表示」を開く。編集に戻り、説明を選択したまま画面を390×844から390×320へ縮める | 表示できるときは画像、手順、説明、操作列の位置を保つ。欄が伸びても入力位置やフォーカス枠が隠れず、読み返し中は文末に飛ばない。文末での追記はそのまま読める。警告が出ても本文と選択を維持する。選択後に「読者表示」がずれず、戻ると選択範囲と向きが保たれる。縮小しても選択した説明欄が下の操作列に隠れない。操作はキーでも到達できる |
| AC-077 | 発行者が管理者に控え番号だけを渡す | 320×568でコピーし、568×320に回転する。共有画面の先頭からキーで番号へ移動する。コピーの拒否、許可待ちの移動、手動選択、期限到達を試す | 番号へ移動しても書き込みは起きない。画面を回転してもコピー操作と結果を確認できる。遅い応答で選択先や成功表示が入れ替わらない。旧版のコピーを待つ間に別の版へ切り替わっても、新版が未停止の警告は手動コピーや再コピーで消えない。期限後はリンクを消し、照合用の控えをキーで確認できる |
| AC-078 | 作成者が全体の注意文と各手順を修正し、続きを編集する | 320×568で全体説明と本文を別々に入力し、横向きにして閉じる。高さ240・320・480pxで並べ替えへ移る。横向きで手順を一つ上へ動かし、元の位置に戻す。保存を遅らせて再度 Enter を押す。次の保存では応答前に別の欄へ移る | 入力先と内容を混同しない。キーで戻れ、移動だけでは順番が変わらない。順番を変えても見出しと本文の選択を保ち、現在の番号を示す。保存の送信は1回。応答時の選択範囲または保存ボタンの位置を保つ |
| AC-079 | 受講者が配布版の二つの注目箇所を確認する | 両方の拡大図を並べ、Tab で選んだ後と拡大中に画面の幅を変える。Esc で戻り Enter で再度開く。閉じる処理中に隣へ移動して再び拡大する。練習中の強制配色、期限切れ、タブ復帰時の閲覧拒否も試す | 選択した箇所を保ち、画像全体を別に開ける。練習で押す位置と番号が分かる。追加の画像取得は発生せず、許可を失うと回転後も画像が戻らない |
| AC-080 | 作成者が保存前の原稿を読み、同じ手順の編集へ戻る | 逆向きの文字選択、同じ画像への異なる注釈、低い画面、説明だけの手順、再試行、遅れて届く拒否と表示中の拒否を確認する | 先頭の重複だけを省く。表示中の合成済みPNGは再変換せず、再取得もしない。元画像が同じでも別の手順の印を使わない。手順ごとの画像と注目箇所が一致する。拡大・読者表示の順に閉じ、元の選択と履歴を保つ。保存・発行は起きない。閲覧権限が切れたら原稿を閉じる。サンプルは API と永続保存を使わない |
| AC-081 | 作成者が20手順を含む原稿を Word と PowerPoint の両方で確認する | 処理した数と総数を確認する。低い画面で文字を拡大し、キーで末尾まで読む。認証直後・画像変換中・最終照合中の編集、日本語変換、画像編集、削除と容量エラーの競合を試す。容量超過後に分割し、先頭と最後の2手順、残り18手順の順で複製する | 認証から戻っても取消の案内は出ない。処理した分だけ進み、最後にファイル名とダウンロード開始を表示する。原稿を変更したら出力は0件。自動保存で中止の案内が消えず、再試行で最新の加工済み画像だけを出力する。画像編集中は出力操作が無効。古い容量警告は出ない。元の20手順を保ち、2手順と18手順を確認後に別々に非公開で複製できる。分割時は0件と全件を禁止する |
| AC-082 | 作成者が端末の下書きを再び開く | 題名と説明を入力した下書きの読み込みを止め、待機案内を確認する。読取中に別の下書きを指定し、読取失敗時の再試行、原稿がない場合の一覧からの復帰、保存の取消、複製・削除・追加・取り消し・やり直し後の再読み込みを試す | 読み込み前に空の編集欄や保存済み表示は出ない。待機中は再試行を選べる。失敗しても空の原稿を作らず、再開すると指定した原稿の題名・説明・選択位置が戻る。入力や確認が進行中のタブを別の原稿に置き換えない |
| AC-083 | 原稿で離れた注目箇所を比較する | 2つの枠、3つ以上の枠、広い枠と小さい枠の混在を試す。原寸、拡大、全体表示を切り替え、TabとShift+Tab、回転、閉じてすぐ開く、権限切れを試す | 番号どおりに加工済みの画像を拡大し、広い枠では画像全体を開く。拡大の中でフォーカスが循環し、原寸のときのみ画像の移動と矢印の案内がある。再取得せず黒塗りを維持する。閉じたら選択位置が戻り、権限切れのときは画像を残さない |
| AC-084 | 作成者がスマートフォンで手順の見出しを直す | 幅320pxで手順7の見出しを読み、改行の挿入、複数行の挿入と貼り付け、2回ずつの取り消し・やり直し、日本語の変換・取消、画面の回転を試す。画像の読み込み中に見出しを選択してスクロールし再保存する | 見出しは画面幅に合わせて折り返し、保存する文は1行。操作中の見出し、カーソルの位置、目次と説明を照合する。範囲選択後は画像の再表示までスクロール位置を保つ。未確定の文字は目次や保存に反映しない。読者表示・印刷でも確定した見出しを使う |
| AC-085 | 受講者が最後の手順の2つ目の枠から練習を再開する | 1つ目を押して中断し、画面の高さを変えてボタンとキーボードで再開する。短い説明と長文を試す | 表示に必要な余白があれば進捗、説明、枠の全体が同時に見える。長文の冒頭を飛ばさない。再開だけでは進捗が増えず、Tab で残る枠へ移り Enter で進む |
| AC-086 | 作成者が記録を短くして必要な画像だけを確認する | 画面が変わって画像が欠けた手順を開く。枠のないクリック画像も確認する。短縮案と残す手順を比較し、黒塗りした画像を「原寸」で開く。差し替え中にも試す | 操作を繰り返さずに補う案内がある。欠落を自動承認しない。枠のないクリックでは押す前の画面との照合を促す。差し替え、枠の手描き、枠なしでの確認を選べる。加工済みの画像の左上から読み、印へ移動できる。拡大と終了で確認数は変わらない。差し替え中の同じ画像は開けない |
| AC-087 | 最後の枠の後に読むだけの手順がある | 枠をすべて押し、最後の手順で練習を中断して再開。前の手順に戻り、再度進む。最後の画像の遅延、破損、操作枠がある画像の差し替え失敗、参照も画像状態もない古い手順も試す | 目視する手順では「最終確認」を示し、押した枠数は維持する。結果に進むまで完了にしない。枠を残して移動した場合には全枠を押した案内をしない。確認用の画像を待つ。失敗時は枠を減らさず、結果で欠落を示し完了にしない。未完の結果から再開できる。途中で表示を待たずに進んだ画像に戻れる。説明だけの古い手順に画像の警告は出ない。短い画面で説明の最後まで進める |
| AC-088 | 手順を短くして最後の確認点を書き、受講者が小さな画面で練習する | 項目名と確認点を一部記入し、手順を外して戻す。変換中、Enter の長押し、空白、複数行、破棄の取りやめ、表示サイズ変更を試す。高さ320の画面で短い指示と拡大図を開く | 残す手順の確定した記入だけを数え、空欄でも作成できる。未記入欄へ移動し、意図しない改行を避ける。最後の確認点は160文字までで、改行と選択範囲を保てる。日本語の本文と入力欄の文字サイズが違うときも、縮小後に文末や途中の選択位置を読める。記録中の新しい手順、短縮案、練習結果の文字は移動の開始時から不透明とし、動きを減らす設定では移動も止める。画像不足を下部に示し、移動しただけで説明のみに変更しない。目視確認済みのクリック画像に練習用の枠がない場合、手順一覧と出力前の画面から照合に戻れる。処理中の画面に枠を付けないよう案内し、枠なしでも出力の条件は変えない。末尾までスクロールできる。練習では拡大図の下端まで見え、押す前に進捗を増やさない |
