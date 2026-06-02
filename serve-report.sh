#!/bin/bash
# Serve Playwright HTML report ra LAN cho Dev check
# Usage: bash serve-report.sh
PORT=9324
DIR="/var/www/html/magento/test-case/playwright"
cd "$DIR" || exit 1
# Tat tien trinh show-report cu (neu co)
pkill -f "playwright show-report" 2>/dev/null
sleep 1
# Chay lai voi ban report moi nhat
nohup npx playwright show-report --host 0.0.0.0 --port "$PORT" > /tmp/pw-report.log 2>&1 &
sleep 1
echo "Report dang chay tai: http://192.168.1.151:${PORT}/"
echo "Log: /tmp/pw-report.log"
echo "Tat: pkill -f 'playwright show-report'"
