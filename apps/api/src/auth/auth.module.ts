import { Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AUTH_CONFIG } from './auth.config.js';
import type { AuthConfig } from './auth.config.js';
import { AuthController, AuditEventsController, FoundationRecordsController, PermissionGuard } from './auth.controller.js';
import { AuthService } from './auth.service.js';

@Module({})
export class AuthModule {
  static register(config: AuthConfig | null): DynamicModule {
    return {
      module: AuthModule,
      controllers: [AuthController, FoundationRecordsController, AuditEventsController],
      providers: [
        AuthService,
        PermissionGuard,
        { provide: AUTH_CONFIG, useValue: config },
        { provide: APP_GUARD, useExisting: PermissionGuard },
      ],
    };
  }
}
