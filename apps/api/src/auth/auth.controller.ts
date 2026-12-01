import { randomUUID } from 'node:crypto';
import {
  Controller, ForbiddenException, Get, HttpException, Injectable, Param, Post, Query, Req, Res,
  ServiceUnavailableException, UseInterceptors,
} from '@nestjs/common';
import type { CallHandler, CanActivate, ExecutionContext, NestInterceptor } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { parseCookie } from 'cookie';
import { AuthService } from './auth.service.js';
import type { AuthorizedScope } from './auth.service.js';
import { PERMISSION_KEY, PERMISSIONS, PUBLIC_ROUTE_KEY, PublicRoute, RequirePermission } from './permissions.js';

type ScopedRequest = Request & { accessScope?: AuthorizedScope; correlationId?: string };

class AuthResponse implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    const response = context.switchToHttp().getResponse<Response>();
    response.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    return next.handle();
  }
}

function readHandle(request: Request, cookie: string) {
  const value = parseCookie(request.headers.cookie ?? '')[cookie];
  if (typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value)) return value;
}

function sessionCookie(auth: AuthService) {
  return auth.config?.local ? 'bpr_dev_session' : '__Host-bpr_session';
}

async function handleAuth<T>(action: () => Promise<T>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException('Authentication unavailable');
  }
}

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<ScopedRequest>();
    const response = http.getResponse<Response>();
    const supplied = request.get('x-correlation-id');
    const correlationId = typeof supplied === 'string' && /^[A-Za-z0-9._-]{8,64}$/.test(supplied) ? supplied : randomUUID();
    request.correlationId = correlationId;
    response.set({
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Correlation-Id': correlationId,
    });

    const handler = context.getHandler();
    const controller = context.getClass();
    const isPublic = Reflect.getMetadata(PUBLIC_ROUTE_KEY, handler) ?? Reflect.getMetadata(PUBLIC_ROUTE_KEY, controller);
    if (isPublic) return true;

    const permission = Reflect.getMetadata(PERMISSION_KEY, handler) ?? Reflect.getMetadata(PERMISSION_KEY, controller);
    request.accessScope = await handleAuth(() =>
      this.auth.authorizeRequest(readHandle(request, sessionCookie(this.auth)), permission),
    );
    return true;
  }
}

function scopeOf(request: ScopedRequest): AuthorizedScope {
  if (!request.accessScope) throw new ForbiddenException();
  return request.accessScope;
}

function correlationOf(request: ScopedRequest): string {
  return request.correlationId ?? randomUUID();
}

@Controller('auth')
@PublicRoute()
@UseInterceptors(AuthResponse)
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  private get cookies() {
    const local = this.auth.config?.local;
    return {
      login: local ? 'bpr_dev_oidc' : '__Host-bpr_oidc',
      session: sessionCookie(this.auth),
      options: { secure: !local, httpOnly: true, path: '/', sameSite: 'lax' } satisfies CookieOptions,
    };
  }

  @Get('login')
  async login(@Res() response: Response) {
    const context = await handleAuth(() => this.auth.beginLogin());
    const { login, options } = this.cookies;
    response.cookie(login, context.handle, {
      ...options, maxAge: this.auth.config!.transactionSeconds * 1_000,
    });
    response.redirect(303, context.redirect.href);
  }

  @Get('callback')
  async callback(@Req() request: ScopedRequest, @Res() response: Response) {
    const { login, session, options } = this.cookies;
    const handle = readHandle(request, login);
    const previous = readHandle(request, session);
    const query = request.originalUrl.slice(request.originalUrl.indexOf('?') + 1);
    const result = await handleAuth(() => this.auth.callback(
      handle, previous, request.originalUrl.includes('?') ? query : '', correlationOf(request),
    ));
    if (!result) {
      response.redirect(303, '/?auth=failed');
      return;
    }
    response.clearCookie(login, options);
    response.cookie(session, result.session, { ...options, maxAge: result.ttl * 1_000 });
    response.redirect(303, '/');
  }

  @Get('session')
  session(@Req() request: ScopedRequest) {
    return handleAuth(() => this.auth.session(readHandle(request, this.cookies.session), correlationOf(request)));
  }

  @Post('logout')
  async logout(@Req() request: ScopedRequest, @Res() response: Response) {
    const { session, options } = this.cookies;
    const result = await handleAuth(() => this.auth.logout(
      readHandle(request, session), request.get('origin'), request.get('x-csrf-token'), correlationOf(request),
    ));
    response.clearCookie(session, options);
    response.status(200).json(result);
  }
}

@Controller('foundation/records')
@UseInterceptors(AuthResponse)
export class FoundationRecordsController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  @RequirePermission(PERMISSIONS.FOUNDATION_RECORDS_READ)
  list(@Req() request: ScopedRequest) {
    const scope = scopeOf(request);
    return handleAuth(() => this.auth.listFoundationRecords(scope, request.query.unitCode, correlationOf(request)));
  }

  @Get(':id')
  @RequirePermission(PERMISSIONS.FOUNDATION_RECORDS_READ)
  detail(@Req() request: ScopedRequest, @Param('id') id: string) {
    const scope = scopeOf(request);
    return handleAuth(() => this.auth.getFoundationRecord(scope, id, correlationOf(request)));
  }
}

@Controller('audit/events')
@UseInterceptors(AuthResponse)
export class AuditEventsController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  @RequirePermission(PERMISSIONS.AUDIT_EVENTS_READ)
  list(@Req() request: ScopedRequest, @Query('correlationId') correlationId?: string, @Query('action') action?: string) {
    const scope = scopeOf(request);
    return handleAuth(() => this.auth.listAuditEvents(scope, { correlationId, action }));
  }
}
