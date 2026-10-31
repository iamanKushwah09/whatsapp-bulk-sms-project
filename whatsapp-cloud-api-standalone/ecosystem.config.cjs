module.exports = {
  apps: [
    {
      name: 'wa-cloud-backend',
      cwd: './backend',
      script: 'node',
      args: 'dist/server.js',
      env: {
        NODE_ENV: 'production',
        PORT: 5000
      },
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '500M'
    },
    {
      name: 'wa-cloud-frontend',
      cwd: './frontend',
      script: 'npx',
      args: 'vite preview --port 3000 --host',
      env: {
        NODE_ENV: 'production'
      },
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '300M'
    }
  ]
};

