#!/bin/bash
set -e

# Weekend Us 服务器端部署脚本
# 用法: 上传 weekend-us-deploy.tar.gz 后执行
#   cd /opt/weekend-us && bash deploy.sh /path/to/weekend-us-deploy.tar.gz

TARBALL="$1"
APP_DIR="/opt/weekend-us"

if [ -z "$TARBALL" ]; then
  echo "用法: bash deploy.sh <tarball路径>"
  echo "示例: bash deploy.sh /tmp/weekend-us-deploy.tar.gz"
  exit 1
fi

if [ ! -f "$TARBALL" ]; then
  echo "❌ 找不到文件: $TARBALL"
  exit 1
fi

echo "=== Weekend Us 更新部署 ==="

# 备份当前 env（如果有）
ENV_BAK=""
if [ -f "$APP_DIR/.env.production.local" ]; then
  ENV_BAK="/tmp/weekend-us-env-backup"
  cp "$APP_DIR/.env.production.local" "$ENV_BAK"
  echo "[1/4] 已备份环境变量"
fi

# 解压新版本
echo "[2/4] 解压新版本..."
mkdir -p "$APP_DIR"
cd "$APP_DIR"
tar -xzf "$TARBALL"

# 恢复 env
if [ -n "$ENV_BAK" ]; then
  cp "$ENV_BAK" "$APP_DIR/.env.production.local"
  rm -f "$ENV_BAK"
  echo "[3/4] 已恢复环境变量"
else
  echo "[3/4] ⚠️  请配置环境变量: cp .env.example .env.production.local && vim .env.production.local"
fi

# 重启
echo "[4/4] 重启服务..."
mkdir -p logs data
chmod 755 logs data
pm2 delete weekend-us 2>/dev/null || true
pm2 start ecosystem.config.js
pm2 save

echo ""
echo "✅ 部署完成"
echo "   地址: http://$(hostname -I 2>/dev/null | awk '{print $1}' || echo 'localhost'):4000"
echo "   日志: pm2 logs weekend-us"
