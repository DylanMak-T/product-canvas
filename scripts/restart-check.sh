#!/bin/bash
set -eu
: "${RESTART_CHECK_DIR:?require isolated test directory}"
cd "$(dirname "$0")/../backend"
export CANVAS_HOME="$RESTART_CHECK_DIR" CANVAS_PORT=18769 CANVAS_OFFLINE=1
umask 077
case "$1" in
 start)
  .venv/bin/python -c 'import socket;s=socket.socket();s.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1);s.bind(("127.0.0.1",18769))'
  CANVAS_TICKET=$(.venv/bin/python -c 'import secrets;print(secrets.token_urlsafe())')
  export CANVAS_TICKET
  nohup .venv/bin/python -m uvicorn app.main:app --host 127.0.0.1 --port "$CANVAS_PORT" --no-access-log > "$CANVAS_HOME/server.log" 2>&1 </dev/null &
  pid=$!
  # Use a single cookie-jar format for session cookies across subprocesses.
  if .venv/bin/python - <<'SESSION'
import http.cookiejar, json, os, time, urllib.error, urllib.request as u
jar = http.cookiejar.MozillaCookieJar(os.path.join(os.environ["CANVAS_HOME"], "local.cookie"))
opener = u.build_opener(u.ProxyHandler({}), u.HTTPCookieProcessor(jar))
url = "http://127.0.0.1:18769/api/v1/session"
request = u.Request(url, json.dumps({"ticket": os.environ.pop("CANVAS_TICKET")}).encode(),
                    {"X-Studio": "1", "Content-Type": "application/json"})
for _ in range(100):
    try:
        with opener.open(request, timeout=4) as response:
            if json.load(response).get("ok") and len(jar):
                jar.save(ignore_discard=True)
                break
            raise SystemExit("本机工作台未返回会话")
    except urllib.error.HTTPError:
        raise SystemExit("本机工作台会话初始化失败") from None
    except urllib.error.URLError:
        time.sleep(.1)
else:
    raise SystemExit("本机工作台启动超时")
SESSION
  then
    echo "$pid"
    exit 0
  fi
  kill "$pid" 2>/dev/null || true; exit 1;;
 write|read)
  .venv/bin/python - "$1" "$2" <<'PY'
import sys,os,urllib.request as u,http.cookiejar,json
jar=http.cookiejar.MozillaCookieJar(os.path.join(os.environ["CANVAS_HOME"],"local.cookie"))
jar.load(ignore_discard=True)
opener=u.build_opener(u.ProxyHandler({}),u.HTTPCookieProcessor(jar))
url="http://127.0.0.1:18769/api/v1/studio"
doc=json.load(opener.open(url,timeout=4))["draft"]
if sys.argv[1]=="write":
    doc["title"]=sys.argv[2]
    req=u.Request(url,json.dumps(doc).encode(),{"Content-Type":"application/json","X-Studio":"1"},method="PUT")
    print(json.load(opener.open(req,timeout=4))["version"])
elif str(doc["version"])==sys.argv[2]:
    print(doc["title"])
PY
 ;;
 stop) :;;
 *) exit 2;;
esac
