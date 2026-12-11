import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { Session } from 'src/sessions/entities/session.entity';
import { ClientInfo } from 'src/sessions/sessions.service';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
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
import { IDPRequest } from './idp-request.interface';

function clientInfo(req: Request): ClientInfo {
  return { userAgent: req.get('user-agent') ?? null, ip: req.ip ?? null };
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('signup')
  @UseGuards(SignupEnabledGuard)
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({
    summary: 'Register a new user (only when SIGNUP_ENABLED=true)',
  })
  @ApiOkResponse({ type: TokensDto })
  signup(@Body() createUserDto: CreateUserDto, @Req() req: Request) {
    return this.authService.signUp(createUserDto, clientInfo(req));
  }

  @Post('signin')
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  @ApiOperation({ summary: 'Sign in with username and password' })
  @ApiOkResponse({ type: TokensDto })
  signin(@Body() data: AuthDto, @Req() req: Request) {
    return this.authService.signIn(data, clientInfo(req));
  }

  @Get('refresh')
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  @UseGuards(RefreshTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Issue a new token pair from a refresh token' })
  @ApiOkResponse({ type: TokensDto })
  refreshTokens(@Req() req: IDPRequest) {
    const { sub, sid, refreshToken } = req.user;
    if (!refreshToken || !sid) throw new ForbiddenException('Access Denied');
    return this.authService.refreshTokens(sub, sid, refreshToken);
  }

  @Get('me')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the currently authenticated user' })
  me(@Req() req: IDPRequest) {
    return this.authService.me(req.user.sub);
  }

  @Get('logout')
  @UseGuards(AccessTokenGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Sign out the current device' })
  logout(@Req() req: IDPRequest) {
    return this.authService.logout(req.user.sub, req.user.sid);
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
