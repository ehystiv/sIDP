import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import { PASSWORD_MAX_LENGTH } from 'src/common/dto/validation.constants';
import { ResetPasswordDto } from './reset-password.dto';

export class ChangePasswordDto extends ResetPasswordDto {
  @ApiProperty({ example: 'Curr3nt!Pass' })
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH)
  currentPassword!: string;
}
