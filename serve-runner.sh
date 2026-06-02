#!/bin/bash
# Khoi dong/restart web Test Runner
DIR="/var/www/html/magento/test-case/playwright"
cd "$DIR" || exit 1
pkill -f "node .*runner.js" 2>/dev/null; sleep 1
nohup node runner.js >/tmp/pw-runner.log 2>&1 &
sleep 1
echo "Runner chay tai: http://192.168.1.151:8090/"
echo "Log: /tmp/pw-runner.log"
