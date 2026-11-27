import { Controller, Get, HttpException, Post, Req, Res, ServiceUnavailableException, UseInterceptors } from '@nestjs/common';
import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { parseCookie } from 'cookie';
import { AuthService } from './auth.service.js';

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

async function handleAuth<T>(action: () => Promise<T>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof HttpException) throw error;
    throw new ServiceUnavailableException('Authentication unavailable');
  }
}

@Controller('auth')
@UseInterceptors(AuthResponse)
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  private get cookies() {
    const local = this.auth.config?.local;
    return {
      login: local ? 'bpr_dev_oidc' : '__Host-bpr_oidc',
      session: local ? 'bpr_dev_session' : '__Host-bpr_session',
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
  async callback(@Req() request: Request, @Res() response: Response) {
    const { login, session, options } = this.cookies;
    const handle = readHandle(request, login);
    const previous = readHandle(request, session);
    const query = request.originalUrl.slice(request.originalUrl.indexOf('?') + 1);
    const result = await handleAuth(() => this.auth.callback(handle, previous, request.originalUrl.includes('?') ? query : ''));
    if (!result) {
      response.redirect(303, '/?auth=failed');
      return;
    }
    response.clearCookie(login, options);
    response.cookie(session, result.session, { ...options, maxAge: result.ttl * 1_000 });
    response.redirect(303, '/');
  }

  @Get('session')
  session(@Req() request: Request) {
    return handleAuth(() => this.auth.session(readHandle(request, this.cookies.session)));
  }

  @Post('logout')
  async logout(@Req() request: Request, @Res() response: Response) {
    const { session, options } = this.cookies;
    const result = await handleAuth(() => this.auth.logout(readHandle(request, session), request.get('origin'), request.get('x-csrf-token')));
    response.clearCookie(session, options);
    response.status(200).json(result);
  }
}
