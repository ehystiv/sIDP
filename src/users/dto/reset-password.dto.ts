import { ApiProperty } from '@nestjs/swagger';
import { IsStrongPassword, MaxLength } from 'class-validator';
import {
  PASSWORD_MAX_LENGTH,
  STRONG_PASSWORD,
  STRONG_PASSWORD_DESCRIPTION,
} from 'src/common/dto/validation.constants';

export class ResetPasswordDto {
  @ApiProperty({
    example: 'N3w!Strong',
    description: STRONG_PASSWORD_DESCRIPTION,
  })
  @IsStrongPassword(STRONG_PASSWORD)
  @MaxLength(PASSWORD_MAX_LENGTH)
  newPassword!: string;
}
