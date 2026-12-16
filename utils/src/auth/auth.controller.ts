import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AppConfigService } from '../config/app-config.service';
import type { SessionRecord } from '../database/schema';
import { MIN_PASSWORD_LENGTH } from './auth.constants';
import { OwnerAlreadyProvisionedError } from './auth.repository';
import { AuthService } from './auth.service';
import { CurrentSession } from './decorators/current-session.decorator';
import { Public } from './decorators/public.decorator';

const loginBodySchema = z.object({
  password: z.string().min(1, 'Password is required'),
});

const setupBodySchema = z.object({
  password: z
    .string()
    .min(
      MIN_PASSWORD_LENGTH,
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    ),
});

const changePasswordBodySchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(
      MIN_PASSWORD_LENGTH,
      `New password must be at least ${MIN_PASSWORD_LENGTH} characters`,
    ),
});

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: AppConfigService,
  ) {}

  @Public()
  @Get('status')
  @Header('Cache-Control', 'no-store')
  async status() {
    const provisioned = await this.authService.isProvisioned();
    return {
      provisioned,
      minPasswordLength: MIN_PASSWORD_LENGTH,
    };
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('setup')
  @HttpCode(HttpStatus.CREATED)
  @Header('Cache-Control', 'no-store')
  async setup(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = setupBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid password',
      );
    }

    try {
      await this.authService.provisionOwner(parsed.data.password);
    } catch (err) {
      if (err instanceof OwnerAlreadyProvisionedError) {
        throw new ConflictException(
          'Owner password is already set. Please sign in instead.',
        );
      }
      throw err;
    }

    const userAgent = req.headers['user-agent'];
    const { rawToken, session } = await this.authService.login(
      parsed.data.password,
      typeof userAgent === 'string' ? userAgent : undefined,
    );

    res.cookie(this.config.sessionCookieName, rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.isProduction,
      path: '/',
      maxAge: this.config.sessionTtlMs,
    });

    return {
      authenticated: true,
      session: {
        id: session.id,
        deviceLabel: session.deviceLabel,
        expiresAt: session.expiresAt,
      },
    };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async changePassword(
    @CurrentSession() session: SessionRecord,
    @Body() body: unknown,
  ) {
    const parsed = changePasswordBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid password input',
      );
    }

    const { revokedSessionCount } = await this.authService.changePassword(
      parsed.data.currentPassword,
      parsed.data.newPassword,
      session.id,
    );

    return {
      changed: true,
      revokedOtherSessions: revokedSessionCount,
    };
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const parsed = loginBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('Password is required');
    }

    const userAgent = req.headers['user-agent'];
    const { rawToken, session } = await this.authService.login(
      parsed.data.password,
      typeof userAgent === 'string' ? userAgent : undefined,
    );

    res.cookie(this.config.sessionCookieName, rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.isProduction,
      path: '/',
      maxAge: this.config.sessionTtlMs,
    });

    return {
      authenticated: true,
      session: {
        id: session.id,
        deviceLabel: session.deviceLabel,
        expiresAt: session.expiresAt,
      },
    };
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@CurrentSession() session: SessionRecord) {
    return {
      authenticated: true,
      session: {
        id: session.id,
        deviceLabel: session.deviceLabel,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
        lastSeenAt: session.lastSeenAt,
      },
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async logout(
    @CurrentSession() session: SessionRecord,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(session.id);

    res.clearCookie(this.config.sessionCookieName, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.isProduction,
      path: '/',
    });

    return { ok: true };
  }
}
