# CSSLAB電影會 — GitHub Pages + Cloudflare Workers

前端放在 GitHub Pages；Worker API 和 D1 資料庫位於獨立的 Cloudflare 帳號。新的資料庫為空，私人觀影紀錄須直接匯入 D1，未自動搬移原站會員、投票及心得。請保留原站直到完成遷移驗收。以下使用 Node.js 22+、Git、Wrangler。不要把 admin-private.sql、金鑰、資料庫或 .env 上傳到 GitHub。

## Cloudflare
在自己的電腦開啟終端機：

    cd backend
    npx wrangler login
    npx wrangler d1 create csslab-cinema

將返回的 database_id 填入 wrangler.toml（若 Wrangler 已自動填寫則直接確認即可）。
執行：

    npx wrangler d1 migrations apply DB --remote
    read -rsp "設定 Barry 的新密碼：" PW; echo
    printf '%s' "$PW" | node seed-admin.mjs
    unset PW
    npx wrangler d1 execute DB --remote --file=admin-private.sql
    rm admin-private.sql
    openssl rand -base64 32 | npx wrangler secret put NOTIFICATION_KEY
    npx wrangler deploy

若 secret put 提示需先部署 Worker，依提示部署，接著重複 secret put。密碼不要沿用原站或重要帳號；目前 PBKDF2 使用 10 萬次迭代以相容 Cloudflare。若 Free CPU 限制導致登入失敗，需檢查 Worker logs 並評估付費方案或改用托管身份驗證。不要降低雜湊成本。Worker 每分鐘 Cron Trigger 自動結票；對決預設手動結束。Discord Webhook 請重新設定。網路錯誤可能使通知遺失，目前無重送。

## GitHub Pages

在 GitHub 新增 public repo csslab-cinema（若用不同名稱，修改 wrangler.toml 的 FRONTEND_URL 並重新部署）。
在 docs/config.js 填寫 Worker HTTPS 網址，例如 https://csslab-cinema-api.your-subdomain.workers.dev 。
將本 repo 的 docs 資料夾設定為 Pages 發布來源。原始程式可一併上傳，但不要上傳資料庫、金鑰或會員資料。
Settings → Pages → Deploy from a branch → main → /docs → Save。
確認網址 https://barry0708.github.io/csslab-cinema/ 正常載入。
若 GitHub 帳號不同，修改 FRONTEND_ORIGIN 和 FRONTEND_URL。

## 測試
登入 Barry，提名一部電影，發起投票，送出測試票。設定兩分鐘後截止並關掉所有分頁，查看 Cron 日誌與投票結果。登入憑證儲存在當前分頁的 sessionStorage（關閉分頁會登出，伺服器端會話最長一天）。Worker 只允許設定的前端 origin 呼叫 API，實際資料權限仍由後端檢查。GitHub Pages 原始碼公開，不包含會員個資。請勿在同一 GitHub Pages 網域部署不受信任的程式。
