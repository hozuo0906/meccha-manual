# API契約

Status: Accepted

## 印刷した版と練習の続き（DEC-128）

- 印刷プレビューの本文は元の題名を保つ。各ページ上部に保存済みの原稿・公開版・配布版の別と、[Word のフッターと同じ省略規則](manual-local-office-export-api.md)で整えた題名を表示する。省略処理を使えないときは「手順書」とする。印刷用フォントは利用可能なら BIZ UDPゴシックを優先し、画面のフォントは変えない。
- ブラウザーが対応する場合に用紙の下余白にページ番号と総ページ数を表示する。印刷の領域は各ページに余白を取り、最終紙にも見出しを残す。ブラウザーのプレビューでの見え方は用紙、設定、利用できるフォントに依存する。
- 下書きがなく公開版のみを開く場合、参照中の版が公開状態であり、再取得した現在の公開版と一致するときだけ印刷を許可する。準備前、印刷直前の照合、画像とロゴの準備は省略しない。権限の拒否、版の差し替え、画像欠落では印刷しない。
- 配布版の練習で画像を拡大するときは現在の枠を優先する。同じ画像の複数の枠がその倍率で一緒に収まれば位置を合わせて見せる。利用者が動かした画面を自動で戻さない。位置の調整だけで閲覧権限、通信、進捗を変えない。

## 共有する内容と原稿を照合する（DEC-127）

- 認証済みの `/manuals` は本人の個人領域の一覧。保存先のメンバーが読める原稿と、リンク作成時に固定された配布版を一覧・編集・共有設定で区別する。再編集しても配布版は更新されない。
- リンクとパスコードの両方を知る相手が閲覧できる。別々に伝える案内、編集不可、PDF保存と印刷が可能なこと、停止後も出力物は回収できないことを発行前に示す。確認後に有効期限を変えたら再確認を求め、再確認まで作成リクエストを送らない。送信したら、対象の原稿名・手順数・画像数と、期限、パスコード、確認、作成ボタンを応答まで固定する。この間に共有設定を閉じても送信は取り消されない。入力や権限等の理由で拒否されたら、その場で条件を訂正できる。結果不明なら同じ原稿・同じ内容・同じ操作での再試行を案内する。条件を固定し、開き直しても勝手に再送しない。再描画時にパスコードを入力欄へ書き戻さない。他の原稿を開いた後に届いた応答で、その原稿にリンクを表示しない。
- 結果不明の直前の要求を、同じタブで再試行できる。ほかの手順書を開いたり、その共有設定を見たり停止したりしても、それだけでは破棄しない。題名が同じでも手順書IDで区別する。前回の入力を別の手順書へ転記しない。別の発行要求の送信、認証切れ、画面の再読み込みをまたぐ復元は行わない。
- 発行・停止の認証切れ（401）は保護された画面を閉じ、ログイン後に共有設定で状況を確認するよう案内する。未保存の入力も消えるため、変更を保持したまま再試行または停止する場合は実行前に注意を示す。前回の発行結果が不明ならその旨も示す。再ログインで自動の再送はしない。共有設定の取得に必要な権限がない（403）場合と閲覧専用の場合には、発行者または保存先の管理者への停止依頼を案内する。権限不足時には発行の有無を表示しない。
- 未保存の変更がある時点で新しいリンクの作成要求を送らない。結果不明になった要求の再送だけは、同じ手順書・保存済みの原稿ID・内容の版が一致する場合に限り、元の題名と期限を示して追加確認を求める。取消は送信ゼロ。承諾したら直前と同一の要求を使い、認証切れで閉じる場合を除き、未保存の入力は画面に保持する。保存APIを呼び出さない。サーバーの権限・版・有効期限・冪等性の検査は変更しない。 同じ手順書の発行・停止要求の結果が返る前に共有設定を閉じる場合、処理が完了してから編集するよう促し、ログイン切れのときは未保存の入力を失うことも示す。
- 作成済みのリンクには期限と、対象の手順書で最後に照合した保存済みの原稿名を表示する。原稿の新しい名前とリンク先の題名は異なる場合がある。停止の確認にも同じ原稿名と期限を示す。発行済みのトークンとパスコードを停止確認に含めない。期限内でも発行者の権限等によって開けない場合がある。共有設定を開いたとき、表示中に期限が来たとき、コピーするときに期限を確認する。期限後はURLとコピーの案内を消し、停止操作を残す。取り消したら停止要求を送らない。 共有設定の照会では、操作者が管理できる範囲で未停止の1件を優先する。期限切れ、停止済みの旧リンクと同じ発行日時でも停止対象を識別できるようにする。期限後にコピーを促す警告が残らないようにし、停止の成否を確認できない旨の表示は消さない。
- 共有設定では発行時の題名と保存済みの原稿を並べる。発行日時は管理用GETで取得した `createdAt`、原稿の保存日時は同じ原稿で保存内容の確認ができた `draft.updatedAt` を使う。未保存中は保存日時を、日時を取得できない場合はその日時を表示しない。題名の一致と後から保存された時刻を根拠に、発行後の保存に気付けるようにする。本文の差分や閲覧可否は推定しない（DEC-132）。
- 認可済みの配布版でのみ、リンク作成時の内容であることを示す。狭い画面で本文の下にある画像への入口は表示済みの画像だけを使い、追加の取得・手順の変更・練習の加点は行わない。画像が一部しか見えないときも入口を残し、移動後の位置で再判定する。練習を開くだけでは本文の幅と読書位置を変えない。全画像とロゴの準備後に限り印刷できる。印刷では題名を各ページ上部に繰り返し、対応するブラウザーでページ番号と総ページ数を印字する。長い題名は繰り返し部分を省略表示する。
- 枠がある場合だけ、練習前にタブを離れた場合のリセットを示す。練習を中断して配布版の閲覧に戻ったときは、再開位置・残数とこの注意を同時に参照できる。全枠の練習を終えた複数手順の配布版は、そのまま最後の手順に移動して見直せる。画像を切り替える操作と閲覧位置の移動だけで練習を進めない。追加のAPI、永続化、利用状況の送信は行わない。

## 共有画面での画像の準備と読み直し（DEC-126）

- 共有の本文、ロゴ、画像の API、期限、閲覧許可の扱いは従来どおり。表示ごとに手順画像の通信を応答本体の取得まで最大8件、描画中を含む処理全体を最大10件に制限する。読み込み待ちも全件を準備中と数える。選択先付近を優先し、古い順の処理も進める。再試行はキューの先頭へ入れる。別扱いのロゴも印刷・練習の可否に含める。
- 注釈付き画像は合成した画像の復号が済むまで表示しない。合成に使った元画像の一時 URL は使用後に解放する。失敗時に元画像を代わりに表示しない。許可拒否、期限切れ、離脱では表示・拡大・練習と待ち行列を破棄し、古い応答を無視する。再表示は閲覧許可の再確認後に限る。
- 目次は Tab で現在行へ移り、上下キー・Home・End は候補の移動、Enter は本文への移動とする。共有先の既存の位置情報には手順のインデックスだけを残す。失敗先の案内から別手順に移った間は元の位置を上書きしない。再読込からは「読んでいた手順」に戻るか、新しい行を選んで読み進められる。練習の結果や拡大位置は送信・保存しない。

## 手順検索と Web の一覧（DEC-124）

- 検索、並べ替えの表示、強調はブラウザー内で処理する。Web 一覧の検索対象は取得済みの最大200件のタイトル。更新の新しい順・古い順とタイトル順を切り替える。保存済みの原稿とサンプルでは、手順番号、見出し、説明から探せる。番号と文字列の照合は[拡張の検索](extension-recording-and-review.md)とそろえる。
- Webで原稿を開いたとき、手順の見出しが、説明を整形した先頭行と一致する場合は、説明の変更を見出しにも反映する。拡張からの初回保存と同様、前後の空白を取り除いた説明の1行目から前後の空白を除き、先頭128文字までをUnicodeコードポイント単位で採用する。説明が空なら既存の見出しを残す。異なる見出しは明示操作でのみ変更する。新規追加時の仮の見出しは、最初の説明に合わせる。変換中や入力途中に見出しと一致しても連動を再開しない。連動の選択は編集中だけ保持する。再読込み時は保存された値から判断する。追加の通信は行わず、保存する項目は従来どおり `title` と `instruction`。既存の配布版は変えない。
- 共有画面の操作練習では説明の続きと先頭への移動、対象の枠までの移動と案内を端末内で処理する。閲覧中の再確認で401・403なら古い画面を破棄して作業を止め、共有元に最新版を確認するよう案内する。期限の満了、通信障害とは案内を分ける。
- 絞り込み中の上下キーで原稿の順序を変えない。検索語を API・保存原稿・URL・計測へ追加しない。端末の下書き・認証済みの一覧・公開サンプルの範囲をまたいで検索しない。
- Web では「手順 2の説明」などの手順番号と、パスコードの必須指定と文字数を対応する入力欄のラベルに含める。共有閲覧の「次の箇所」は手順番号を読み上げ名に補い、練習で拡大している位置は元の枠の外側で示す。いずれもリクエストと保存内容は変えない。
- 一覧を開いたまま背面にある本文の編集や保存に移動しない。別の手順書の読込に失敗した場合、表示中の原稿の識別と再読込先をそろえる。選択と異なる ID や他の保存領域の応答を表示しない。認証・認可の拒否を確認した場合は保護対象を閉じる。
- 狭い画面での「出力」は選択肢を開く。Word・PowerPoint は結果を表示して出力メニューを保つ。続けて別の形式を選んでも、その都度権限と保存版を再確認する。サンプルの操作から実データを送信しない。
- Web の編集では幅761～1100 CSS px で「編集と出力」を使う。未保存の変更がある場合、PDF・印刷に保存が必要なことを示す。既存の保存権限と出力権限がある場合だけ保存ボタンを案内する。保存を明示的に選んで同じ手順書の保存結果を確認できたら PDF ボタンへ戻る。プレビューや印刷は別の操作で開始する。保存に失敗したときや競合したときは編集中の入力を残す。
- 共有の練習で横長の枠を拡大するときは、現在の閲覧許可で描画した画像だけを使う。全体の二重枠と拡大図は同じ箇所を示す。左側・中央・右側の表示切替だけで練習の進捗は変えない。切替のための取得・送信・保存は行わず、閲覧が許可されなくなったら拡大図も破棄する。
- 共有画面では画像の準備中や読込失敗で止まっている機能を示す。エラーの手順番号から該当画像に移動できる。移動だけでは再取得せず、再読込には現在の閲覧許可を使う。ロゴだけを読み込めなかった場合は元のリンクから開くように案内する。許可が失われた場合は引き続き全体を閉じる。

## 拡張内の操作記録・画像確認（DEC-119）

記録用の内部メッセージ、遷移前の画像の有効範囲、操作文と画像の違い、記録終了後の確認は[操作記録と編集の契約](extension-recording-and-review.md)に従う。HTTP の新規経路や Product Event は追加しない。クラウド移行と認証の契約は[ゲストオンボーディング](guest-onboarding-and-claim-api.md)に従う。

## 保存先と出力の再開（DEC-120）

新規保存時に確認した個人ワークスペースをサーバーで照合する。既存の保存結果を確認するだけの経路では本文や画像を再送しない。PDF は認証済みの既存 API で同じ保存結果と版を取得し、Web 上の印刷プレビューへ戻る。ブラウザの印刷画面でファイルの保存を確定する。

拡張 0.2.0、0.2.1、0.2.2 は引き継ぎ先の fragment に `claimProtocol=2` を付け、`meccha-manual/cloud-claim-v2` のメッセージだけを受ける。古い Web 画面から原稿や画像を取り出すことはできない。Web 更新後に改めて操作する。旧拡張と新しい Web の組み合わせも含めた対応範囲と失敗時の扱いは [ゲストの保存・出力契約](guest-onboarding-and-claim-api.md) に従う（DEC-121）。

Web 版 Word・PowerPoint の出力時は既存の同一オリジンの `/manuals` と手順書の詳細 API で個人領域、権限、表示中の保存版を再照合する。照合に編集途中の本文は送信しない。[端末での Office 出力](manual-local-office-export-api.md) を参照。

## 登録後サンプル投入とD1アーカイブ（段階D、DEC-115）

既存の製品sessionまたは検証済みhuman Access主体を認証し、active identity・workspace・membershipをWorker/D1で照合する。writeは既存のsame-origin条件を要求する。認証不足は401、権限不足・origin違反は403、非対応メソッドは405、storage利用不能は503とし、JSON応答はno-storeとする。

### `POST /api/workspaces/{workspaceId}/sample-manual`

- 本文なし。互換上、空白または空object `{}` も受理する。任意のmanual・画像・workspace・operation指定、未知field、配列、nullは400 `INPUT_INVALID`、不正JSONは400 `INVALID_JSON`、上限超過は413。workspace ID不正は400 `WORKSPACE_ID_INVALID`。
- active Personal Workspaceの`created_by`本人かつactive ownerだけが実行できる。他人のPersonal、Personalの非owner、Team/standardはownerでも403 `ACCESS_FORBIDDEN`。guestでの保存や登録時の自動投入はしない。
- 200 `{ status: "seeded", manualId }` または200 `{ status: "alreadySeeded", manualId }`。固定6手順・同梱PNG 3枚を通常のclaim asset予約・R2保存・finalizeで確定する。ASSETS bindingへのRequestは資格情報を複製せず固定同梱画像だけを読む。画像binding欠落・取得失敗は503 `SAMPLE_ASSETS_UNAVAILABLE`。その他のD1/R2結果不明は既存503分類を使う。
- `sample_manual_v1_`はサーバー専用operation prefix。公開claim-intent、asset upload、finalize、statusのoperation検証では400 `OPERATION_ID_INVALID`として拒否する。クライアントは内部intentを操作しない。
- 未アーカイブcompletedは同じmanual IDを返す。改名・編集でも同一性は変わらない。途中失敗は同じpendingを再利用し、15分の期限を過ぎたpendingはexpiredへ遷移して次operationへ進む。workspace＋直前intent IDからoperationを決定し、同時実行も単一manual・3 assetへ収束する。同時finalizeがともに`seeded`を返す場合も同じmanual IDとなる。競合は409（`VERSION_CONFLICT`または既存claim/asset競合コード）で、権限を失った後の再試行は拒否する。保存応答消失は同じendpointの再試行で回収する。アーカイブ後だけ次のmanualを作る。

### `POST /api/workspaces/{workspaceId}/manuals/{manualId}/archive`

- 本文は`{ expectedUpdatedAt: string }`のみ。表示中の`manual.updatedAt`を送る。未知field・不正JSONは400、欠落・不正日時は400 `MANUAL_ARCHIVE_VERSION_INVALID`。既存manual取得のworkspace UUID・manual UUID検証も適用する。
- owner/admin/editorが対象workspace内の未アーカイブmanualだけを操作できる。viewerは403 `MANUAL_EDIT_FORBIDDEN`、別tenant・存在しない／既にアーカイブ済みmanualは404 `MANUAL_NOT_FOUND`。
- 200 `{ archivedManualId }`。workspace・active identity/membership/roleと`expectedUpdatedAt`を条件付きUPDATEで再照合し、`status = archived`と`archived_at`だけを更新する。migration 0010の`manual_archive_events` INSERTと同じD1 batchで原子的に確定する。監査行のINSERT OR REPLACEによる置換も既存id／manual_idで拒否する。監査失敗では全体rollbackし、revision pointer・下書き・公開版・step・assetは保持する。
- CASまたはbatch直前の権限変更で更新件数が一致しない場合は409 `MANUAL_ARCHIVE_CONFLICT`。結果不明は503 `MANUAL_ARCHIVE_RESULT_UNKNOWN`で、一覧を再読込して確認し自動再送しない。成功後の再送は404で、新たな監査・副作用を作らない。復元・物理削除APIは今回追加しない。

一覧`manuals[]`と詳細`manual`にbooleanの`isSample`を追加する。workspace内の予約prefixを持つcompleted新規claimとmanualの対応から導出し、タイトルから推測しない。改名・編集後もtrueを保持し、通常manualはfalse。アーカイブ済みは通常一覧・詳細から除外する。Product Eventの追加・payload変更はない。

## 公開の静的サンプル（段階A、DEC-111）
## 公開の静的サンプル（段階B、DEC-111／DEC-113）

`GET /manuals/sample`と専用JS／CSS（`/assets/manual-sample.js`、`/assets/manual-sample.css`）は認証不要の静的資産とする。画像配信は`GET /manuals/sample/images/{name}.png`の1経路で、`list`／`form`／`complete`だけを同梱PNGへ対応づけ、未知名・非GET・資産binding欠落は404とする。fixtureの画像にdata URLや外部画像を使わない。

sample modeは通常エディタの編集状態へ固定fixtureを投入し、文章・手順構成とundo／redoをタブ内メモリだけで編集できる（canEdit=true、canWrite=false、canOutput=false）。全API呼出しとworkspace URL構築をmodeで拒否し、`/api/`へのread／writeはともに0回とする。読み直しは変更破棄確認後のfixture再投入と履歴初期化で完結し、保存は登録／ログインの案内だけを表示する。共有・PDF／Office・画像編集・brandingは個別入口でも遮断する。identity／workspace解決、D1/R2、guest content永続化、claim、Product Eventを使用しない。既存`/manuals`・業務APIの認証・認可境界は維持する。新規API・migrationはない。

### Issue #283 認証資格情報の優先順位と OAuth start 一時データ整理（2026-10-04）

業務 route の選択は環境設定の fallback より request credential を先に評価する。product cookie は常に product D1 route を選び、存在するだけでも不正値を Access／Supabase へ fallback しない。Access assertion は Access の issuer・audience・JWKS、human actor、active identity、workspace／role 認可を通す。product cookie がなく、Supabase が設定済みの legacy access／refresh cookie がある場合は、Access と product provider が設定済みでも legacy Supabase route を選ぶ。Supabase 未設定の legacy cookie は認証根拠として扱わず、設定済み product provider または Access の fail-closed 応答へ進む。

`GET /api/auth/{provider}/start` は provider、`APP_BASE_URL` と request URL origin の完全一致、return path、rate limit、DB の事前検証を通過した後、`expires_at <= 現在時刻` の既存 `oauth_transactions` を最大100件だけ削除し、新しい transaction の INSERT と同じ D1 batch で確定する。preview／workers.dev／別名originからは limiter、cleanup、INSERT、cookie、provider redirectへ進まない。cleanup または INSERT の prepare／bind／実行が失敗した場合は `503 AUTH_STORAGE_UNAVAILABLE` とし、redirect、cookie、部分的な INSERT／cleanup を成功扱いにしない。有効期限内の transaction（consumed を含む）、`auth_sessions`、identity、workspace は変更しない。

### 製品認証（Issue #283 / ADR-0041）

`GET /api/auth/providers` はGoogleとChatGPTの利用可否booleanだけを返す。`GET /api/auth/{google|chatgpt}/start?return=/` は許可した同一originの戻り先だけを受け、Authorization Code + PKCEを開始する。callbackはstate・nonce・期限・一回消費・issuer・audience・署名を検証し、Googleはverified emailを必須とする。Googleのissuerは公式OIDC仕様にある`https://accounts.google.com`とlegacy値`accounts.google.com`だけを受け付け、identityへ保存するissuerは常にHTTPS canonical値へ統一する。SIWCは登録済みconfidential clientの`client_secret_basic`だけを使い、未登録・未有効化なら503で非表示とする。

開始ごとのPKCE verifier／nonceは、短命のHttpOnly cookieに一時保持し、providerとSHA-256(state)から構成したtransaction固有名へbindする。D1にはstate／verifier／nonceのhashだけを保存し、stateの平文やverifier／nonceをD1、R2、ログへ保存しない。stateは生成値のbounded形式だけをcookie名の導出に使う。同じproviderの二つのstartを同じbrowserで行っても、callbackはstateに対応するcookieだけを読む。

認証成功時は既存D1 `identities(issuer, subject)` を再利用またはPersonal Workspace bootstrapし、平文tokenは返さずSecure・HttpOnly・SameSite=Laxの製品session cookieを発行する。成功callbackでは競合するlegacy Supabase access／refresh cookieを端末から消去し、Supabase remote logoutは追加しない。これにより同じbrowserで続くproduct logout後のreloadが旧legacy accountへ戻らない。Googleは検証済みtokenのsubをsubjectに使い、SIWCは`siwc:` + SHA-256(JSON配列 `[registeredClientId, verifiedTokenSub]`) をsubjectに使うため、同じsubでもclient IDが異なれば別identityとなる。メール一致による自動linkは行わない。D1の`auth_sessions`はtoken hash・期限・revocationだけ、`oauth_transactions`はstate／nonce／verifier hashだけを保持する。`GET /api/session`、workspace、manual、shareの製品経路はこのsessionを使い、製品providerが設定済みで製品cookieがない（自然期限切れを含む）かつAccess assertionもない場合は`401 SESSION_REQUIRED`で製品ログインへ戻す。Access assertionがある場合はAccessの検証へ進み、service tokenは業務経路で`403`とする。Access service tokenと`/health/config`へ製品cookieをfallbackせず、不正・失効cookie、期限切れ、別origin、tenant越境は拒否する。
製品provider設定時のmanual／share業務routeはD1 bindingの有無だけでdispatchを無効化せず、DBが利用できない場合も各helperのstorage境界へ到達させる。manualは`503 D1_UNAVAILABLE`、share管理は`503 SHARE_MIGRATION_IN_PROGRESS`を返し、DB欠落を製品cookieの期限切れ401へ分類しない。legacy password cookieは従来のSupabase routeを優先し、不正な製品cookieはAccessまたはlegacyへfallbackしない。公開shareの`/s/` viewer／token・grant API／assetはcredential-selected routeから独立してdispatchし、share管理APIは保護routeの認証境界を維持する。
製品cookieが存在する`GET /api/session`、workspace、bootstrapのsession読取でD1 bindingが欠落した場合は、期限切れと断定せず`503 AUTH_STORAGE_UNAVAILABLE`を返す。cookieがない場合のprovider設定済み・Access assertionなしは従来どおり`401 SESSION_REQUIRED`とする。

callbackの失敗は、JSONを要求するAPIには日本語のcode/messageを返す。ブラウザのHTML要求では、検証済みtransactionに保存された許可済み同一originの`return_path`を日本語の再試行リンクとして表示し、失敗のHTTP status/messageを保ったまま、利用者がリンクを選んだ後もhandoff／Office形式のsessionStorageを維持できる状態にする。transactionを検証できない場合だけ、秘密値や外部戻り先を含めない日本語メッセージと同一originのログイン画面リンクを返す。どちらの場合もstateから導出した対象transactionの一時OAuth cookieだけを消去し、形式不正・未知stateでは他のpending cookieを消去しない。`no-store`を指定する。`return_path`は`/`、`/onboarding/continue`、`/manuals`の固定pathだけを許可し、任意URL・query・fragmentへ拡張しない。
callbackの失敗は、JSONを要求するAPIには日本語のcode/messageを返す。ブラウザのHTML要求では、検証済みtransactionに保存された許可済み同一originの`return_path`を日本語の復帰リンクとして表示し、失敗のHTTP status/messageを保ったまま、利用者がリンクを選んだ後もhandoff／Office形式のsessionStorageを維持できる状態にする。startのlimiter／provider設定／D1失敗も、HTML要求には同じoriginの検証済みreturn pathへ戻るブランド付き日本語復帰画面を返し、API要求には既存のJSON code/messageとstatusを返す。runtime設定を検証できない場合は未検証originへリンクせず、利用者へ設定確認と再試行を案内する。transactionを検証できない場合だけ、秘密値や外部戻り先を含めない日本語メッセージと同一originのログイン画面リンクを返す。どちらの場合もstateから導出した対象transactionの一時OAuth cookieだけを消去し、形式不正・未知stateでは他のpending cookieを消去しない。`no-store`を指定する。`return_path`は`/`、`/onboarding/continue`、`/manuals`の固定pathだけを許可し、任意URL・query・fragmentへ拡張しない。

provider token endpointまたはJWKS endpointのHTTP `429`または`5xx`、接続失敗、timeoutは、code拒否と混同せず`503 AUTH_PROVIDER_UNAVAILABLE`として再試行可能にする。token endpointの実際のcode拒否など4xxだけを`401 AUTH_CODE_INVALID`へ写像する。JWTのissuer／audience／署名などの検証失敗は`401 AUTH_IDENTITY_INVALID`とし、transactionとJWTのnonce不一致など既存のnonce境界は既存の拒否分類を維持する。JWKS取得の応答上限超過など既に分類された`ProductAuthError`はこの401へ潰さず、provider障害またはprovider応答不正として返す。

認証開始の`ONBOARDING_RATE_LIMITER`は、結果の`success: false`だけを利用者単位の拒否として`429 AUTH_RATE_LIMITED`へ写像する。bindingの欠落、呼出し例外、`success`の欠落・不正など結果を判定できない場合は`503 AUTH_RATE_LIMIT_UNAVAILABLE`として再試行を案内し、いずれもOAuth transaction、cookie、provider redirectを作成しない。

製品providerが設定済みでも、リクエストに有効なSupabase password session cookieがある場合はlegacy password routeを選択する。有効な製品session cookieはD1 routeを選択し、不正・失効した製品cookieをSupabase passwordまたはAccessへfallbackしない。Access migration guardが有効な環境では`GET /api/auth/providers`の`password`を`false`として返し、停止中の`POST /api/auth/login`／refreshをUIから案内しない。既存legacy cookieのsession／logoutはrequest credentialの優先順位に従って継続する。

callback後のD1 bootstrap拒否は、disabled identityなら`403 AUTH_IDENTITY_FORBIDDEN`、停止・削除済みPersonal Workspaceなら`403 AUTH_WORKSPACE_UNAVAILABLE`として理由と管理者への状態確認を日本語で案内する。いずれもsessionを発行せず、D1の一時障害は`503 AUTH_STORAGE_UNAVAILABLE`として時間をおいた再試行を案内する。

本書はsection単位で状態を管理する。Supabase Auth／refresh／PostgREST／RPCに依存する「Phase 1ハーネス」sectionだけを[Cloudflare Access / D1 API移行契約](cloudflare-access-d1-api.md)によりSupersededとする。課金API、Business OS cloud runner、Discord Interaction、Browser Run egress、共通エラー形式の契約は引き続きAcceptedである。「将来の正式API」は各Scope CheckでAccepted化するまでProposedとする。

製品認証を使う `GET /manuals` のHTML要求が `401 SESSION_REQUIRED` となる場合、cookieを発行・消去せず、`no-store` の302で固定 `/?return=%2Fmanuals` へ戻す。JSON要求と業務APIの401、Access assertionの拒否、403、storageの503はredirectへ変えない。passwordフォーム表示済みのprovider設定再取得では入力値とフォーカスを保持し、初めてフォームを表示するときだけメール欄へ初期フォーカスを置く。

認証済みのD1環境で `GET /manuals` が `personal_workspace_unavailable` となった場合、`Accept` に `text/html` が含まれる要求には、初回の保存と保存時のアカウントの確認を案内する日本語HTMLを返す。HTTP 403、`Cache-Control: no-store` を保つ。その他の要求は従来の403と `PERSONAL_WORKSPACE_UNAVAILABLE` を返す。GETで保存先や原稿を作成しない。

一覧のHTMLに表示する保存先名とURL用IDは、認証した本人の個人ワークスペースIDと同じ取得結果から出力用にエスケープする。管理対象を選び直してもこのIDは変わらない。`/#recording-guide` は記録方法を開き、`/#workspace-shares` は配布リンクの入口にフォーカスを移す。いずれもフラグメントだけで記録、リンク検索、発行、停止を実行しない。

## 共通

- 保護APIの認証主体はWorkerが検証したCloudflare Access application JWTとする。
- 例外は `POST /v1/webhooks/stripe` と `POST /v1/integrations/discord/interactions` のexact pathだけとし、path別Access Bypassは到達経路に限る。Bypassや `Origin` を認証・認可の代替にしない。
- callbackはexact POSTとbody上限を確認し、raw bodyのprovider署名・署名対象timestampを副作用なしで検証し、有界parse/schema検証とprovider固有allowlist検証を行う。
- provider event/interaction ID、payload digest、receiptと再実行可能なwork/outboxを単一のatomic operationでauthoritative storeへ保存する。guard commit成功後だけproviderへ成功応答し、保存済みoutboxからQueue、外部API、業務D1、entitlementその他の副作用へ進める。
- receipt/workは `received`、lease付き`processing`、`retryable`、`reconcile_required`、`completed`、`dead_letter` で管理する。同じID・同じdigestの再送は既存workを状態別に維持・再開・照合・冪等successとし、同じID・異なるdigestは拒否する。結果不明の副作用は照合前に自動再送せず、受理済みworkを黙って失わない。
- OQ-031の方式決定、実装、schema/migration、並行再送・途中失敗・結果不明negative testが揃うまでpath別Access Bypassを有効化しない。
- M2では2つのexact POST callback pathを常時 `503 CALLBACK_MIGRATION_IN_PROGRESS` とし、body読取、Origin／署名処理、KV／Queue／D1、外部fetch、`waitUntil`、成功ackへ進めない。path別Access BypassはOFFを維持する。上記callback契約とOQ-031の全安全条件は保持し、store/coordinator選択とcallback本体の有効化は独立callbackマイルストーンC1へ移す。M5では503と副作用0のnegative proofだけを行い、C1有効化前に元のrecovery試験全件と別リリース判断を完了する。
- 業務認可はWorkerでactive identity、membership、role、resource workspaceを再照合する。
- tenant境界はworkspace固定D1 query、D1制約、private R2認可で多層化する。
- エラーは日本語UI向けコードと運用向け詳細を分ける。
- 外部イベントと状態変更APIは冪等性を持つ。

## API一覧

### Phase 1ハーネス

Status: Superseded

実行禁止: ADR-0028、DEC-064、Issue #176により、このsectionだけを移行前Supabase Auth／PostgREST／RPC baselineとして保持する。新規実装、test user、secret、migration、live実行、staging合格証跡の根拠にしない。後継は[Cloudflare Access / D1 API移行契約](cloudflare-access-d1-api.md)とIssue #176 M3。

| API | 目的 | 認可・失敗境界 |
|---|---|---|
| `POST /api/auth/login` | Supabase AuthログインとHttpOnly Cookie発行 | public。同一origin + JSON必須。認証サービスの内部エラー本文は返さない |
| `POST /api/auth/refresh` | refresh tokenを交換してHttpOnly Cookieを更新 | session。同一origin + JSON必須。login/logoutと同じWeb Lock内だけで呼び、通常GET・業務APIはCookieを更新しない |
| `POST /api/auth/logout` | 現在のSupabase session失効とCookie削除 | session。失効確認失敗時もCookieを削除し、`502 LOGOUT_REVOKE_FAILED`で再試行を案内 |
| `GET /api/session` | 現在ユーザー、profile、所属workspaceを取得 | session。access token失効時はCookieを変えず`401 SESSION_REFRESH_REQUIRED`、未認証・期限切れ・接続・上流失敗を区別 |
| `GET /api/workspaces` | 所属workspace一覧 | session + RLS |
| `POST /api/workspaces` | `create_workspace` RPCによるworkspace作成 | session。同一origin + JSON必須 |
| `GET /api/workspaces/{id}/members` | workspaceメンバー一覧と現在ユーザーのroleを取得 | active member。別workspace・不明IDは同じ404 |
| `POST /api/member-join-code` | ログイン中の本人用参加コードを発行 | authenticated。同一origin + JSON必須。10分有効・単回使用 |
| `POST /api/workspaces/{id}/members` | 本人発行の参加コードを利用して追加 | owner/admin。同一origin + JSON必須。owner付与は禁止 |
| `PATCH /api/workspaces/{id}/members/{userId}` | admin/editor/viewer変更または利用停止 | owner/admin。同一origin + JSON必須。owner変更は禁止 |
| `POST /api/workspaces/{id}/owner-transfer` | D1の管理責任者移管（DEC-114） | active owner本人、同一standard workspace、同一origin + JSON必須 |

`GET /api/session`と`GET /api/workspaces`のworkspace一覧は、現在ユーザーが所属する削除済み以外のworkspaceについて、`id`、`name`、`slug`、`status`、`created_at`だけを返す。PostgREST取得は`limit=1001`と`Prefer: count=exact`で打ち切り、`Content-Range`の範囲・返却件数・総数を完全照合する。1000件を超える場合は`409 WORKSPACES_LIMIT_EXCEEDED`として管理者による整理を案内し、件数にかかわらずheader欠落・形式不正・不整合は502とする。上流401はCookieを変更せず`SESSION_REFRESH_REQUIRED`へ写像し、profileとworkspaceの片方だけが401の場合も他方の失敗よりrefreshを優先する。両読取は5秒でtimeoutする。403と上流障害を区別し、不正・過大な2xx本文は空一覧として扱わない。

`POST /api/workspaces`は成功時に`{ "workspaceId": "<uuid>" }`だけを201で返し、tokenや一覧を含めない。ブラウザは送信前にuser IDとslugのロックをタブ内へ保存し、確定失敗時だけ解除する。201本文を検証できても、最新一覧で同じslugを確認するまでは再送を許可しない。保留中POSTより先に一覧で同じslugを確認した場合は、そのPOSTを確認済みとして扱い、遅れて到着した結果不明応答でロックを復活させない。名前はECMAScript `trim()`相当の前後空白を除去した後、Unicode code pointで1〜64文字、slugは小文字化・trim後に半角英数字とハイフン3〜63文字とし、Worker・DB制約・RPCで同じ契約を強制する。RPC送信後の通信切断、上流5xx、成功本文不正、またはWorkerからブラウザまでの応答切断・本文破損・非JSON応答は`WORKSPACE_CREATE_RESULT_UNKNOWN`相当とし、作成済みの可能性を案内して再送を停止する。明示的な入力不正、権限不足、実行前に拒否された429と区別する。上流4xxはPostgreSQLの既知の入力不正・競合codeだけを400へ写像し、RPC不存在やschema cache不整合など予期しない4xxは`502 WORKSPACE_CREATE_SERVICE_UNAVAILABLE`として入力不正と区別する。

メンバー一覧は`list_workspace_members` RPCを使い、activeメンバーの`userId`、`displayName`、`role`、`status`、`joinedAt`だけを最大1000件返す。停止済みメンバーのプロフィールは返さない。現在ユーザーのroleは`currentUserRole`として別に返し、ブラウザが受け取ったroleは表示制御だけに使う。別workspaceや存在しないworkspaceは同じ`404 WORKSPACE_MEMBERS_NOT_FOUND`とし、存在を推測できる差を返さない。editor/viewerも一覧は取得できるが変更APIは403で拒否する。

メンバー追加はメールアドレスを受け付けない。参加者本人が`POST /api/member-join-code`へ空JSON objectを送り、今回だけ表示される参加コードをowner/adminへ渡す。owner/adminは`POST /api/workspaces/{id}/members`へ`{ "joinCode": "mmj_...", "role": "viewer" }`を送る。コードは256 bit乱数、10分有効、単回使用で、DBにはSHA-256 digestだけを保存する。無効・期限切れ・失効・使用済みは`409 JOIN_CODE_UNAVAILABLE`へまとめる。activeメンバーは1workspace最大1000人とし、追加・再参加はworkspace lock中に上限を検査して`409 WORKSPACE_MEMBERS_LIMIT_EXCEEDED`で拒否する。発行または利用の応答が不明な場合、コードを再送せず、発行は再発行、利用はメンバー一覧再取得で照合する。ブラウザからWorkerまでの通信切断、非JSON応答、応答本文破損も利用結果不明として一覧を再取得する。ブラウザは発行者へBearer credentialの影響と1対1の共有先を明示し、期限到達時に平文をDOMとメモリstateから消去してコピーを止める。再発行は現在コードの即時失効を確認してから行う。発行中に認証変更通知を受けた場合、同一ユーザーでは遅延した成功・失敗を確定して発行中状態を終了し、別ユーザーでは保留状態と遅延した平文を破棄する。追加できるroleはadmin/editor/viewerだけで、owner付与は`409 OWNER_TRANSFER_REQUIRED`とする。`created_by`はcaller入力を受けずDB triggerで`auth.uid()`へ固定する。

メンバー変更はdesired roleとstatusを同時に送る冪等な更新とし、statusは`active`または`removed`だけを受け付ける。ただし、`invited`と停止済みを含む非active membershipをPATCHで`active`へ戻すことはできず、本人が新しく発行した参加コードを利用した場合だけ再参加できる。`removed`への変更応答は初回・冪等再実行ともプロフィールを参照せず、`displayName`を固定ラベル`利用停止済み`へ置換する。通常メンバーAPIではownerの付与、降格、停止、削除を拒否する。D1の移管だけはDEC-114でAcceptedとし、`POST /api/workspaces/{id}/owner-transfer`（body `{ targetUserId }`、成功 `{ status: "ok" }`）へ限定する。active owner本人から同一standard workspaceのactive非ownerへの昇格と自身のadmin降格を原子的に実行する。Personal Workspace・自己移管・越境は拒否する。詳細とエラー分類は[Cloudflare Access / D1契約](cloudflare-access-d1-api.md#管理責任者の移管dec-113)を正とし、移行前Supabase RPCへ追加しない。ブラウザは利用停止とadminへの昇格前に、対象者と影響を示して確認し、自分自身の利用停止を表示と処理の両方で拒否する。RPC送信後に結果を確認できない場合は`502 MEMBER_CHANGE_RESULT_UNKNOWN`を返し、ブラウザは再送結果を推測せず最新一覧を取得して確認する。保存中に別タブの認証変更通知を受けた場合は、同じユーザーであることと保留中RPCの決着を待ってから最新一覧を再取得し、別ユーザーへ変わった場合は旧ユーザーの保留状態を破棄する。

### 将来の正式API

Status: Proposed

各PhaseのScope CheckでAcceptedへ移すまで、この一覧だけをProposedとして扱う。Accepted継続APIは次sectionへ分離する。

| API | 目的 | 認可 |
|---|---|---|
| `POST /v1/workspaces` | ワークスペース作成 | authenticated |
| `GET /v1/workspaces/{id}` | ワークスペース取得 | member |
| `POST /v1/workspaces/{id}/invitations` | 招待 | owner/admin + plan limit |
| `GET /v1/manuals` | 手順書一覧 | member |
| `POST /v1/manuals` | 手順書作成 | editor以上 + draft limit |
| `GET /v1/manuals/{id}` | 手順書取得 | can_view_manual |
| `PATCH /v1/manuals/{id}` | 手順書更新 | can_edit_manual |
| `POST /v1/manuals/{id}/publish` | 公開版作成 | can_edit_manual |
| `POST /v1/share-links` | 共有リンク作成 | can_edit_manual |
| `GET /s/{token}` | 共有閲覧 | token検証 |
| `POST /v1/playback-sessions` | Guide Me風開始 | can_view_manual |

### Accepted継続API索引

Status: Accepted

以下は後続のAccepted contractへの索引であり、「将来の正式API」のProposed状態を適用しない。

| API | 正本contract |
|---|---|
| `GET /health/config` | Cloudflare Access / D1 API移行契約。`service_token` actorだけを許可し、Access JWTなし・不正・`access_user` actorを拒否する。業務データやsecret値を返さない |
| `POST /api/onboarding/bootstrap` | [Guest onboarding / claim API](guest-onboarding-and-claim-api.md)。検証済みhuman actorだけがPersonal Workspaceを冪等に準備する |
| `POST /api/onboarding/claim-intents` | [Guest onboarding / claim API](guest-onboarding-and-claim-api.md)。新規は確認した `expectedWorkspaceId` が必須。本人の有効な個人ワークスペースに固定し、更新時は既存の `target.workspaceId` に固定する |
| `PUT /api/onboarding/claim-intents/{claimIntentId}/assets/{assetSlot}` | [Guest onboarding / claim API](guest-onboarding-and-claim-api.md)。same-origin authenticated binary PUTでbounded screenshotをstagingする |
| `POST /api/onboarding/claims/{claimIntentId}` | [Guest onboarding / claim API](guest-onboarding-and-claim-api.md)。staged asset manifestを再検証してguest draftを冪等にclaimする |
| Chrome Extension editorのOffice出力 | [端末Office出力契約](manual-local-office-export-api.md)。APIへ送信せず、`buildDocx`／`buildPptx`の`Uint8Array`を端末downloadする |
| `POST /v1/manuals/{id}/exports` | 課金API contract |
| `POST /v1/workspaces/{workspaceId}/capture-sessions` | Browser Run egress contract |
| `POST /v1/workspaces/{workspaceId}/capture-sessions/{id}/live-url` | Browser Run egress contract |
| `POST /v1/workspaces/{workspaceId}/capture-sessions/{id}/commands` | Browser Run egress contract |
| `GET /v1/workspaces/{workspaceId}/capture-sessions/{id}/events` | Browser Run egress contract |
| `DELETE /v1/workspaces/{workspaceId}/capture-sessions/{id}` | Browser Run egress contract |
| `POST /v1/workspaces/{workspaceId}/mobile-preview-sessions` | Browser Run egress contract |
| `GET /v1/billing/summary` | 課金API contract |
| `POST /v1/billing/checkout-intents` | 課金API contract |
| `GET /v1/billing/checkout-intents/{id}` | 課金API contract |
| `POST /v1/webhooks/stripe` | 課金API contract |
| `POST /v1/integrations/discord/interactions` | Discord Interaction contract |

`capture.browserRun.egressVerified.enabled=false` の場合、capture session、mobile preview sessionの作成とnavigate/reload commandはBrowser Runへ通信する前に `503 BROWSER_EGRESS_NOT_VERIFIED` で拒否する。hostnameのallowlistや運営承認はこの拒否を迂回できず、Browser Runを起動する新しいAPIにも同じgateを必須にする。

flagをtrueからfalseへ戻した場合は新規処理の拒否だけで終えない。egress kill switchで既存Browserの全通信を先に遮断し、全Durable Objectへ終了commandを送信し、Live View URLを即時失効して再発行を拒否し、Browser sessionのclose完了まで監査・再試行する。

## D1共有リンク API（Issue #258 / D）

Status: Accepted

管理APIは製品セッションまたはAccessで認証済みのowner/admin/editorだけに公開する。POSTは同一originのJSON bodyで明示確認・期限・passcode・期待draft revision・content version・operation IDを受け取り、DELETEはbodyの`shareLinkId`を受け取る。POSTの期限は必須で、UIが7日後などの明示ISO値を送る。`POST /api/workspaces/{workspaceId}/manuals/{manualId}/share-links` は、現在のdraftをCAS照合してimmutable published snapshotとread-only linkを同一D1 batchで作成する。active linkがある場合は拒否し、`DELETE /api/workspaces/{workspaceId}/manuals/{manualId}/share-links` は指定linkを停止する。認証済みのGETは停止操作に必要な情報に発行時の題名 `issuedTitle` と発行日時 `createdAt` を含め、閲覧用の秘密値を返さない。

原稿の共有設定で停止が4xxならAPIの案内を表示し、認証切れや本人変更なら画面を閉じる。成功応答、5xxまたは通信切断で閲覧URLを消す。停止の確認中は原稿の切替を待つ。結果不明なら、同一の編集画面に限り原稿ごとの控え番号で照会を再開できる。「停止状況を確認」は停止を再送しない。権限喪失時や保護された画面を閉じるときは控えを破棄する。

### 配布リンクの管理（DEC-129）

- `POST /api/workspaces/{workspaceId}/share-links/search` は読取り専用。同一オリジン、認証、JSON、表示中の本人を示す `X-Expected-User-Id` が必要。ヘッダーに権限はなく、認証済みの本人との不一致・欠落は403。既存の発行・照会・停止でもWebから同じヘッダーを送り、指定時は照合する。
- 本文は `query` と `after` のみ。どちらも省略可。検索語は制御文字を含まない200文字以内。空欄は全件、UUID形式は控え番号の全桁一致、それ以外は発行時または現在の題名の部分一致。英字の大小はASCII範囲で区別せず、記号をワイルドカードとして扱わない。次のページは直前の `next` の `createdAt`（UTCのISO日時、ミリ秒付き）と `shareLinkId` を `after` で渡す。検索語や番号をURLに入れない。
- 有効な本人・所属・保存先を同じ読取りで照合。owner/adminは全員の分、editorは本人発行分、他は403。停止していないリンクだけを発行日時と控え番号の降順で最大20件ずつ返す。期限切れや発行者が利用停止中のものを含む。アーカイブ済み原稿は除外し、アーカイブ前に必要なリンクを停止するよう案内する。
- 応答は `workspaceId`、`scope`（`workspace` または `mine`）、`items`、`next`（次がなければnull）。各行の項目は `manualId`、`shareLinkId`、`issuedTitle`、`currentTitle`、`createdAt`、`expiresAt`。本文・発行者・認証情報・閲覧URLは含めず、キャッシュを禁止する。
- `GET /api/workspaces/{workspaceId}/manuals/{manualId}/share-links` に照会対象のUUIDを `X-Share-Check-Id` として付ける場合は `X-Expected-User-Id` が必須。形式違反は400。既存の管理権限と原稿の範囲内で、未停止のリンクを優先し、未停止のものがなければ指定番号だけを返す。両方なければ `share: null`。照会番号の指定がない場合は従来どおり未停止を優先し発行日時が新しい順。
- 一覧から停止する場合は選んだ原稿と番号を既存のDELETEに渡す。通信断やタブ復帰で停止を再送しない。停止応答待ち・結果不明のときに管理画面を閉じた場合、同じタブの同一セッション・保存先で開き直すと元の要求の完了を待ってから再照会する。対象の識別子だけをメモリで照合し、結果を確認するか、確認を終えて一覧に戻ると破棄する。原稿の共有設定と一覧のどちらも、同じ原稿のGETで同一番号の失効日時を確認した場合だけ停止完了と表示する。別番号が未停止の場合は再発行として扱い、新しい番号を自動停止しない。権限不足、対象不明、閲覧期限切れを停止完了と表示しない。

### 匿名閲覧

匿名viewerは `/s/` と次のAPIだけを使う。生tokenはURL query/pathへ置かず、viewer fragmentから `X-Share-Token` headerへ移す。未知の `/s/*` は404、認証失敗・期限切れ・誤passcode・失効済みは同じ拒否結果にする。

| API | 入力 | 成功 | 再検証・境界 |
|---|---|---|---|
| `POST /s/api/resolve` | `X-Share-Token`、`{ "passcode": "..." }` | 短期grantを一度だけ返す | token digest、passcode KDF、link/manual/revision/workspace、期限、失効、発行者active membershipを検証。grant平文は保存しない |
| `POST /s/api/content` | `X-Share-Grant` | 公開snapshot本文とstep metadata | 毎回grantと全scopeを再検証。read-only、`Cache-Control: private, no-store` |
| `GET /s/api/assets/{assetId}` | `X-Share-Grant` | private R2からのasset bytes | snapshot step、workspace、completed claim asset/intent、grant、期限、失効を再検証。signed URLとpublic bucketは禁止 |

本文とassetは共有cacheへ流さず、Referrer-Policy、CSP、X-Content-Type-Optionsを付ける。応答消失時は同じoperation IDと同じclient tokenを再送して照合し、異なる期限やdraft CASで別linkを作らない。既に受信済みのbytesを回収できるとは主張しない。

## 課金API contract

`POST /v1/billing/checkout-intents` は次のofferだけを受け付ける。

- `single_export`: `manualId` 必須。対象manualのworkspace所属と編集権限を確認する。
- `personal_monthly`: `manualId` 禁止。owner/adminだけが作成できる。
- `team_monthly`: `manualId` 禁止。owner/adminだけが作成できる。

`personal_monthly` は有効メンバーが1人の場合だけ作成できる。active/grace/read_onlyのTeam契約が存在する場合は人数に関係なく、契約置換と既存メンバー処理をOQ-027で決めるまで `PLAN_CHANGE_UNRESOLVED` を返し、Stripe APIへ通信しない。

成功時は推測不能なcheckout intent IDと、そのintent専用に作成した30分有効のCheckout Session URLだけを返す。Price ID、Stripe Secret、Webhook Secret、他workspaceの識別子を返さない。

- `BILLING_FEATURE_ENABLED=false` の場合は新規intentへ `BILLING_DISABLED` を返す。ただし既存課金objectの署名済みWebhookとreconciliationは停止しない。
- `client_reference_id` にはcheckout intent IDだけを使う。
- `Idempotency-Key` headerを必須とし、key hashとrequest hashを保存する。同じkey・同じrequestは同じintent/Sessionを返し、同じkey・異なるrequestは409を返す。
- 都度払いは同じworkspace/manual、subscriptionはofferを問わず同じworkspaceに未期限切れintentがある場合は新規intentを作らない。Stripe Session作成にはintent ID由来の決定的idempotency keyを渡し、タイムアウトや並行再送でも同じSessionを取得する。
- クライアントが送った価格、金額、Price ID、Payment Linkを信頼しない。
- Stripe Linkのメールアドレスや認証状態をアプリ認証へ流用しない。
- 決済完了リダイレクト後も `processing` と表示でき、Webhook確認前に権利を付与しない。
- checkout intent、Checkout Session ID、PaymentIntentまたはSubscriptionを1対1で照合し、期限切れ・失効済みSessionからの新規決済を受け付けない。

`POST /v1/manuals/{id}/exports` は、次のいずれかをサーバー側で確認する。

1. 対象manualに有効な `single_export` entitlementがあり、30日以内である。
2. workspaceに有効な `personal_monthly` または `team_monthly` entitlementがある。

上限や権利がない場合は、既存データを削除せず、日本語の料金案内と次の操作を返す。R2使用量が100%なら新規エクスポート生成を拒否するが、生成済み成果物の期限内ダウンロードは許可する。

## Business OS cloud runner契約

Business OSからのcloud executionは、既存の利用者向けAPIとは別のmachine-to-machine契約として扱う。runnerはCloudflare Access service tokenとproject専用Bearer tokenの両方を送り、Business OSは登録済みexecution target、repository、workflowを完全一致で照合する。

| API | request | response・失敗境界 |
|---|---|---|
| `POST /api/v1/cloud-runners/probe` | `targetId`, `repository`, `workflowRef` | secret値を返さず接続結果だけを返す。pending targetでも実行できるが、登録済みrepository/workflowとの不一致、無効token、Access拒否は失敗する |
| `POST /api/v1/cloud-runners/jobs/claim` | `targetId`, `jobId`, `repository`, `workflowRunId` | `job`とlowercase hexの`signature`を返す。active target、承認済みjob、未失効lease、repository一致、月次予算停止値、同時実行数を満たさないclaimは拒否する |
| `POST /api/v1/cloud-runners/events` | 下記event envelope | eventを冪等に記録する。job/target/repository不一致、未知type、不正sequence、重複内容の不一致は拒否する |

claim時のbase branchはagent jobでcommit SHAへ解決する。既存の承認済みpublication branchがある新規retry jobでは、そのbranchの単一親commitをbase SHAとして復元し、現在のbase branchの祖先であることを確認する。testとpublishは同じ固定SHAを使用する。

claim responseの署名対象jobは次を含む。

- 識別: `id`, `organizationId`, `projectId`, `codexRunId`, `executionTargetId`, `provider`, `repoAlias`, `repository`, `workflowRef`
- 実行: `baseBranch`, `branchName`, `taskBrief`, `acceptanceCriteria`, `model`, `effort`
- 予算・期限: `tokenBudget`, `maxCostUsd`, `issuedAt`, `expiresAt`
- 権限: `permissions.operation`, `writableRoots`, `allowNetwork`, `allowPush`, `allowDraftPr`, `allowStagingDeploy`, `allowProductionDeploy`

署名はjob全体をcanonical JSON化したUTF-8 byte列に対するHMAC-SHA256で、lowercase hexadecimalとする。canonical JSONはobject keyを各階層で辞書順に並べ、array順序を保持し、scalarとnullをJSON表現にする。runnerは共有secretで再計算し、長さ確認後にtiming-safe比較する。このworkflowが受理する`permissions.operation`は`read_only`と`code_change`だけで、共通schema上の`test`、`review`や未知値はclaim時に拒否する。署名不一致、期限切れまたは解釈不能な`expiresAt`、別target・別repository、`codex/`以外のbranch、許可外path、`allowProductionDeploy !== false`は実行しない。`code_change`は`allowPush === true`かつ`allowDraftPr === true`を必須とし、どちらかがfalseなら有料Codex actionの開始前に拒否する。workflow側のpublish jobも同じ2条件を再確認する。

event envelopeは `eventId`, `jobId`, `codexRunId`, `executionTargetId`, `repository`, `workflowRunId`, 非負整数の`sequence`, `type`, 最大4000文字の`summary`, ISO 8601の`occurredAt`, objectの`metadata`を持つ。`type`は `accepted`, `started`, `progress`, `needs_input`, `test_started`, `staging_started`, `completed`, `failed` に限定する。`eventId`を冪等キーとし、同一job内のsequenceは状態遷移順を表す。`failed` eventを記録したjobは終端であり、同じGitHub Actions runのrerunでは回復させない。workflowは`github.run_attempt != 1`のrun modeを明示的に失敗させる。安全な一時失敗を再試行する場合は、Business OSが予算と回数を再確認して新しいjob IDの署名jobを発行し、新しいevent streamを開始する。このrunnerは`jobId`、`type`、宣言上の`sequence`を固定namespaceとともにSHA-256へ入力し、UUID v5形式へ整形した決定的な`eventId`を生成する。同一jobのworkflow再実行では同じtransitionが同じ`eventId`を再利用するため、Business OSは同じjob/typeならduplicate successを返し、別jobまたは別typeへのID再利用は409で拒否する。通常eventは直前eventの次のsequenceだけを受理する。例外として`failed`かつ`metadata.autoSequence === true`の場合、Business OSは受信値を使用せず、保存済みeventの次のsequenceをサーバー側で割り当てる。これはworkflowの失敗位置が不定でも終端監査eventを失わないためのfailure専用契約で、他のevent typeでは使用できない。

runnerはproduction deploy、rollback、DB migration、secret変更をこの契約で表現しない。`tokenBudget`と`maxCostUsd`は署名対象であり、Business OSの月次警告・停止値と合わせてdispatch/claim時に検証する。runnerログ、event、Issue、文書へservice token、Bearer token、署名secret、OpenAI API keyを記録しない。

## Discord Interaction contract

現行実装（2026-11-10、DEC-118）は無効化スタブのみ。到達不能だった署名・コマンド・Issue作成・PR操作・followupの実処理は撤去した。以下は独立callbackマイルストーンC1で再実装する際の契約であり、現行の利用可能機能ではない。設定宣言と `/health/config` の診断形状は維持する。

`POST /v1/integrations/discord/interactions` は通常の同一オリジンCSRF検証を通さず、Discord公式のEd25519署名検証を正とする。

- 必須header: `x-signature-ed25519`, `x-signature-timestamp`
- timestamp許容: 5分以内
- body上限: 64KB
- replay/idempotency: 署名・timestamp検証後に有界parse/schema検証とallowlist検証を行い、interaction ID、payload digest、receiptと再実行可能なwork/outboxを単一のatomic operationで保存する。`DISCORD_INTERACTION_STORE` KVの既存get→putは移行前baselineであり、単独のreplay guard正本にせず、guard commit後の短期応答cacheに限定できる。再送はreceipt stateに従って同じworkを維持・再開・照合・冪等successとし、新しいIssue workを作らない。OQ-031の実装・negative test完了前はpath別Access Bypassを有効化しない
- 許可範囲: `DISCORD_ALLOWED_GUILD_IDS` と `DISCORD_ALLOWED_CHANNEL_IDS` を既定必須にする
- 応答: slash commandは3秒以内にdeferred ephemeral responseを返し、GitHub Issue作成後にoriginal responseを更新する
- GitHub Issue labels: `from-discord`, `needs-triage`, `user-request`, `status/triage`, `priority/P0|P1|P2|P3`
- 危険操作候補labels: `approval-required`, `blocked-from-discord`
- label作成失敗時はlabelなしIssueへfallbackしない
- DiscordへGitHub APIの詳細エラー本文を返さない

M2の停止期間中、Discord Interactionは上記契約に従い `503 CALLBACK_MIGRATION_IN_PROGRESS` を返す。署名検証・Issue作成・PR操作・Discord followupは行わず、C1で本体を再開するまで成功応答を返さない。

## エラー形式

```json
{
  "code": "CAPTURE_SESSION_EXPIRED",
  "message": "記録セッションの有効期限が切れました。",
  "nextAction": "もう一度、操作の記録を開始してください。",
  "requestId": "req_xxx"
}
```
### Chrome拡張 capture status contract

Chrome拡張の`capture:status`は既存の`starting`、`recording`、`paused`、`restore_pending`、`finish_failed`、`reinjection_failed`へ`cancel_failed`を追加したsession phaseを返し、sessionがない完了状態は`phase: null`（UIではidle）とする。`cancel_failed`はキャンセル後の一時画像削除または復元に失敗し、cancel intentとrecovery情報を保持している状態である。この状態ではfinish/start/resumeを許可せず、cancel再試行と必要な画面復元を許可する。復元だけではcancel intent/sessionを破棄せず、削除・session・journalの終了が確認できた場合だけ`phase: null`へ遷移する。ブラウザ再起動や拡張再読み込みでsessionが失われても、local journalに有効な`cancel_failed`とsession IDがあればcleanup専用状態を返す。旧tab/windowの復元・停止は行わず、IDB画像削除とjournal終了だけを許可する。

 `capture:finish`の応答が失われた、空だった、または`capture:status`を取得できなかった場合、UIは保存成功や再終了可能状態を推測しない。`restorePending`は復元を先に案内し、`finish_failed`または記録中のphaseは端末に保持された記録の再終了を案内する。`phase: null`（idleを含む）やstatus取得失敗は結果不明として、今回の記録が保存されたとは表示せず、local下書き一覧を再取得して確認を促す。finish成功の`draftId`を受け取った後に編集タブを開けない場合は、一覧に保存済み下書きがあると確認できたときだけ一覧から開く導線を表示する。一覧が空または取得できない場合は、存在しない下書きを案内せず、同じ画面を開き直して確認する復旧案内を表示する。保存成功後はfinishの再試行を表示せず、`restorePending`があれば復元案内を優先する。結果不明時にfinishを自動再送しない。
 `capture:finish`の応答が失われた、空だった、または`capture:status`を取得できなかった場合、UIは保存成功や再終了可能状態を推測しない。`restorePending`は復元を先に案内し、`finish_failed`または記録中のphaseは端末に保持された記録の再終了を案内する。`phase: null`（idleを含む）やstatus取得失敗は結果不明として、今回の記録が保存されたとは表示せず、local下書き一覧を再取得して確認を促す。finish成功の`draftId`を受け取った後に編集タブを開けない場合は、一覧に保存済み下書きがあると確認できたときだけ一覧から開く導線を表示する。一覧が空または取得できない場合は、存在しない下書きを案内せず、同じ画面を開き直して確認する復旧案内を表示する。finish後の編集タブは、`tabs.create`の成功だけで準備完了とみなさず、`draftStore.get`と初回renderを完了したeditorから`editor:ready`（trusted extension originの`/editor/editor.html`、`draftId`一致、`ready: true`）を受け取るまで待つ。下書き取得失敗、空の下書き、初回render失敗、ready応答のタイムアウトでは編集タブが残っていても録画用サイドパネルを閉じず、端末の下書き一覧からの再表示導線を残す。readyを確認できた場合だけ録画用サイドパネルを閉じ、タブを開けない場合、結果不明の場合、または`restorePending`の場合も記録確認のためサイドパネルを残す。保存成功後はfinishの再試行を表示せず、`restorePending`があれば復元案内を優先する。結果不明時にfinishを自動再送しない。
  `capture:status`を表示する記録サイドパネルは、`events`と`stepImageRefs`／local live imageの同じ`eventId`を対応づけ、現在の最後の手順とその画像状態を表示する。新しいeventまたは画像状態の更新では最新位置へ追従するが、利用者が過去位置を閲覧中はその位置を保持し、明示した最新移動操作でだけ追従を再開する。

`capture:pause`はdrain前に`paused`意図をsessionまたはrecovery journalへ保存し、両方の保存に失敗した場合はrecorderを停止せず失敗する。停止時のpending batchはページ側でclone保持し、sessionまたはjournalへの保存確認後だけreleaseする。recorderのretain確認が欠落または失敗した場合はbatchを空配列として保存せず、releaseや再注入を行わない。release確認が欠落または失敗した場合も成功扱いにせず、保持中のbatchと再試行可能な状態を維持する。保存ready画像が100件または手順が200件に達した場合はrecorderを停止し、`captureLimitReached`に`images`または`steps`を返してpause／終了保存へ誘導する。上限拒否された保留イベントはsession・journalへ追加しない。cancel／上限到達の明示discardはpending batchをreleaseする。

`capture:event`の送信開始からACK受領までの通常遅延は離脱警告の理由にしない。送信失敗が判明して保存成功を確認できないeventだけを再試行可能に保持し、再送成功を確認するまでbeforeunloadで警告する。再送にはevent IDの世代を付け、古いACKは新しい送信の保護状態を変更しない。サイト自身が登録したbeforeunloadの警告は拡張が抑止しない。
### Product認証provider取得の失敗時契約（2026-10-04）

`/api/auth/providers`が非2xx、空応答、または通信失敗になった場合、Product session確認済みかどうかにかかわらず、ログイン方法を確認できるまでpassword認証へフォールバックせず、エラーとprovider取得の再試行操作を表示する。`password: true`を含む取得成功時だけpassword formを表示し、再試行が成功した場合は設定済みproviderの導線、画面内の入力値、URLの`return`を保持する。legacy Supabase認証の契約は維持する。旧login renderの遅延応答は現在のrenderへ反映しない。
