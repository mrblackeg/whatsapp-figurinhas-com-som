/**
 * PM2 config for running the bot on a normal machine or VPS (no Docker).
 *
 *   pm2 start ecosystem.config.cjs
 *   pm2 save && pm2 startup     # survive a reboot
 *
 * instances must stay 1: two processes on the same WhatsApp session make WhatsApp drop one of them
 * (DisconnectReason.connectionReplaced) and the bot stops answering.
 */
module.exports = {
  apps: [
    {
      name: 'figurinhas-som',
      script: 'scripts/iniciar-bot.mjs',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      restart_delay: 4000,
      max_memory_restart: '1G',
      kill_timeout: 8000,
      time: true,
      out_file: './logs/out.log',
      error_file: './logs/err.log',
      env: {
        NODE_ENV: 'production',
        PAGE_HOST: '0.0.0.0',
        AUTO_UPDATE: 'false',
        AUTH_DIR: '/var/lib/figurinhas/sessao',
        DATA_DIR: '/var/lib/figurinhas/dados',
        QR_PORT: '3999',
        LOCAL_INBOX_PORT: '3998',
      },
    },
  ],
};
