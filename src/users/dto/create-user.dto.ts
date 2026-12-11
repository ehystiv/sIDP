import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsStrongPassword,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  EMAIL_MAX_LENGTH,
  NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  STRONG_PASSWORD,
  STRONG_PASSWORD_DESCRIPTION,
  USERNAME_MAX_LENGTH,
  toNormalizedUsername,
} from 'src/common/dto/validation.constants';

export class CreateUserDto {
  @ApiProperty({ example: 'John Doe', maxLength: NAME_MAX_LENGTH })
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX_LENGTH)
  name!: string;

  @ApiProperty({ example: 'johndoe', maxLength: USERNAME_MAX_LENGTH })
  @Transform(toNormalizedUsername)
  @IsString()
  @IsNotEmpty()
  @MaxLength(USERNAME_MAX_LENGTH)
  username!: string;

  @ApiPropertyOptional({ example: 'john@example.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(EMAIL_MAX_LENGTH)
  email?: string;

  @ApiProperty({
    example: 'Str0ng!Pass',
    description: STRONG_PASSWORD_DESCRIPTION,
  })
  @IsStrongPassword(STRONG_PASSWORD)
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}
