import { Body, Controller, Get, NotFoundException, Param, Post, Query, Req, Res } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { isProvider, providerEnabled } from './oauth';
import { AuthService } from './auth.service';
import { ForgotPasswordDto, LoginDto, RegisterDto, ResetPasswordDto } from './auth.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  // Limite resserrée (par rapport aux 60/min globales) : ces routes touchent des mots de passe ou peuvent servir à bourriner/spammer.
  @Post('register')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post('login')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Post('forgot-password')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto.email);
  }

  @Post('reset-password')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto.token, dto.password);
  }

  @Get('oauth/providers')
  providers() {
    return this.auth.oauthProviders();
  }

  @Post('oauth/session')
  oauthSession(@Body('token') token: string) {
    return this.auth.oauthSession(String(token || ''));
  }

  @Get('oauth/:provider')
  start(@Param('provider') provider: string, @Req() req: Request, @Res() res: Response) {
    if (!isProvider(provider) || !providerEnabled(provider)) throw new NotFoundException('Connexion indisponible.');
    const { nonce, url } = this.auth.oauthStart(provider);
    res.setHeader('Set-Cookie', this.cookie(req, nonce, 600));
    res.redirect(302, url);
  }

  @Get('oauth/:provider/callback')
  async callback(@Param('provider') provider: string, @Query('code') code: string, @Query('state') state: string, @Req() req: Request, @Res() res: Response) {
    if (!isProvider(provider) || !providerEnabled(provider)) throw new NotFoundException('Connexion indisponible.');
    const nonce = /(?:^|;\s*)oauth_n=([^;]+)/.exec(req.headers.cookie || '')?.[1] || '';
    res.setHeader('Set-Cookie', this.cookie(req, '', 0));
    try {
      res.redirect(302, await this.auth.oauthReturn(provider, String(code || ''), String(state || ''), nonce));
    } catch {
      res.redirect(302, `${(process.env.SITE_URL?.trim() || 'https://www.miabe-esport.community').replace(/\/$/, '')}/#oautherror`);
    }
  }

  private cookie(req: Request, value: string, maxAge: number) {
    const secure = req.hostname === 'localhost' ? '' : '; Secure';
    return `oauth_n=${value}; HttpOnly; SameSite=Lax; Path=/api/auth/oauth; Max-Age=${maxAge}${secure}`;
  }
}
