import { ApiProperty } from '@nestjs/swagger';

export const SIGNUP_MESSAGE =
  'If the username and email are available, the account has been created. Sign in to continue.';

export class SignupResponseDto {
  @ApiProperty({ example: SIGNUP_MESSAGE })
  message!: string;
}
