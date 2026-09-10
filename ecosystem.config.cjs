module.exports = {
  apps: [
    {
      name: 'super-admin-server',
      cwd: './UI/super-admin-server',
      script: 'dist/server.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '800M',
      env: {
        NODE_ENV: 'production',
        PORT: 4001
      },
      out_file: '../../logs/super-admin-server-out.log',
      error_file: '../../logs/super-admin-server-err.log',
      time: true
    },
    {
      name: 'vendor-backend',
      cwd: './UI/vendor-backend',
      script: 'dist/server.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '1G',
      env: {
        NODE_ENV: 'production',
        PORT: 5001
      },
      out_file: '../../logs/vendor-backend-out.log',
      error_file: '../../logs/vendor-backend-err.log',
      time: true
    },
    {
      name: 'engine-mode2',
      cwd: './Baileys',
      script: 'lib/api/server.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '1.5G',
      env: {
        NODE_ENV: 'production',
        PORT: 3002
      },
      out_file: '../logs/engine-mode2-out.log',
      error_file: '../logs/engine-mode2-err.log',
      time: true
    },
    {
      name: 'engine-mode1',
      cwd: './wppconnect-server',
      script: 'dist/server.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '2G',
      env: {
        NODE_ENV: 'production',
        PORT: 21465
      },
      out_file: '../logs/engine-mode1-out.log',
      error_file: '../logs/engine-mode1-err.log',
      time: true
    },
    {
      name: 'super-admin-frontend',
      cwd: './UI/super-admin-frontend',
      script: 'npm',
      args: 'run preview -- --port 3001 --host 0.0.0.0',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '500M',
      out_file: '../../logs/super-admin-frontend-out.log',
      error_file: '../../logs/super-admin-frontend-err.log',
      time: true
    },
    {
      name: 'client-frontend',
      cwd: './UI/frontend',
      script: 'npm',
      args: 'run preview -- --port 3000 --host 0.0.0.0',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '500M',
      out_file: '../../logs/client-frontend-out.log',
      error_file: '../../logs/client-frontend-err.log',
      time: true
    }
  ]
};
