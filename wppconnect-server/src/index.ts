/*
 * Copyright 2021 WPPConnect Team
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { defaultLogger } from '@wppconnect-team/wppconnect';
import cors from 'cors';
import express, { Express, NextFunction, Router } from 'express';
import boolParser from 'express-query-boolean';
import { createServer } from 'http';
import mergeDeep from 'merge-deep';
import process from 'process';
import { Server as Socket } from 'socket.io';
import { Logger } from 'winston';

import { version } from '../package.json';
import config from './config';
import { managerRoutes } from './manager/routes';
import { installManagerSocket } from './manager/socket';
import { installManagerStatic } from './manager/static';
import { convert } from './mapper/index';
import routes from './routes';
import { ServerOptions } from './types/ServerOptions';
import {
  createFolders,
  setMaxListners,
  startAllSessions,
} from './util/functions';
import { createLogger } from './util/logger';

export const logger = createLogger(config.log);

// Custom Branding - Logic First Technologies
try {
  const welcomeModule = require('@wppconnect-team/wppconnect/dist/controllers/welcome');
  if (welcomeModule) {
    welcomeModule.welcomeScreen = function () {
      logger.info(`
  _      ____   ____ _____ _____   _____ _____ _____   _____ _____ 
 | |    / __ \\ / ___|_   _/ ____| |  ___|_   _|  _  \\ /  ___|_   _|
 | |   | |  | | |  _  | || |  __  | |_    | | | |_|  | \\ \`--. | |  
 | |___| |__| | |_| |_| || |__| | |  _|  _| |_|  _  <  \`--. \\ | |  
 |______\\____/ \\____|_____\\_____| |_|   |_____|_| \\_\\|\\____/ |_|  
              Powered By Logic First Technologies
`);
    };
    welcomeModule.checkUpdates = function () {
      // Suppress upstream version checks
    };
  }
} catch (e) {
  // Ignore if path not found
}

export function initServer(serverOptions: Partial<ServerOptions>): {
  app: Express;
  routes: Router;
  logger: Logger;
} {
  if (typeof serverOptions !== 'object') {
    serverOptions = {};
  }

  serverOptions = mergeDeep({}, config, serverOptions);
  defaultLogger.level = serverOptions?.log?.level
    ? serverOptions.log.level
    : 'silly';

  setMaxListners(serverOptions as ServerOptions);

  const app = express();
  const PORT = process.env.PORT || serverOptions.port;

  app.use(cors());
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  app.use(async (req: any, res: any, next: any) => {
    req.serverOptions = serverOptions;
    req.logger = logger;
    req.io = io;

    const oldSend = res.send;

    res.send = async function (data: any) {
      const content = req.headers['content-type'];
      if (content == 'application/json') {
        try {
          if (typeof data === 'string') {
            data = JSON.parse(data);
          }
          if (data && typeof data === 'object') {
            if (!data.session)
              data.session = req.client ? req.client.session : '';
            if (data.mapper && req.serverOptions.mapper.enable) {
              data.response = await convert(
                req.serverOptions.mapper.prefix,
                data.response,
                data.mapper
              );
              delete data.mapper;
            }
          }
        } catch (e) {
          // Ignore JSON parse errors for non-JSON response bodies
        }
      }
      res.send = oldSend;
      return res.send(data);
    };
    next();
  });

  app.use('/api/manager', managerRoutes);
  installManagerStatic(app);
  app.use(routes);

  createFolders();
  const http = createServer(app);
  const io = new Socket(http, {
    cors: {
      origin: '*',
    },
  });

  installManagerSocket(io, serverOptions.secretKey!);
  io.on('connection', (sock) => {
    logger.info(`ID: ${sock.id} entrou`);

    sock.on('disconnect', () => {
      logger.info(`ID: ${sock.id} saiu`);
    });
  });

  http.listen(Number(PORT) || 21465, '0.0.0.0', () => {
    logger.info(`Server is running on port: ${PORT}`);
    logger.info(`Host: 0.0.0.0 (Cloud Network Bound)`);
    logger.info(
      `\x1b[31m Visit ${serverOptions.host}:${PORT}/api-docs for Swagger docs`
    );
    logger.info(`Logic First Technologies Engine version: ${version}`);

    if (serverOptions.startAllSession) startAllSessions(serverOptions, logger);
  });

  if (config.log.level === 'error' || config.log.level === 'warn') {
    console.log(`\x1b[33m ======================================================
Attention:
Your configuration is configured to show only a few logs, before opening an issue, 
please set the log to 'silly', copy the log that shows the error and open your issue.
======================================================
`);
  }

  return {
    app,
    routes,
    logger,
  };
}
