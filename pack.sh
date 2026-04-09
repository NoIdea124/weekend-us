#!/bin/bash
set -e

# Weekend Us — 本地编译 + 打包部署包
# 用法: bash pack.sh
# 产物: ../weekend-us-deploy.tar.gz
# 服务器上: 解压 → 配置 .env.production.local → bash start.sh

REPO_DIR=$(cd "$(dirname "$0")" && pwd)
BUILD_DIR="$REPO_DIR/.deploy-staging"
OUTPUT="$REPO_DIR/../weekend-us-deploy.tar.gz"

echo "=== Weekend Us 打包部署 ==="

# 1. 编译
echo "[1/4] 编译生产包..."
cd "$REPO_DIR"
npm ci --production=false 2>&1 | tail -1
NODE_ENV=production npx next build

# 2. 准备 staging 目录
echo "[2/4] 整理部署文件..."
rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/logs"
mkdir -p "$BUILD_DIR/public"

# 复制 standalone 产物（server.js + node_modules + .next/server 等）
# 注意：* 不匹配隐藏目录，需要显式复制 .next
cp -r .next/standalone/* "$BUILD_DIR/"
cp -r .next/standalone/.next "$BUILD_DIR/.next"

# 复制静态资源（standalone 不包含 static）
cp -r .next/static "$BUILD_DIR/.next/static"

# 复制 public 目录
if [ -d "public" ]; then
  cp -r public/* "$BUILD_DIR/public/" 2>/dev/null || true
fi

# 复制 PM2 配置
cp ecosystem.config.js "$BUILD_DIR/"

# 复制 env 模板
cp .env.example "$BUILD_DIR/.env.example"

# 不打包 data 目录，避免覆盖服务器上已有的数据库

# 删除 macOS 编译的原生模块（服务器上需要重编译）
find "$BUILD_DIR" -name "*.node" -path "*/better-sqlite3/*" -delete

# 保留 better-sqlite3 的 binding.gyp 和源码用于服务器端编译
# （standalone 已包含这些文件）

# 3. 创建服务器端启动脚本
cat > "$BUILD_DIR/start.sh" << 'SCRIPT'
#!/bin/bash
set -e

APP_DIR=$(cd "$(dirname "$0")" && pwd)
cd "$APP_DIR"

# 检查环境变量配置
if [ ! -f ".env.production.local" ]; then
  echo "⚠️  未找到 .env.production.local"
  echo "   请先复制模板并填入真实值："
  echo "   cp .env.example .env.production.local"
  echo "   vim .env.production.local"
  exit 1
fi

# 确保目录权限
mkdir -p logs data
chmod 755 logs data

# 编译 better-sqlite3 原生模块（首次部署或更新后需要）
NATIVE_MOD="node_modules/better-sqlite3/build/Release/better_sqlite3.node"
if [ ! -f "$NATIVE_MOD" ]; then
  echo "🔧 编译 better-sqlite3 原生模块..."
  cd node_modules/better-sqlite3
  npx --yes node-gyp rebuild 2>&1 | tail -5
  cd "$APP_DIR"
  echo "✅ 原生模块编译完成"
fi

# 同时处理 .next 内部的 better-sqlite3 副本
NEXT_NATIVE=$(find .next -name "better_sqlite3.node" -type f 2>/dev/null | head -1)
if [ -z "$NEXT_NATIVE" ]; then
  # .node 文件不存在，找到目标目录并复制
  NEXT_BSQ_DIR=$(find .next -path "*/better-sqlite3/build/Release" -type d 2>/dev/null | head -1)
  if [ -n "$NEXT_BSQ_DIR" ]; then
    echo "🔧 复制 better-sqlite3.node 到 .next..."
    cp "$NATIVE_MOD" "$NEXT_BSQ_DIR/"
  fi
fi

# 启动 / 重启
pm2 delete weekend-us 2>/dev/null || true
pm2 start ecosystem.config.js
pm2 save

echo ""
echo "✅ Weekend Us 已启动"
echo "   地址: http://$(hostname -I 2>/dev/null | awk '{print $1}' || echo 'localhost'):4000"
echo "   日志: pm2 logs weekend-us"
echo "   状态: pm2 status"
SCRIPT
chmod +x "$BUILD_DIR/start.sh"

# 4. 打包
echo "[3/4] 压缩打包..."
cd "$BUILD_DIR"
tar -czf "$OUTPUT" .

# 清理
echo "[4/4] 清理临时文件..."
rm -rf "$BUILD_DIR"

SIZE=$(du -h "$OUTPUT" | cut -f1)
echo ""
echo "✅ 打包完成: $OUTPUT ($SIZE)"
echo ""
echo "=== 部署步骤 ==="
echo "1. 上传到服务器:  scp $OUTPUT user@server:/opt/"
echo "2. 登录服务器解压（不会覆盖 data/ 和 .env）:"
echo "   cd /opt/weekend-us && rm -rf .next node_modules server.js && tar -xzf /opt/weekend-us-deploy.tar.gz"
echo "3. 首次部署配置:  cp .env.example .env.production.local && vim .env.production.local"
echo "4. 启动服务:      bash start.sh"
echo ""
echo "=== 服务器前置要求 ==="
echo "- Node.js 18+"
echo "- PM2: npm install -g pm2"
echo "- 编译工具: apt install -y build-essential python3"
