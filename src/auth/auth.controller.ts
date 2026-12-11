import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request, Response } from 'express';
import { Session } from 'src/sessions/entities/session.entity';
import { ClientInfo } from 'src/sessions/sessions.service';
import { Throttle } from '@nestjs/throttler';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CreateUserDto } from 'src/users/dto/create-user.dto';
import { AccessTokenGuard } from '../common/guards/access-token.guard';
import { RefreshTokenGuard } from '../common/guards/refresh-token.guard';
import { SignupEnabledGuard } from '../common/guards/signup-enabled.guard';
import { AuthService } from './auth.service';
import { AuthDto } from './dto/auth.dto';
import { TokensDto } from './dto/tokens.dto';
import { SIGNUP_MESSAGE, SignupResponseDto } from './dto/signup-response.dto';
import { IDPRequest } from './idp-request.interface';
import { REFRESH_COOKIE, refreshCookieOptions } from './refresh-cookie';

/** Reads `exp` from a JWT without verifying it (we just signed it). */
function decodeJwt(token: string): { exp?: number } {
  try {
    const payload = token.split('.')[1];
    return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return {};
  }
}

function clientInfo(req: Request): ClientInfo {
  return { userAgent: req.get('user-agent') ?? null, ip: req.ip ?? null };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  /** Puts the refresh token in its httpOnly cookie, next to the JSON body. */
  private withRefreshCookie(res: Response, tokens: TokensDto): TokensDto {
    const { exp } = decodeJwt(tokens.refreshToken);
    res.cookie(
      REFRESH_COOKIE,
      tokens.refreshToken,
      refreshCookieOptions(
        this.config.get('jwt.refreshCookieSecure', true),
        exp ? new Date(exp * 1000) : undefined,
      ),
    );
    return tokens;
  }

  @Post('signup')
  @UseGuards(SignupEnabledGuard)
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Register a new user (only when SIGNUP_ENABLED=true)',
    description:
      'Always answers 202 with the same body, also when the username or email is taken, so the response does not reveal existing accounts. Sign in afterwards to get tokens.',
  })
  @ApiAcceptedResponse({ type: SignupResponseDto })
  async signup(
    @Body() createUserDto: CreateUserDto,
  ): Promise<SignupResponseDto> {
    await this.authService.signUp(createUserDto);
    return { message: SIGNUP_MESSAGE };
  }

  @Post('signin')
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: 'Sign in with username and password' })
  @ApiOkResponse({ type: TokensDto })
  async signin(
    @Body() data: AuthDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const tokens = await this.authService.signIn(data, clientInfo(req));
    return this.withRefreshCookie(res, tokens);
  }

  @Get('refresh')
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  @UseGuards(RefreshTokenGuard)
  @ApiBearerAuth()
  @ApiCookieAuth(REFRESH_COOKIE)
  @ApiOperation({
    summary:
      'Issue a new token pair from the refresh token (httpOnly cookie, or Bearer header for API clients)',
  })
  @ApiOkResponse({ type: TokensDto })
  async refreshTokens(
    @Req() req: IDPRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { sub, sid, refreshToken } = req.user;
    if (!refreshToken || !sid) throw new ForbiddenException('Access Denied');
    const tokens = await this.authService.refreshTokens(sub, sid, refreshToken);
    return this.withRefreshCookie(res, tokens);
  }

  @Get('me')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the currently authenticated user' })
  me(@Req() req: IDPRequest) {
    return this.authService.me(req.user.sub);
  }

  // POST, not GET: signing out changes state, and a GET can be triggered by
  // a link, an image or a prefetch.
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Sign out the current device' })
  async logout(
    @Req() req: IDPRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(req.user.sub, req.user.sid);
    res.clearCookie(
      REFRESH_COOKIE,
      refreshCookieOptions(this.config.get('jwt.refreshCookieSecure', true)),
    );
  }

  @Get('sessions')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List the active sessions (devices) of the caller' })
  @ApiOkResponse({ type: Session, isArray: true })
  async sessions(@Req() req: IDPRequest) {
    const sessions = await this.authService.listSessions(req.user.sub);
    return sessions.map((session) =>
      Object.assign(session, { current: session.id === req.user.sid }),
    );
  }

  @Delete('sessions/:id')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Sign out one of the caller's devices" })
  async revokeSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: IDPRequest,
  ) {
    if (!(await this.authService.revokeSession(req.user.sub, id))) {
      throw new NotFoundException('Session not found');
    }
  }

  @Delete('sessions')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Sign out every other device of the caller' })
  revokeOtherSessions(@Req() req: IDPRequest) {
    return this.authService.revokeOtherSessions(req.user.sub, req.user.sid);
  }
}
