#!/usr/bin/env bash
# Manual publisher. Until the exact confirmation is entered, repository access is read-only.
set -Eeuo pipefail
export GIT_OPTIONAL_LOCKS=0
export GIT_TERMINAL_PROMPT=0

fail() { printf '\n停止: %s\n' "$*" >&2; exit 1; }
usage() {
  printf '%s\n' '使い方: bash scripts/deploy-pages.sh [--status | --help]' \
    '引数なし: 状態確認 → 未追跡の選択 → メッセージ入力 → 明示確認 → コミット・検証・公開' \
    '--status: 状態の読み取りだけ。fetch/add/commit/merge/pushやビルドは行いません。'
}
mode=${1:-}
[[ $# -le 1 ]] || { usage; exit 1; }
case "$mode" in --help|-h) usage; exit 0;; ''|--status) ;; *) usage; exit 1;; esac
command -v git >/dev/null || fail 'git が必要です。'
root=$(git rev-parse --show-toplevel 2>/dev/null) || fail 'Git の作業ディレクトリ内で実行してください。'
cd "$root"
branch=$(git symbolic-ref --quiet --short HEAD) || fail 'detached HEAD では実行できません。'
case "$branch" in snapshot/*) fail 'snapshot ブランチからは公開しません。開発ブランチに切り替えてください。';; esac
start_head=$(git rev-parse HEAD) || fail '既存のコミットが必要です。'
for marker in MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply BISECT_LOG; do
  [[ ! -e "$(git rev-parse --git-path "$marker")" ]] || fail 'merge/rebase 等の途中です。先に手動で完了または中止してください。'
done
[[ -z $(git ls-files --unmerged) ]] || fail '未解決の競合があります。'
[[ -z $(git ls-files --stage | awk '$1 == "160000" { print $2 }') ]] || fail 'submodule はこのスクリプトの対象外です。'
fetch_url=$(git remote get-url --all origin) || fail 'origin を設定してください。'
push_url=$(git remote get-url --push --all origin) || fail 'origin の push 先を取得できません。'
[[ "$fetch_url" != *$'\n'* && "$push_url" != *$'\n'* && "$fetch_url" == "$push_url" ]] || fail 'origin の複数 URL、または fetch/push 先の相違を手動で確認してください。'
[[ $(git config --bool remote.origin.mirror || true) != true ]] || fail 'mirror remote は対象外です。'
case "$fetch_url" in
  https://github.com/*) repo=${fetch_url#https://github.com/};;
  git@github.com:*) repo=${fetch_url#git@github.com:};;
  ssh://git@github.com/*) repo=${fetch_url#ssh://git@github.com/};;
  *) fail 'origin は認証情報を URL に埋め込まない GitHub.com のリポジトリにしてください。';;
esac
repo=${repo%/}; repo=${repo%.git}
[[ "$repo" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || fail 'GitHub の owner/repository を特定できません。'
local_master=$(git rev-parse --verify refs/heads/master 2>/dev/null || true)
if [[ "$branch" != master ]] && git worktree list --porcelain | grep -Fxq 'branch refs/heads/master'; then
  fail 'master は別の worktree で使用中です。そこでの作業を先に確認してください。'
fi
remote_state=$(git ls-remote --heads origin) || fail 'origin の公開先状態を読み取れません。'
remote_tip() { printf '%s\n' "$remote_state" | awk -v ref="refs/heads/$1" '$2 == ref { print $1 }'; }
remote_master=$(remote_tip master)
remote_branch=$(remote_tip "$branch")
[[ -n "$remote_master" ]] || fail 'origin/master が存在しません。初回公開は手動で設定してください。'

printf '\n作業場所: %s\n現在ブランチ: %s\nHEAD: %s\norigin: %s\n' "$root" "$branch" "$start_head" "$fetch_url"
printf 'local master: %s\nremote master: %s\nremote %s: %s\n' "${local_master:-未作成}" "$remote_master" "$branch" "${remote_branch:-未作成}"
printf '\n変更（追跡済み・ステージ済み・未追跡）:\n'
git -c core.quotePath=false status --short --untracked-files=all
printf '\n未ステージ差分の概要:\n'; git diff --no-ext-diff --no-textconv --stat
printf '\nステージ済み差分の概要:\n'; git diff --no-ext-diff --no-textconv --cached --stat
printf '\nローカルで把握しているブランチ（未 fetch）:\n'
git for-each-ref --format='%(refname:short) %(objectname:short)' refs/heads refs/remotes/origin
printf '\nGitHub Pages の直近の実行:\n'
if command -v gh >/dev/null && gh auth status >/dev/null 2>&1; then
  gh run list --repo "$repo" --workflow pages.yml --branch master --limit 1 \
    --json status,conclusion,headSha,url --jq '.[] | "\(.status) \(.conclusion) \(.headSha) \(.url)"' || printf '実行状態は取得できませんでした。\n'
else
  printf 'gh が未導入または未認証のため取得できません。公開実行には gh が必要です。\n'
fi
[[ "$mode" != --status ]] || exit 0
for tool in npm node gh tar mktemp; do command -v "$tool" >/dev/null || fail "$tool が必要です。"; done
gh auth status >/dev/null 2>&1 || fail 'gh の GitHub 認証を確認してください。'
[[ -f .github/workflows/pages.yml && -f package-lock.json ]] || fail 'Pages ワークフローと package-lock.json が必要です。'
if [[ -f .nvmrc ]]; then
  required_node=$(tr -d '[:space:]' < .nvmrc)
  actual_node=$(node --version); actual_node=${actual_node#v}; actual_node=${actual_node%%.*}
  [[ "$actual_node" == "$required_node" ]] || fail ".nvmrc の Node.js $required_node を使用してください。"
fi
printf '\nコミット著者: %s\n' "$(git var GIT_AUTHOR_IDENT)"
printf '%s\n' '追跡済みの変更は未ステージ分・ステージ済み追加も含めて全てコミットします。' \
  '未追跡は明示的に INCLUDE を入力した場合だけ含めます。ignored ファイルは追加しません。' \
  '公開する内容に認証情報・未公開台本・録音等がないか確認してください。自動検出は限定的です。'
include_untracked=false
if [[ -n $(git ls-files --others --exclude-standard) ]]; then
  printf '未追跡を全て含める場合は INCLUDE、除外する場合は Enter: '
  IFS= read -r answer || { printf '\n中止しました。\n'; exit 0; }
  case "$answer" in INCLUDE) include_untracked=true;; '') ;; *) fail 'INCLUDE または空欄を入力してください。';; esac
fi
secret_pattern='-----BEGIN ([A-Z0-9]+ )*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{20,}'
check_file() {
  local path=$1
  [[ -e "$path" || -L "$path" ]] || return 0
  [[ ! -L "$path" ]] || fail "シンボリックリンクは公開前に手動確認してください: $path"
  [[ ! -d "$path" ]] || fail "追加対象に入れ子の Git リポジトリがあります。手動で確認してください: $path"
  case "$path" in private-data/*|*/private-data/*|.aws/*|*/.aws/*|.ssh/*|*/.ssh/*) fail "公開対象に含められない場所です: $path";; esac
  case "${path##*/}" in
    .env.example|.env.sample|.env.template) ;;
    .env|.env.*|*.pem|*.key|*.p12|*.pfx|id_rsa|id_ed25519|credentials|credentials.json) fail "機密情報の可能性があるファイルです: $path";;
  esac
  if [[ -f "$path" ]] && LC_ALL=C grep -I -q -E -- "$secret_pattern" "$path"; then
    fail "機密情報らしい内容を検出しました（値は非表示）: $path"
  fi
}
while IFS= read -r -d '' path; do check_file "$path"; done < <(git ls-files -z)
if "$include_untracked"; then
  while IFS= read -r -d '' path; do check_file "$path"; done < <(git ls-files --others --exclude-standard -z)
fi
fingerprint() {
  {
    git status --porcelain=v1 -z --untracked-files=all
    git diff --no-ext-diff --no-textconv --binary
    git diff --no-ext-diff --no-textconv --cached --binary
    while IFS= read -r -d '' path; do
      printf '%s\0' "$path"
      if [[ -L "$path" ]]; then printf 'link\0%s\0' "$(readlink "$path")"
      elif [[ -d "$path" ]]; then printf 'excluded-directory\0'
      else
        if [[ -x "$path" ]]; then printf 'executable\0'; else printf 'file\0'; fi
        git hash-object --no-filters -- "$path"
      fi
    done < <(git ls-files --others --exclude-standard -z)
  } | git hash-object --stdin
}
reviewed_tree=$(fingerprint)
message=''
if ! git diff --quiet HEAD -- || { "$include_untracked" && [[ -n $(git ls-files --others --exclude-standard) ]]; }; then
  printf 'コミットメッセージ（1行）: '
  IFS= read -r message || { printf '\n中止しました。\n'; exit 0; }
  [[ "$message" =~ [^[:space:]] ]] || fail '空のコミットメッセージは使えません。'
fi
merge_targets='origin/master'; push_targets='master'
if [[ "$branch" != master ]]; then
  push_targets="$branch と master"
  if [[ -n "$remote_branch" ]]; then merge_targets="origin/$branch と origin/master"; fi
fi
printf '\n実行予定: 必要な変更を commit → %s の通常 merge → 隔離コピーで npm ci/typecheck/test/build/test:build → master の fast-forward → %s の atomic push → Pages 成功確認\n' "$merge_targets" "$push_targets"
printf '%s\n' '競合・検査失敗・リモート変更時は停止します。既存のコミットや競合は保持し、force push/reset/stash は行いません。' \
  '変更のない既公開コミットは再 push せず、そのコミットの Pages 状態を確認します。'
printf '決行する場合だけ「DEPLOY %s」と入力: ' "$branch"
IFS= read -r answer || { printf '\n中止しました。\n'; exit 0; }
[[ "$answer" == "DEPLOY $branch" ]] || { printf '中止しました。リポジトリは変更していません。\n'; exit 0; }

build_dir=''; push_done=false
finish() {
  local code=$?
  trap - EXIT
  if [[ -n "$build_dir" && -d "$build_dir" ]]; then rm -rf -- "$build_dir"; fi
  local now
  now=$(git symbolic-ref --quiet --short HEAD 2>/dev/null || true)
  if [[ "$now" != "$branch" && ! -e "$(git rev-parse --git-path MERGE_HEAD)" ]] && git diff --quiet && git diff --cached --quiet; then
    git switch "$branch" || printf '元ブランチへ戻れませんでした。現在の状態を確認してください。\n' >&2
  fi
  if [[ $code -ne 0 ]]; then
    printf '失敗したため停止しました。作成済みコミット・競合・残った変更は保持しています。\n' >&2
    if "$push_done"; then printf 'push は完了しています。GitHub Actions の公開状態を確認してください。\n' >&2; fi
  fi
  exit "$code"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
[[ $(git symbolic-ref --short HEAD) == "$branch" && $(git rev-parse HEAD) == "$start_head" && $(fingerprint) == "$reviewed_tree" ]] || fail '確認中に作業状態が変わりました。最初から確認してください。'
[[ $(git ls-remote --heads origin) == "$remote_state" ]] || fail '確認中にリモートが変わりました。最初から確認してください。'
git fetch --no-tags origin 'refs/heads/master:refs/remotes/origin/master'
[[ $(git rev-parse refs/remotes/origin/master) == "$remote_master" ]] || fail 'fetch 中に master が変わりました。'
if [[ "$branch" != master && -n "$remote_branch" ]]; then
  git fetch --no-tags origin "refs/heads/$branch:refs/remotes/origin/$branch"
  [[ $(git rev-parse "refs/remotes/origin/$branch") == "$remote_branch" ]] || fail 'fetch 中に公開元ブランチが変わりました。'
fi
[[ $(fingerprint) == "$reviewed_tree" ]] || fail '確認後にファイルが変わりました。最初から確認してください。'
git add -u
if "$include_untracked"; then git add --all; fi
[[ -z $(git ls-files --stage | awk '$1 == "160000" { print $2 }') ]] || fail '追加対象に入れ子の Git リポジトリがあります。手動で確認してください。'
if ! git diff --cached --quiet; then
  [[ -n "$message" ]] || fail 'コミット対象が変わりました。メッセージを含めて再確認してください。'
  git commit -m "$message"
fi
require_clean() { git diff --quiet && git diff --cached --quiet || fail '追跡済みファイルに変更が残っています。手動で確認してください。'; }
require_clean
if [[ "$branch" != master && -n "$remote_branch" ]]; then git -c merge.autoStash=false -c rerere.enabled=false merge --ff --no-edit "refs/remotes/origin/$branch"; fi
git -c merge.autoStash=false -c rerere.enabled=false merge --ff --no-edit refs/remotes/origin/master
require_clean
candidate=$(git rev-parse HEAD)
[[ -z $(git ls-tree -r "$candidate" | awk '$1 == "160000" { print $3 }') ]] || fail '統合後の公開候補に submodule があります。手動で確認してください。'
if [[ -n "$local_master" ]]; then
  [[ $(git rev-parse refs/heads/master) == "$local_master" || "$branch" == master ]] || fail 'local master が別の操作で変更されました。'
  git merge-base --is-ancestor refs/heads/master "$candidate" || fail 'local master に未統合の履歴があります。手動で統合してください。'
fi
# Validate the committed tree, never untracked/ignored files left in the user's checkout.
build_dir=$(mktemp -d "${TMPDIR:-/tmp}/book-memorizer-deploy.XXXXXX")
git archive "$candidate" | tar -x -C "$build_dir"
while IFS= read -r -d '' path; do (cd "$build_dir" && check_file "$path"); done < <(git ls-tree -r --name-only -z "$candidate")
(
  cd "$build_dir"
  export npm_config_cache="$build_dir/.npm-cache"
  npm ci
  npm run typecheck
  npm test
  npm run build
  npm run test:build
)
require_clean
[[ $(git rev-parse HEAD) == "$candidate" && $(git symbolic-ref --short HEAD) == "$branch" ]] || fail '検査中にブランチが変わりました。'
[[ $(git ls-remote --heads origin) == "$remote_state" ]] || fail '検査中にリモートが変わりました。再実行して確認してください。'
if [[ "$branch" != master ]]; then
  if [[ -z "$local_master" ]]; then git branch --track master refs/remotes/origin/master; fi
  git switch master
  git merge --ff-only "$candidate"
  git switch "$branch"
fi
if [[ "$candidate" != "$remote_master" || ( "$branch" != master && "$candidate" != "$remote_branch" ) ]]; then
  specs=("$candidate:refs/heads/master")
  if [[ "$branch" != master ]]; then specs+=("$candidate:refs/heads/$branch"); fi
  git push --atomic origin "${specs[@]}"
  push_done=true
fi
printf '\nPages の実行を確認しています: %s\n' "$candidate"
run_id=''
for (( attempt=0; attempt<30; attempt++ )); do
  run_id=$(gh run list --repo "$repo" --workflow pages.yml --branch master --commit "$candidate" --limit 1 --json databaseId --jq '.[0].databaseId // empty')
  [[ -z "$run_id" ]] || break
  sleep 2
done
[[ -n "$run_id" ]] || fail '該当コミットの Pages 実行が見つかりません。Actions を確認してください。'
gh run watch "$run_id" --repo "$repo" --exit-status
[[ $(gh run view "$run_id" --repo "$repo" --json jobs --jq '[.jobs[] | select(.name == "deploy")][0].conclusion // ""') == success ]] || fail 'deploy ジョブが成功していません。'
printf '\nPages 公開成功。ブランチ: %s / コミット: %s\n' "$branch" "$candidate"
gh run view "$run_id" --repo "$repo" --json url --jq .url
if ! gh api "repos/$repo/pages" --jq .html_url; then printf '公開 URL は Actions の github-pages 環境で確認してください。\n'; fi
