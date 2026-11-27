import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

import { loadAuthConfig } from './auth/auth.config.js';

export async function createApp(env: NodeJS.ProcessEnv = process.env) {
  const app = await NestFactory.create(AppModule.register(loadAuthConfig(env)), { logger: ['error', 'warn'] });
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.setGlobalPrefix('api/v1');
  return app;
}
