module.exports = {
  apps: [{
    name: 'weekend-us',
    script: 'server.js',
    env: {
      NODE_ENV: 'production',
      PORT: 4000,
    },
    env_file: '.env.production.local',
    instances: 1,         // SQLite 不支持多进程写入
    exec_mode: 'fork',
    max_memory_restart: '512M',
    error_file: './logs/error.log',
    out_file: './logs/out.log',
    merge_logs: true,
    log_date_format: 'YYYY-MM-DD HH:mm:ss',
  }],
};
