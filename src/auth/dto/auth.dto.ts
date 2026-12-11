import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import {
  PASSWORD_MAX_LENGTH,
  USERNAME_MAX_LENGTH,
  toNormalizedUsername,
} from 'src/common/dto/validation.constants';

export class AuthDto {
  @ApiProperty({ example: 'johndoe' })
  @Transform(toNormalizedUsername)
  @IsString()
  @IsNotEmpty()
  @MaxLength(USERNAME_MAX_LENGTH)
  username!: string;

  @ApiProperty({ example: 'password123' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}
