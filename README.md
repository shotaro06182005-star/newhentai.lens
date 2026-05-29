# Hentai Lens

Hentai Lens は、画像検索風の演出を使っておすすめ動画リンクを表示するデモアプリです。

重要: このアプリは画像照合を行わないデモ機能です。アップロードされた画像からコンテンツを検出したり、画像認識、OCR、類似画像検索、外部画像検索を行ったりしません。

## デモの動作

1. ユーザーが画像をアップロードします。
2. UI が数秒間、検索中のような演出を表示します。
3. 必ず `画像から該当コンテンツを検出できませんでした` と表示します。
4. 画像内容とは無関係に、おすすめ候補をランダムに 1 件表示します。

おすすめ候補は、`EXTERNAL_VIDEO_SOURCE_URL` で指定した遷移先サイト上の公開サムネイル候補から取得します。取得できない場合は `data/recommendations.json` のサンプル候補にフォールバックします。

## 技術構成

- Node.js
- Express
- Supabase Postgres
- Vanilla HTML / CSS / JavaScript
- Multer
- dotenv
- ローカル起動 URL: `http://127.0.0.1:5173`

## 初回セットアップ

```bash
npm install
cp .env.example .env
npm start
```

起動後、ブラウザで次の URL を開きます。

```text
http://127.0.0.1:5173
```

## Supabase セットアップ

Supabase Dashboard の SQL Editor で、次のSQLを実行します。

```bash
npm run db:schema
```

実際に実行するSQLファイル:

- `supabase/schema.sql`
- 互換用コピー: `schema.sql`

作成されるテーブル:

- `users`
- `sessions`
- `searches`

`sessions` はサーバー側セッション維持に使います。OAuthアクセストークンやリフレッシュトークンは保存しません。

## 環境変数

`.env.example` をコピーして `.env` を作成してください。秘密情報はコードへ直書きしません。

```text
NODE_ENV=development
HOST=127.0.0.1
PORT=5173
BASE_URL=http://127.0.0.1:5173
APP_NAME=Hentai Lens
REFERENCE_SITE_URL=https://hentai-fans.com/
AUTH_PROVIDER=demo
SESSION_SECRET=replace-this-local-demo-secret
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=replace-with-server-only-service-role-key
SUPABASE_ANON_KEY=replace-with-anon-key-if-not-using-service-role
RECOMMENDATIONS_PATH=./data/recommendations.json
EXTERNAL_VIDEO_SOURCE_URL=https://hentai-fans.com/
UPLOAD_DIR=./uploads
UPLOAD_STORAGE=disk
UPLOAD_MAX_BYTES=8388608
```

推奨は `SUPABASE_SERVICE_ROLE_KEY` です。これはサーバー側だけで使い、フロントエンドに絶対に出しません。Vercel の Environment Variables に設定し、`public/` 配下やクライアントJSでは参照しません。

`SUPABASE_SERVICE_ROLE_KEY` を使う場合、Supabase操作はサーバー側の `lib/db.js` だけで実行します。クライアント側でSupabase SDKを初期化したり、service role keyを `public/` 配下のファイルへ書いたりしないでください。

## ログイン

現段階で動作する認証方式は `AUTH_PROVIDER=demo` と `AUTH_PROVIDER=x` です。

```text
AUTH_PROVIDER=demo    # 実装済み
AUTH_PROVIDER=x       # X OAuth 2.0 Authorization Code Flow with PKCE
AUTH_PROVIDER=google  # 未実装
AUTH_PROVIDER=discord # 未実装
AUTH_PROVIDER=github  # 未実装
```

demoログインでは、`demo-user` が Supabase の `users` テーブルに作成または更新され、`sessions` テーブルにサーバー側セッションが保存されます。

Cookie は `HttpOnly` / `SameSite=Lax` / 約 30 日有効です。`NODE_ENV=production` では `Secure` も付与します。

### X OAuth 設定

X Developer Portal で OAuth 2.0 を有効化し、Callback URI に次を登録します。

```text
http://127.0.0.1:5173/auth/callback
```

公開環境では `BASE_URL` を公開URLに変更し、Callback URI も `https://your-domain.example/auth/callback` のように完全一致で登録してください。

```text
AUTH_PROVIDER=x
BASE_URL=http://127.0.0.1:5173
X_CLIENT_ID=your-x-client-id
X_CLIENT_SECRET=
```

X OAuth scope:

```text
tweet.read users.read
```

`X_CLIENT_SECRET` は confidential client の場合のみ設定します。X Developer Portal に表示されるアクセストークンやリフレッシュトークンは、このログイン実装では設定不要です。`.env`、README、コード、GitHub には保存しないでください。

## アップロード方針

- 受け付けるファイルは `image/*` のみです。
- 8MB を超える画像は拒否します。
- ローカルでは `UPLOAD_STORAGE=disk` により、`uploads/` にランダムなファイル名で保存します。
- Vercel では `VERCEL=1` が設定されるため、自動的にメモリ受け取りになります。
- Vercel 本番では画像ファイル自体を保存せず、`searches.image_path` は `null` になります。
- 将来的に画像保存が必要になった場合は、Supabase Storage にアップロードし、そのStorage pathを `searches.image_path` に保存してください。

## API

### `GET /api/me`

ログイン中ユーザーを返します。未ログイン時は `{ "user": null }` です。

### `GET /auth/start`

`AUTH_PROVIDER=demo` の場合、demoユーザーを upsert してサーバー側セッションを作成し、トップへリダイレクトします。

`AUTH_PROVIDER=x` の場合、`code_verifier` / `code_challenge` / `state` を生成して X の認可URLへリダイレクトします。

### `GET /auth/callback`

X OAuth callback です。`state` を検証し、`code_verifier` を使って token endpoint で交換したあと、X API の `/2/users/me` からユーザー情報を取得します。アクセストークンはDBへ保存しません。

### `POST /api/logout`

Supabase の `sessions` レコードを削除し、Cookie を削除します。

### `POST /api/search`

ログイン必須です。`multipart/form-data` の `image` フィールドで画像を受け取ります。

DBへの検索履歴保存に失敗しても、アップロード自体が受理されていておすすめ候補を取得できる場合は、ユーザー側の流れが止まらないようJSONを返します。フロントエンド側も `/api/search` が失敗した場合はローカルのサンプル候補を表示します。

おすすめ候補の `targetUrl` は `http:` / `https:` のみリンクとして使用します。`javascript:` などの危険なURLはフォールバックURLまたは非遷移リンクに置き換えます。

## Vercel 環境変数

Vercel Project Settings の Environment Variables に設定します。

```text
NODE_ENV=production
BASE_URL=https://your-vercel-domain.example
APP_NAME=Hentai Lens
REFERENCE_SITE_URL=https://hentai-fans.com/
AUTH_PROVIDER=demo
SESSION_SECRET=long-random-secret
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
RECOMMENDATIONS_PATH=./data/recommendations.json
EXTERNAL_VIDEO_SOURCE_URL=https://hentai-fans.com/
UPLOAD_MAX_BYTES=8388608
```

`SUPABASE_SERVICE_ROLE_KEY` はサーバー側専用です。`NEXT_PUBLIC_` のような公開prefixを付けないでください。

SupabaseのRLSを有効にする場合でも、service role keyはRLSを迂回できる強い権限です。VercelのEnvironment Variablesだけに保存し、GitHub、ブラウザ、ログへ出さない運用にしてください。

## Vercel 公開手順

### 1. GitHub に push

```bash
git init
git add .
git commit -m "Prepare Hentai Lens for Vercel"
git branch -M main
git remote add origin https://github.com/<your-name>/<your-repo>.git
git push -u origin main
```

push 前に `.env`、SQLite/DBファイル、`uploads/` の実ファイルが含まれていないことを確認してください。

```bash
git status --short
```

### 2. Supabase でSQLを実行

Supabase Dashboard で対象Projectを開き、SQL Editor に `supabase/schema.sql` の内容を貼り付けて実行します。

ローカルでSQL内容を表示する場合:

```bash
npm run db:schema
```

### 3. VercelでGitHubリポジトリを選択

1. Vercel Dashboard で `Add New Project` を選びます。
2. GitHub連携済みアカウントから、このリポジトリを選択します。
3. Framework Preset は `Other` のままで問題ありません。
4. Build Command は `npm run vercel-build`、Output Directory は空のままで問題ありません。
5. Deploy前に Environment Variables を設定します。

### 4. Vercel Environment Variables を設定

最低限必要な値:

```text
NODE_ENV=production
BASE_URL=https://your-vercel-domain.example
APP_NAME=Hentai Lens
REFERENCE_SITE_URL=https://hentai-fans.com/
AUTH_PROVIDER=demo
SESSION_SECRET=long-random-secret
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
RECOMMENDATIONS_PATH=./data/recommendations.json
EXTERNAL_VIDEO_SOURCE_URL=https://hentai-fans.com/
UPLOAD_MAX_BYTES=8388608
```

Vercelでは `PORT` を設定する必要はありません。VercelのFunctionとして `server.js` が呼ばれるため、固定ポートに依存しません。

環境変数を変更した後は、Vercelで必ず `Redeploy` してください。変更済みの環境変数は既存デプロイには自動反映されません。

### 5. Vercelでのアップロード保存

Vercel本番では `uploads/` フォルダの永続保存に依存しません。`VERCEL=1` の環境ではアップロード画像をメモリで受け取り、画像ファイル自体は保存しません。

`/api/search` は画像保存に依存せず、Supabaseへ検索メタデータを保存し、おすすめ表示用JSONを返します。Supabase保存が失敗した場合も、ユーザー側ではおすすめ表示まで進む設計です。

### 6. 公開後の確認URL

```text
https://your-vercel-domain.example/health
https://your-vercel-domain.example/api/me
```

`/health` が `{ "ok": true }` を返せば、Vercel上でアプリが起動しています。

## Git 管理

Git に含めるもの:

- `data/recommendations.json`
- `schema.sql`
- `supabase/schema.sql`
- `public/`
- `lib/`
- `server.js`
- `package.json`
- `vercel.json`
- `.env.example`

Git に含めないもの:

- `.env`
- `node_modules/`
- SQLite/DBファイル: `*.sqlite`, `*.sqlite-*`, `*.db`, `*.db-*`
- `uploads/` 内の実アップロードファイル

## 確認コマンド

```bash
npm install
npm test
node --check server.js
node --check public/app.js
```

サーバー起動後、次の動線を確認してください。

1. 未ログインで `/api/me` が `{ "user": null }` を返す
2. 未ログインで `/api/search` が `401 login_required` を返す
3. `Demo Login` でログインできる
4. 画像ファイルは検索演出後におすすめ表示へ進む
5. 画像以外は拒否される
6. 8MB超の画像は拒否される
7. `Logout` でログアウトできる

## GitHub push 前の最終チェック

PC上の実作業フォルダで実行します。

```bash
npm install
npm start
```

ブラウザで確認:

```text
http://127.0.0.1:5173/health
http://127.0.0.1:5173/
```

確認すること:

- `AUTH_PROVIDER=demo` でログインできる
- demoログイン後、Supabase の `users` に `demo-user` が作成または更新される
- 画像アップロード後、必ず `画像から該当コンテンツを検出できませんでした` が表示される
- おすすめカードが表示される
- Supabase の `searches` に検索メタデータが保存される
- Supabase保存が失敗しても、画面ではおすすめ表示まで進む
- ログアウトできる
- スマホ幅で表示が崩れない

Gitに入れる前の確認:

```bash
git status --short
git check-ignore -v .env node_modules data/lens-finder.sqlite uploads/.DS_Store
```

`git status --short` に `.env`、`node_modules/`、`*.sqlite`、`*.db`、`uploads/` 内の実ファイルが出ていないことを確認してください。`package-lock.json` は `npm install` で再生成されたらコミット対象に含めてください。
