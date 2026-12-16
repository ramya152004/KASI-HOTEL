module.exports = {
  apps: [
    {
      name: "kasi-hotel-api",
      script: "./server/index.js",
      cwd: __dirname,
      instances: 1,
      exec_mode: "fork",
      autorestart: true,
      max_memory_restart: "300M",
      restart_delay: 1000,
      kill_timeout: 12000,
      env_production: {
        NODE_ENV: "production",
      },
    },
  ],
};
