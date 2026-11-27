import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { AUTH_CONFIG } from './auth.config.js';
import type { AuthConfig } from './auth.config.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

@Module({})
export class AuthModule {
  static register(config: AuthConfig | null): DynamicModule {
    return {
      module: AuthModule,
      controllers: [AuthController],
      providers: [AuthService, { provide: AUTH_CONFIG, useValue: config }],
    };
  }
}
