import { Controller, Get, Module } from '@nestjs/common';
import type { DynamicModule } from '@nestjs/common';
import type { AuthConfig } from './auth/auth.config.js';
import { AuthModule } from './auth/auth.module.js';
import { PublicRoute } from './auth/permissions.js';

@Controller('health')
@PublicRoute()
class HealthController {
  @Get()
  getHealth() {
    return { status: 'ok' };
  }
}

@Module({ controllers: [HealthController] })
export class AppModule {
  static register(config: AuthConfig | null): DynamicModule {
    return { module: AppModule, imports: [AuthModule.register(config)] };
  }
}
