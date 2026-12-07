<img width="543" height="181" alt="LinuxとGitHubのミニマルバナー (1)" src="https://github.com/user-attachments/assets/7748bdd1-2889-4d6f-991e-5424e417852c" />



# GitHub Actions リモートデスクトップ

GitHub Actions でデスクトップ環境と Chrome をブラウザから利用するリポジトリです。

## 利用方法

### 1. リポジトリをコピーする

1.  [![Use this template](https://img.shields.io/badge/Use%20this%20template-2ea44f?style=for-the-badge&logo=github&logoColor=white)](https://github.com/user2351000/Ubuntu-KDE-kansei/generate)
このボタンをクリックします。
2. GitHub のリポジトリ作成画面が開きます。
3. **Repository name** に任意のリポジトリ名を入力します。
4. **Create repository** をクリックします。
5. 作成された自分のリポジトリを開きます。

### 2. Chromeを起動する

1. 自分のリポジトリページで **Actions** を開きます。
2. **Chrome** をクリックします。
3. **Run workflow** を押して起動します。
4. 実行中のジョブを開き、ログから `https://<ランダム文字列>.trycloudflare.com` を探します。
5. デスクトップURLをブラウザで開くと、デスクトップ環境が表示されます。
6. デスクトップのアプリ一覧から Chrome を起動します。

### 3. 停止方法

停止するときはActions画面からワークフローをキャンセルできます。プロファイル保存機能があるワークフローでは、キャンセル後に保存処理も実行されますが、実行結果は `cancelled` と表示されます。

## Chrome プロファイル

Chromeワークフローでは `/config` 全体を次回の実行に引き継ぎます。ブラウザ設定、Cookie、ログイン状態など、このディレクトリ内のファイルとサブディレクトリが対象です。

キャッシュはGitHub Actionsのキャッシュ保持期限・容量制限の対象です。リポジトリにアクセスできるユーザーはキャッシュ内のデータにアクセスできるため、機密データを扱う場合はプライベートリポジトリを使用してください。

## macOS Desktop

GitHub-hosted macOS runnerのデスクトップを、voxlの低遅延ストリーミングとlocalhost.runのSSHトンネル経由でブラウザーから利用します。毎回ランダムな公開URLが発行され、GitHub Actionsのログに表示されます。

### 初回設定とpush

1. macOSデスクトップを利用するリポジトリの **Settings > Secrets and variables > Actions** を開き、**New repository secret** を選びます。
2. Nameに `MACOS_VOXL_PASSWORD`、Secretに16文字以上のパスワードを入力して保存します。`openssl rand -hex 24` で生成できます。
3. [macOS Desktop workflow](./.github/workflows/macos.yml)がリポジトリのデフォルトブランチにない場合は、ローカルで追加してpushします。

   ```sh
   git add .github/workflows/macos.yml README.md
   git commit -m "Add macOS desktop workflow"
   git push origin <branch-name>
   ```

   `workflow_dispatch` ワークフローを起動するには、ワークフローファイルをデフォルトブランチにも反映してください。テンプレートから作成したリポジトリでは、通常このファイルは最初から含まれています。

### 起動・接続

1. リポジトリの **Actions** タブを開きます。
2. 左側の **macOS Desktop** を選択し、**Run workflow** からデフォルトブランチを選んで実行します。
3. 実行中の `Start localhost.run tunnel` ステップのログから `macOS desktop: https://...lhr.rocks/` のURLを開きます。`admin.localhost.run` は管理画面なので開かないでください。
4. ブラウザーの認証画面でユーザー名は任意、パスワードは `MACOS_VOXL_PASSWORD` を入力します。画面が表示されない場合は `Start macOS Desktop` ステップのScreen Recording権限チェックを確認してください。

### 停止方法と保存データ

停止するときはActions画面で実行中のワークフローをキャンセルします。終了処理でvoxlとSSHトンネルを停止し、次回実行用の状態をキャッシュへ保存します。キャンセル後の実行結果は `cancelled` と表示されます。ワークフローの制限時間は最大6時間です。

ユーザー設定と `Desktop`、`Documents`、`Downloads` のデータをZIP形式で復元・保存します。`Library/Keychains` と `Library/Caches` は対象外のため、Keychain内の情報や一時キャッシュは引き継がれません。キャッシュ形式の変更により、以前のtar形式キャッシュは引き継がれず、次回実行時に新しいプロファイルキャッシュが作成されます。保存データは暗号化されず、リポジトリにアクセスできるユーザーはキャッシュ内のデータにアクセスできます。機密データを扱う場合はプライベートリポジトリを使用してください。キャッシュはGitHub Actionsの保持期限・容量制限の対象です。

localhost.runのURLはActionsログに表示されます。画面操作には `MACOS_VOXL_PASSWORD` が必要ですが、URLとパスワードの両方を公開しないでください。公開リポジトリではURLが誰でも見られるため、認証を無効にしないでください。SSHトンネルはlocalhost.runの公開ED25519ホスト鍵指紋を照合して接続します。無料トンネルの混雑状況により速度や可用性が変わる場合があります。

voxlはH.264/WebCodecsで画面を配信します。日本語はvoxlのClipboard機能から入力先へ貼り付けてください。macOSのScreen RecordingとAccessibilityの許可を必要とするため、workflowは起動時に画面キャプチャを検査します。GitHub-hosted runnerで権限が許可されず検査に失敗する場合は、画面表示できません。この場合はActionsログのエラーを確認してください。

voxlの詳細は[上流README](https://github.com/tembo/voxl#macos)を参照してください。

## Firefox / Ubuntu KDE の設定

Firefoxは `/config` 全体を復元・保存します。Ubuntu KDEでは暗号化した `/config` 全体を保存します。いずれもユーザー設定や、`/config` 内に作成したファイル・ディレクトリが対象です。OS自体や `/config` の外に作成したデータは保存されません。

Firefoxのキャッシュは暗号化されません。機密データを扱う場合はプライベートリポジトリを使用してください。保存データはGitHub Actionsのキャッシュ保持期限・容量制限の対象です。

Ubuntu KDEの利用には、`openssl rand -hex 32` で鍵を生成し、出力を `KDE_STATE_ENCRYPTION_KEY` というRepository secretとして登録してください。鍵を変更すると、以前のキャッシュは復号できなくなります。サイト側のセッション期限や再認証要求により、ログインが維持されない場合はあります。
