#!/bin/bash
# 启动学习.command —— 双击启动/停止 Ogden 850 学习应用
#
# 功能：
#   - 服务器未运行 → 启动它，并自动打开浏览器
#   - 服务器已运行 → 停止它（提示已停止）
#   - 一个脚本兼做启动和停止（再次双击即停）
#
# 使用：双击本文件（macOS 会用 Terminal 执行），或命令行 bash 启动学习.command

PORT=8600
DIR="$(cd "$(dirname "$0")" && pwd)"

# 颜色输出
GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'

is_running() {
  lsof -ti :$PORT > /dev/null 2>&1
}

if is_running; then
  # ---- 停止 ----
  lsof -ti :$PORT | xargs kill 2>/dev/null
  sleep 0.5
  if is_running; then
    lsof -ti :$PORT | xargs kill -9 2>/dev/null
    sleep 0.3
  fi
  if is_running; then
    echo ""
    echo -e "${RED}✗ 停止失败，请手动检查端口 $PORT 的进程${NC}"
  else
    echo ""
    echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
    echo -e "${GREEN}✓ 学习应用已停止${NC}"
    echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
  fi
else
  # ---- 启动 ----
  cd "$DIR/app" || exit 1
  nohup python3 tts_server.py > /tmp/ogden_tts.log 2>&1 &
  # 等服务器就绪（最多 5 秒）
  for i in $(seq 1 10); do
    if curl -s -o /dev/null --max-time 1 "http://localhost:$PORT/"; then
      break
    fi
    sleep 0.5
  done
  if is_running && curl -s -o /dev/null "http://localhost:$PORT/"; then
    echo ""
    echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
    echo -e "${GREEN}✓ 学习应用已启动${NC}"
    echo -e "${NC}  地址: http://localhost:$PORT${NC}"
    echo -e "${NC}  再次双击本文件即可停止${NC}"
    echo -e "${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
    open "http://localhost:$PORT/"
  else
    echo ""
    echo -e "${RED}✗ 启动失败，日志：/tmp/ogden_tts.log${NC}"
    tail -5 /tmp/ogden_tts.log 2>/dev/null
  fi
fi

# 双击运行时让窗口停留，能看到提示
echo ""
read -p "按回车关闭窗口…"
